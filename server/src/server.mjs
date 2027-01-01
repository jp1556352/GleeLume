// GleeLume — Wrenfield mystery game server.
// Serves the static site (hub + game + controller) and provides the authoritative
// real-time WebSocket backend used by the shared TV display and mobile controllers.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { randomBytes } from 'node:crypto';
import { GameService } from './game-service.mjs';
import { SupabaseStore } from './store.mjs';
import { buildHostView, buildTeamView } from '../../shared/views.mjs';
import { RiseRollService } from './rise-roll.mjs';
import { WalkaboutService } from './walkabout.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// Only these top-level paths are ever served as static files.
// Everything else (server source, saved data, tools, git metadata) stays private.
const STATIC_ALLOW = new Set(['index.html', 'hub.css', 'hub.js', 'assets', 'mystery', 'shared', 'rise-roll', 'slide-and-solve', 'market-basket', 'walkabout', 'favicon.ico']);
const PAGE_ALIASES = new Map([
  ['/Rise_and_Roll', ['rise-roll/index.html', './rise-roll/']],
  ['/Rise_and_Roll/', ['rise-roll/index.html', '../rise-roll/']],
]);

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const list of Object.values(nets)) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) candidates.push(ni.address);
    }
  }
  return candidates.find(address => address.startsWith('192.168.')) || candidates[0] || null;
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function sendJson(ws, obj) {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch { /* socket closed */ }
  }
}

export function createApp(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT;
  const dataDir = options.dataDir || process.env.DATA_DIR || path.join(rootDir, 'server', 'data');
  const aiStepMs = options.aiStepMs ?? Number(process.env.AI_STEP_MS || 1200);
  const remoteConfigured = process.env.GLEE_STORAGE_URL || process.env.GLEE_STORAGE_KEY || process.env.GLEE_STORAGE_TOKEN;
  const store = options.store || (remoteConfigured ? new SupabaseStore({url: process.env.GLEE_STORAGE_URL, key: process.env.GLEE_STORAGE_KEY, token: process.env.GLEE_STORAGE_TOKEN}) : undefined);
  const service = new GameService({
    store,
    dataDir,
    publicBaseUrl: options.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? '',
    aiStepMs: Number.isFinite(aiStepMs) ? aiStepMs : 1200,
    rng: options.rng,
    now: options.now,
    sessionMs: options.sessionMs,
  });
  const riseRoll = new RiseRollService();
  const walkabout = new WalkaboutService();

  const hostSockets = new Map(); // gameId -> Set<ws>
  const teamSockets = new Map(); // gameId -> Map<teamIndex, Set<ws>>
  const risePhoneSockets = new Map(); // one live shared-phone socket per Rise & Roll game
  const walkPhoneSockets = new Map(); // one phone per Walkabout session

  function broadcastWalk(gameId) {
    let game;
    try { game = walkabout.get(gameId); } catch { return; }
    const view = walkabout.view(game);
    for (const client of wss.clients) if (client.readyState === 1 && client.meta?.walkGameId === gameId) sendJson(client, { type: 'walk:update', view });
  }

  function presence(gameId) {
    const connected = new Set();
    const map = teamSockets.get(gameId);
    if (map) {
      for (const [idx, set] of map) if (set.size > 0) connected.add(idx);
    }
    return {
      connectedTeamIndexes: [...connected].sort((a, b) => a - b),
      hostConnected: (hostSockets.get(gameId)?.size || 0) > 0,
      aiThinking: false,
    };
  }

  function hostViewFor(rec) {
    const pres = presence(rec.game.id);
    const team = service.aiActive(rec.game);
    pres.aiThinking = Boolean(team);
    const view = buildHostView(rec.game, pres, service.joinUrls(rec));
    view.rev = rec.rev;
    return view;
  }

  function teamViewFor(rec, teamIndex, pres = presence(rec.game.id)) {
    pres.aiThinking = Boolean(service.aiActive(rec.game));
    const view = buildTeamView(rec.game, teamIndex, pres);
    view.rev = rec.rev;
    return view;
  }

  function broadcast(gameId) {
    const rec = service.records.get(gameId);
    if (!rec) return;
    const hosts = hostSockets.get(gameId);
    if (hosts && hosts.size > 0) {
      const payload = JSON.stringify({ type: 'host:update', view: hostViewFor(rec) });
      for (const ws of hosts) if (ws.readyState === 1) ws.send(payload);
    }
    const map = teamSockets.get(gameId);
    if (map) {
      const pres = presence(gameId);
      for (const [teamIndex, set] of map) {
        if (set.size === 0) continue;
        if (teamIndex >= rec.game.teams.length) continue;
        const payload = JSON.stringify({ type: 'team:update', view: teamViewFor(rec, teamIndex, pres) });
        for (const ws of set) {
          if (ws.readyState === 1 && ws.meta.token === rec.teamTokens[rec.game.teams[teamIndex].id]) ws.send(payload);
        }
      }
    }
  }

  service.setHooks({
    presence,
    broadcast,
    expired(id) {
      for (const ws of wss.clients) {
        if (ws.meta.gameId !== id) continue;
        sendError(ws, null, 'INVALID_TOKEN', 'This session expired after inactivity.');
        ws.close(4001, 'expired');
      }
      hostSockets.delete(id);
      teamSockets.delete(id);
    },
    onTokensRevoked(revoked) {
      for (const client of wss.clients) {
        if (client.meta && client.meta.role === 'team' && revoked.includes(client.meta.token)) {
          sendJson(client, {
            type: 'error', reqId: null, code: 'SEAT_CHANGED',
            message: 'The host changed this seat. This controller link is no longer active.',
          });
          client.close(4003, 'seat changed');
        }
      }
    },
  });

  // -------------------------------------------------------------------------
  // HTTP (static + health)
  // -------------------------------------------------------------------------
  const CSP = [
    "default-src 'self'",
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "connect-src 'self' ws: wss:",
    "font-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  const httpServer = http.createServer((req, res) => {
    securityHeaders(res);
    let pathname, search;
    try {
      const u = new URL(req.url, 'http://localhost');
      pathname = decodeURIComponent(u.pathname);
      search = u.search;
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }
    if (pathname === '/health') {
      const healthy = service.store.healthy !== false;
      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: healthy, storage: store ? 'durable' : 'local', service: 'gleelume-wrenfield', games: service.records.size, time: new Date().toISOString() }));
      return;
    }
    // Keep legacy mystery entry points working while exposing the branded
    // Clue & Seek address. Rise & Roll's exact extensionless entry is served
    // below from its normal source file.
    let destination;
    if (pathname === '/mystery' || pathname === '/mystery/' || pathname === '/mystery/index.html' || pathname === '/clue-and-seek') {
      destination = '/clue-and-seek/';
    } else if (pathname === '/mystery/controller.html') {
      destination = '/clue-and-seek/controller.html';
    } else if (pathname === '/slide-and-solve' || pathname === '/market-basket' || pathname === '/walkabout') {
      destination = pathname + '/';
    }
    if (destination) {
      res.writeHead(302, { Location: destination + search, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    if (pathname.startsWith('/clue-and-seek/')) pathname = '/mystery/' + pathname.slice('/clue-and-seek/'.length);
    const pageAlias = PAGE_ALIASES.get(pathname);
    if (pageAlias) {
      const [source, baseHref] = pageAlias;
      fs.readFile(path.join(rootDir, source), 'utf8', (err, html) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><title>Not found</title><p>Game page unavailable.</p>');
          return;
        }
        const page = html.replace(/<head>/i, `<head>\n  <base href="${baseHref}">`);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': Buffer.byteLength(page),
          'Cache-Control': 'no-cache',
          'Content-Security-Policy': CSP,
        });
        if (req.method === 'HEAD') { res.end(); return; }
        res.end(page);
      });
      return;
    }
    let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    let filePath = path.resolve(rootDir, rel);
    // Resolve directories to index.html (e.g. /mystery/ -> /mystery/index.html)
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      rel = path.posix.join(rel.split(path.sep).join('/'), 'index.html');
      filePath = path.resolve(rootDir, rel);
    }
    const firstSegment = rel.split('/')[0];
    const withinRoot = filePath === rootDir || filePath.startsWith(rootDir + path.sep);
    const containsDotSegment = rel.split('/').some((seg) => seg.startsWith('.'));
    if (!withinRoot || containsDotSegment || !STATIC_ALLOW.has(firstSegment)) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>Not found</title><p>Sorry, that page could not be found. <a href="/">Return to GleeLume</a>.</p>');
      return;
    }
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><title>Not found</title><p>Sorry, that page could not be found. <a href="/">Return to GleeLume</a>.</p>');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const headers = { 'Content-Type': type, 'Content-Length': stat.size };
      if (ext === '.woff2') headers['Cache-Control'] = 'public, max-age=86400';
      else headers['Cache-Control'] = 'no-cache';
      if (ext === '.html') headers['Content-Security-Policy'] = CSP;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filePath).on('error', () => { res.destroy(); }).pipe(res);
    });
  });

  // -------------------------------------------------------------------------
  // WebSocket
  // -------------------------------------------------------------------------
  const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 16 * 1024 });

  function sendError(ws, reqId, code, message) {
    sendJson(ws, { type: 'error', reqId: reqId ?? null, code, message });
  }

  function broadcastRise(gameId) {
    const game = riseRoll.games.get(gameId);
    if (!game) return;
    const view = riseRoll.publicView(game);
    for (const client of wss.clients) if (client.readyState === 1 && client.meta.riseGameId === gameId) sendJson(client, { type: 'rise:update', view });
  }

  function detach(ws) {
    const meta = ws.meta;
    if (!meta || !meta.role) return null;
    const prev = { gameId: meta.gameId, teamIndex: meta.teamIndex, role: meta.role };
    if (meta.role === 'host') {
      const set = hostSockets.get(meta.gameId);
      if (set) set.delete(ws);
    } else if (meta.role === 'team') {
      const set = teamSockets.get(meta.gameId)?.get(meta.teamIndex);
      if (set) set.delete(ws);
    }
    meta.role = null;
    meta.gameId = null;
    meta.teamIndex = null;
    meta.token = null;
    meta.hostToken = null;
    return prev;
  }

  function attachHost(ws, rec, hostToken) {
    const gameId = rec.game.id;
    detach(ws);
    if (!hostSockets.has(gameId)) hostSockets.set(gameId, new Set());
    hostSockets.get(gameId).add(ws);
    ws.meta.role = 'host';
    ws.meta.gameId = gameId;
    ws.meta.hostToken = hostToken;
  }

  function attachTeam(ws, gameId, teamIndex, token) {
    detach(ws);
    if (!teamSockets.has(gameId)) teamSockets.set(gameId, new Map());
    const map = teamSockets.get(gameId);
    if (!map.has(teamIndex)) map.set(teamIndex, new Set());
    map.get(teamIndex).add(ws);
    ws.meta.role = 'team';
    ws.meta.gameId = gameId;
    ws.meta.teamIndex = teamIndex;
    ws.meta.token = token;
  }

  function baseUrlFor(ws) {
    if (service.publicBaseUrl) return service.publicBaseUrl;
    const req = ws.meta.req;
    const hostHeader = (req && req.headers && req.headers.host) || 'localhost';
    let hostname = hostHeader;
    let port = '';
    const m = hostHeader.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/);
    if (m) { hostname = m[1].replace(/^\[|\]$/g, ''); port = m[2] || ''; }
    const localPort = req && req.socket && req.socket.localPort ? String(req.socket.localPort) : port;
    if (['localhost', '127.0.0.1', '::1'].includes(hostname)) {
      const lan = getLanIp();
      if (lan) return `http://${lan}:${localPort || port}`;
    }
    const headerProto = req && req.headers ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() : '';
    const proto = headerProto || ((req && req.socket && req.socket.encrypted) ? 'https' : 'http');
    const hostPart = port ? `${hostname}:${port}` : hostname;
    return `${proto}://${hostPart}`;
  }

  function rateOk(ws) {
    const now = Date.now();
    if (!ws.meta.rateWindow || now - ws.meta.rateWindow > 5000) {
      ws.meta.rateWindow = now;
      ws.meta.rateCount = 0;
    }
    ws.meta.rateCount += 1;
    return ws.meta.rateCount <= 100;
  }

  wss.on('connection', (ws, req) => {
      ws.meta = { req, role: null, gameId: null, teamIndex: null, token: null, hostToken: null, alive: true, riseRole: null, riseGameId: null, riseControllerId: null, walkRole: null, walkGameId: null };
    ws.on('pong', () => { ws.meta.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => {
      if (ws.meta.walkRole === 'phone') {
        if (walkPhoneSockets.get(ws.meta.walkGameId) === ws) walkPhoneSockets.delete(ws.meta.walkGameId);
        try { const game = walkabout.get(ws.meta.walkGameId); game.phoneConnected = false; broadcastWalk(game.gameId); } catch { /* expired */ }
      }
      if (ws.meta.riseRole === 'phone') {
        if (risePhoneSockets.get(ws.meta.riseGameId) === ws) risePhoneSockets.delete(ws.meta.riseGameId);
        const game = riseRoll.games.get(ws.meta.riseGameId);
        if (game) { riseRoll.disconnect(ws.meta.riseGameId, ws.meta.riseControllerId); broadcastRise(ws.meta.riseGameId); }
      }
      void service.enqueue(() => {
        const prev = detach(ws);
        if (prev && prev.gameId) broadcast(prev.gameId);
      });
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) { sendError(ws, null, 'BAD_MESSAGE', 'Messages must be text.'); return; }
      if (!rateOk(ws)) { sendError(ws, null, 'RATE_LIMITED', 'Too many requests. Please wait a moment.'); return; }
      let msg;
      try {
        msg = JSON.parse(data.toString('utf8'));
      } catch {
        sendError(ws, null, 'BAD_JSON', 'Message was not valid JSON.');
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
        sendError(ws, null, 'BAD_MESSAGE', 'Message type missing.');
        return;
      }
      const reqId = typeof msg.reqId === 'string' || typeof msg.reqId === 'number' ? msg.reqId : null;
      void service.enqueue(async () => {
      if (ws.readyState !== 1 || service.stopping) return;
      try {
        await handleMessage(ws, msg, reqId);
      } catch (err) {
        if (err instanceof Error && err.name === 'GameError') {
          sendError(ws, reqId, err.code || 'GAME_ERROR', err.message);
        } else if (err && err.code && typeof err.message === 'string' && err.name === 'GameError') {
          sendError(ws, reqId, err.code, err.message);
        } else {
          console.error('[ws] Unexpected handler error:', err && err.message ? err.message : err);
          sendError(ws, reqId, 'SERVER_ERROR', 'Something went wrong. Please try again.');
        }
      }
      });
    });
  });

  async function handleMessage(ws, msg, reqId) {
    switch (msg.type) {
      case 'ping':
        sendJson(ws, { type: 'pong', reqId });
        return;

      case 'walk:create': {
        if (ws.meta.walkRole) return sendError(ws, reqId, 'ALREADY_JOINED', 'Already in a Walkabout session.');
        const game = walkabout.create();
        ws.meta.walkRole = 'host'; ws.meta.walkGameId = game.gameId;
        sendJson(ws, { type: 'walk:created', reqId, view: walkabout.view(game), hostToken: game.hostToken, pairUrl: `${baseUrlFor(ws)}/walkabout/controller.html#join=${game.pairToken}` }); return;
      }
      case 'walk:resume': {
        const game = walkabout.host(msg.gameId, msg.hostToken);
        ws.meta.walkRole = 'host'; ws.meta.walkGameId = game.gameId;
        sendJson(ws, { type: 'walk:resumed', reqId, view: walkabout.view(game), pairUrl: `${baseUrlFor(ws)}/walkabout/controller.html#join=${game.pairToken}` }); return;
      }
      case 'walk:pair': {
        const game = walkabout.pair(msg.token);
        const current = walkPhoneSockets.get(game.gameId);
        if (current && current !== ws && current.readyState === 1) return sendError(ws, reqId, 'PHONE_ALREADY_PAIRED', 'A phone is already connected.');
        ws.meta.walkRole = 'phone'; ws.meta.walkGameId = game.gameId;
        walkPhoneSockets.set(game.gameId, ws); game.phoneConnected = true;
        sendJson(ws, { type: 'walk:paired', reqId, view: walkabout.view(game) }); broadcastWalk(game.gameId); return;
      }
      case 'walk:choose': {
        if (!['host', 'phone'].includes(ws.meta.walkRole)) return sendError(ws, reqId, 'NOT_AUTHENTICATED', 'Join Walkabout first.');
        const game = walkabout.get(ws.meta.walkGameId);
        walkabout.choose(game, msg.placeId); broadcastWalk(game.gameId); return;
      }
      case 'walk:steps':
      case 'walk:testSteps': {
        if ((msg.type === 'walk:steps' && ws.meta.walkRole !== 'phone') || (msg.type === 'walk:testSteps' && ws.meta.walkRole !== 'host')) return sendError(ws, reqId, 'NOT_AUTHENTICATED', 'Join Walkabout first.');
        const game = walkabout.get(ws.meta.walkGameId);
        walkabout.steps(game, msg.count); broadcastWalk(game.gameId); return;
      }
      case 'walk:pause': {
        if (ws.meta.walkRole !== 'host') return sendError(ws, reqId, 'NOT_HOST', 'Only the game screen can pause.');
        const game = walkabout.get(ws.meta.walkGameId);
        walkabout.pause(game, msg.paused); broadcastWalk(game.gameId); return;
      }

      case 'rise:create': {
        const view = riseRoll.create(msg.config || {});
        ws.meta.riseRole = 'host'; ws.meta.riseGameId = view.gameId;
        sendJson(ws, { type: 'rise:created', reqId, view, pairToken: riseRoll.get(view.gameId).pairToken, hostToken: riseRoll.get(view.gameId).hostToken }); return;
      }
      case 'rise:resume': {
        const view = riseRoll.resume(msg.gameId, msg.hostToken);
        ws.meta.riseRole = 'host'; ws.meta.riseGameId = view.gameId;
        sendJson(ws, { type:'rise:resumed', reqId, view, pairToken:riseRoll.get(view.gameId).pairToken }); return;
      }
      case 'rise:pair': {
        const proposedId = typeof msg.controllerId === 'string' && /^[a-zA-Z0-9_-]{20,100}$/.test(msg.controllerId) ? msg.controllerId : null;
        ws.meta.riseControllerId = ws.meta.riseControllerId || proposedId || randomBytes(24).toString('base64url');
        const currentPhone = risePhoneSockets.get(riseRoll.pairs.get(msg.token));
        if (currentPhone && currentPhone !== ws && currentPhone.readyState === 1) return sendError(ws, reqId, 'PHONE_ALREADY_PAIRED', 'One shared phone is already connected to this game.');
        const view = riseRoll.pair(msg.token, ws.meta.riseControllerId);
        ws.meta.riseRole = 'phone'; ws.meta.riseGameId = view.gameId;
        risePhoneSockets.set(view.gameId, ws);
        sendJson(ws, { type: 'rise:paired', reqId, view }); broadcastRise(view.gameId); return;
      }
      case 'rise:start': {
        if (ws.meta.riseRole !== 'host') return sendError(ws, reqId, 'NOT_HOST', 'Only the game screen can start play.');
        const view = riseRoll.start(ws.meta.riseGameId); broadcastRise(view.gameId); sendJson(ws, { type: 'rise:ack', reqId }); return;
      }
      case 'rise:roll':
      case 'rise:hostRoll': {
        const host = msg.type === 'rise:hostRoll';
        if ((host && ws.meta.riseRole !== 'host') || (!host && ws.meta.riseRole !== 'phone')) return sendError(ws, reqId, 'NOT_AUTHENTICATED', 'Join this game first.');
        const g = riseRoll.get(ws.meta.riseGameId);
        const view = riseRoll.roll(g.gameId, g.teams[g.turn].id, host ? null : ws.meta.riseControllerId);
        broadcastRise(view.gameId); sendJson(ws, { type: 'rise:ack', reqId, view }); return;
      }

      case 'host:create': {
        const rec = await service.createGame(msg.config && typeof msg.config === 'object' ? msg.config : {}, { baseUrl: baseUrlFor(ws) });
        attachHost(ws, rec, rec.hostToken);
        sendJson(ws, {
          type: 'host:created', reqId, gameId: rec.game.id, hostToken: rec.hostToken, view: hostViewFor(rec),
        });
        broadcast(rec.game.id);
        return;
      }

      case 'host:resume': {
        const rec = service.assertHost(msg.gameId, msg.hostToken);
        attachHost(ws, rec, msg.hostToken);
        sendJson(ws, { type: 'host:resumed', reqId, gameId: rec.game.id, view: hostViewFor(rec) });
        broadcast(rec.game.id);
        return;
      }

      case 'host:updateLobby': {
        if (ws.meta.role !== 'host') return sendError(ws, reqId, 'NOT_HOST', 'Only the host can change the lobby.');
        const rec = await service.hostUpdateLobby(ws.meta.gameId, ws.meta.hostToken, msg.patch || {});
        sendJson(ws, { type: 'ack', reqId, ok: true, view: hostViewFor(rec) });
        return;
      }

      case 'host:pause':
      case 'host:unpause':
      case 'host:skip':
      case 'host:replace':
        if (ws.meta.role !== 'host') return sendError(ws, reqId, 'NOT_HOST', 'Host only.');
        await service.control(ws.meta.gameId, ws.meta.hostToken, msg);
        sendJson(ws, { type: 'ack', reqId, ok: true });
        return;

      case 'host:start': {
        if (ws.meta.role !== 'host') return sendError(ws, reqId, 'NOT_HOST', 'Only the host can start the game.');
        const rec = await service.hostStart(ws.meta.gameId, ws.meta.hostToken);
        sendJson(ws, { type: 'ack', reqId, ok: true, view: hostViewFor(rec) });
        return;
      }

      case 'team:hello': {
        const info = service.tokenInfo(msg.token);
        if (!info) {
          sendError(ws, reqId, 'INVALID_TOKEN', 'This controller link is not valid or has expired. Please ask the host to show the QR code again.');
          ws.close(4001, 'invalid token');
          return;
        }
        const session = await service.pair(info);
        attachTeam(ws, info.record.game.id, info.teamIndex, session);
        sendJson(ws, { type: 'team:welcome', session, reqId, gameId: info.record.game.id, view: teamViewFor(info.record, info.teamIndex) });
        broadcast(info.record.game.id);
        return;
      }

      case 'team:action': {
        if (ws.meta.role !== 'team') return sendError(ws, reqId, 'NOT_AUTHENTICATED', 'Join with your team QR code first.');
        const result = await service.applyTeamAction(ws.meta.token, msg.action, reqId);
        sendJson(ws, { type: 'ack', reqId, ok: true, result });
        return;
      }

      default:
        sendError(ws, reqId, 'UNKNOWN_TYPE', 'Unknown request type.');
    }
  }

  // Heartbeat: drop half-open sockets so connection indicators stay accurate.
  const heartbeat = setInterval(() => {
    void service.enqueue(() => { for (const id of service.records.keys()) service.getRecord(id); });
    for (const ws of wss.clients) {
      if (ws.meta && ws.meta.alive === false) { ws.terminate(); continue; }
      if (ws.meta) ws.meta.alive = false;
      try { ws.ping(); } catch { /* ignore */ }
    }
  }, 25000);
  heartbeat.unref?.();

  let loaded = false;

  async function listen(port = 8080, host = '0.0.0.0') {
    if (!loaded) { await service.load(); loaded = true; }
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        const addr = httpServer.address();
        resolve({ port: addr.port, host: addr.address });
      });
    });
  }

  async function close() {
    clearInterval(heartbeat);
    service.stop();
    await service.pending;
    return new Promise((resolve) => {
      for (const ws of wss.clients) { try { ws.terminate(); } catch { /* ignore */ } }
      wss.close(() => {
        httpServer.close(() => resolve());
      });
    });
  }

  return { service, httpServer, wss, listen, close, presence, broadcast };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  app.listen(port, host).then((addr) => {
    const lan = getLanIp();
    console.log(`GleeLume Wrenfield server listening on http://localhost:${addr.port}`);
    if (lan) console.log(`On your care-home Wi-Fi, open http://${lan}:${addr.port}/`);
    if (!process.env.PUBLIC_BASE_URL) {
      console.log('Tip: set PUBLIC_BASE_URL to your public https address before sharing QR codes with remote devices.');
    }
  }).catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
  const shutdown = () => { app.close().then(() => process.exit(0)); setTimeout(() => process.exit(1), 15000).unref(); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

