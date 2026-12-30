// Clue & Seek — shared TV / host display application.
//
// The TV is a pure view of the server's public view (plus join URLs in the lobby,
// which never leave the host connection). Every rule and every random roll is
// decided by the authoritative server in /server.

import {
  GAME, RULES, ROOMS, ROOM_BY_ID, WING_BY_ID, CAST_BY_ID, INVESTIGATOR_BY_ID,
  QUESTIONS, investigatorFullName,
} from '../../shared/content.mjs';
import { castSizeFor, computeDisappearances } from '../../shared/engine.mjs';
import {
  coverArtSVG, logoMarkSVG, icon, investigatorTokenSVG, diceSVG, roomArtSVG,
} from './art.js';
import { Connection, RequestError, wsUrl } from './net.js';
import { qrSvg } from './qr.js';
import {
  loadTvSettings, saveTvSettings, applyTvSettings, loadSavedGames, rememberGame, forgetGame,
} from './settings.js';
import { esc, qs, qsa, announce, dialogConfirm, openModal, closeAllModals, timeAgo } from './ui.js';
import { rulesHTML } from './rules.js';

// Lobby defaults: a friendly mid-size game. The host can change everything
// before pressing Start.
const INITIAL_CONFIG = Object.freeze({
  teamCount: 8,
  humanCount: 4,
  diceCount: 2,
  disappearanceMode: 'single',
  redistribution: true,
});

const MIN_TEAMS = RULES.MIN_TEAMS;
const MAX_TEAMS = RULES.MAX_TEAMS;

const state = {
  screen: 'menu',
  conn: null,
  connStatus: 'closed',
  everConnected: false,
  connSlow: false,
  host: null,
  view: null,
  pendingHost: null,
  pendingConfig: null,
  lobbyBusy: false,
  lobbyQueue: null,
  starting: false,
  creating: false,
  resuming: false,
  seatsDirty: false,
  settings: loadTvSettings(),
  resultModalShownFor: null,
  renderedGameKey: null,
  lastTurnKey: null,
  savedAtThrottle: 0,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function injectIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    const size = Number(el.dataset.iconSize || 20);
    el.innerHTML = icon(el.dataset.icon, size);
  }
}

function connLabel() {
  switch (state.connStatus) {
    case 'open': return 'Live';
    case 'connecting': return 'Connecting…';
    case 'waiting': return 'Not connected';
    default: return state.everConnected ? 'Reconnecting…' : 'Offline';
  }
}

function statusLabel(status) {
  if (status === 'lobby') return 'Lobby';
  if (status === 'playing') return 'In progress';
  if (status === 'finished') return 'Finished';
  return 'Saved';
}

function describeSaved(s) {
  const bits = [`Game ${s.gameId}`];
  if (s.status) bits.push(statusLabel(s.status));
  if (s.turnNumber) bits.push(`Turn ${s.turnNumber}`);
  if (s.teamCount) bits.push(`${s.teamCount} teams`);
  if (s.savedAt) bits.push(timeAgo(s.savedAt));
  return bits.join(' · ');
}

// ---------------------------------------------------------------------------
// Static artwork injection
// ---------------------------------------------------------------------------
function injectStaticArt() {
  const logoHtml = logoMarkSVG(38);
  for (const el of qsa('[data-logo], #menu-logo')) el.innerHTML = logoHtml;
  const menuArt = qs('#menu-art');
  if (menuArt) menuArt.innerHTML = coverArtSVG({ label: 'Wrenfield Hall at night, with a glowing lantern and a wren on a branch' });
  injectIcons();
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------
function initConnection() {
  state.conn = new Connection({
    url: wsUrl(),
    onStatus: (status) => {
      const was = state.connStatus;
      state.connStatus = status;
      if (status === 'open') {
        state.everConnected = true;
        state.connSlow = false;
      } else if (was === 'open') {
        state.connSlow = true;
      }
      paintConn();
    },
    onOpen: () => { handleOpen(); },
    onMessage: (msg) => { handleMessage(msg); },
  });
  state.conn.connect();
}

function handleOpen() {
  paintConn();
  // Reconnected while hosting: silently re-attach to the same game.
  if (state.host && (state.screen === 'lobby' || state.screen === 'game')) {
    sendResume(state.host, { silent: true });
    return;
  }
  const pending = state.pendingHost;
  if (!pending) return;
  state.pendingHost = null;
  if (pending.type === 'create') doCreateNow();
  else if (pending.type === 'resume') sendResume(pending, { silent: false });
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'host:update' && msg.view && state.host) {
    applyView(msg.view);
  }
}

function sendResume(entry, { silent = false } = {}) {
  doResumeNow(entry, { silent });
}

// ---------------------------------------------------------------------------
// Connection / status UI
// ---------------------------------------------------------------------------
function paintConn() {
  const open = state.connStatus === 'open';
  let label = connLabel();
  let cls = 'pill-dark';
  if (open) { label = 'Live'; cls = 'pill-ok'; }
  else if (state.connStatus === 'connecting') { label = 'Connecting…'; cls = 'pill-warn'; }
  else if (state.everConnected) { label = 'Reconnecting…'; cls = 'pill-warn'; }
  for (const pill of qsa('[data-conn-pill]')) {
    pill.className = `pill ${cls}`;
    pill.textContent = label;
  }
  if (state.host) {
    for (const pill of qsa('#game-top [data-conn-pill]')) {
      pill.className = `pill ${cls}`;
      pill.textContent = label;
    }
  }

  // Top banner: connection problems and in-progress connections.
  const activity = state.screen === 'lobby' || state.screen === 'game';
  let text = '';
  if (!open) {
    if (state.creating || state.resuming) text = 'Connecting to the game server…';
    else if (activity) text = 'Connection to the game server was lost — your game is saved. Reconnecting…';
    else if (state.pendingHost) text = state.pendingHost.type === 'create' ? 'Connecting to the game server to set up your lobby…' : 'Connecting to the game server to reopen your saved game…';
    else if (state.connSlow || !wsUrl()) {
      if (!wsUrl()) text = 'No game server address is configured for this page. Open the game from the GleeLume server (see docs/DEPLOYMENT.md) to host a game.';
      else if (state.everConnected) text = 'Connection to the game server was lost — trying to reconnect…';
      else text = 'Looking for the game server… If this message stays, check that the GleeLume server is running and reachable.';
    }
  }
  const banner = qs('#net-banner');
  if (banner) {
    banner.hidden = !text;
    if (text) banner.textContent = text;
  }

  // Menu buttons
  const busy = !wsUrl() || state.creating || state.resuming || Boolean(state.pendingHost);
  const newBtn = qs('#btn-new-game');
  const contBtn = qs('#btn-continue');
  if (newBtn) newBtn.disabled = busy;
  if (contBtn) contBtn.disabled = busy;
}

// ---------------------------------------------------------------------------
// Screen switching
// ---------------------------------------------------------------------------
const SCREEN_TITLES = {
  menu: `${GAME.title} — ${GAME.subtitle}`,
  rules: `How to play — ${GAME.title}`,
  lobby: `Lobby — ${GAME.title}`,
  game: `${GAME.title} — Host board`,
};

function setScreen(name, { focus = true } = {}) {
  if (state.screen !== name) closeAllModals();
  if (name !== 'lobby') seatCodes.clear();
  state.screen = name;
  for (const el of qsa('[data-screen]')) el.hidden = el.dataset.screen !== name;
  const main = qs(`[data-screen="${name}"] main`);
  main.tabIndex = -1;
  qs('.skip-link').hash = main.id;
  if (name === 'menu') renderMenu();
  if (name === 'lobby' && state.view) renderLobby();
  if (name === 'game' && state.view) renderGame();
  if (name === 'rules') {
    const holder = qs('#rules-content');
    if (holder && !holder.dataset.filled) { holder.innerHTML = rulesHTML(); holder.dataset.filled = '1'; }
  }
  document.title = SCREEN_TITLES[name] || SCREEN_TITLES.menu;
  window.scrollTo(0, 0);
  if (focus) {
    const heading = qs(`[data-screen="${name}"] h1`);
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      try { heading.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }
  paintConn();
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
function renderMenu() {
  const saved = loadSavedGames();
  const contBtn = qs('#btn-continue');
  const info = qs('#menu-saved-info');
  if (contBtn) contBtn.hidden = saved.length === 0;
  if (info) {
    if (saved.length === 0) info.textContent = '';
    else if (saved.length === 1) info.textContent = `Saved on this screen: ${describeSaved(saved[0])}`;
    else info.textContent = `${saved.length} saved games on this screen — most recent: ${describeSaved(saved[0])}`;
  }
  paintConn();
}

function startCreate() {
  if (state.creating || state.resuming || state.pendingHost) return;
  if (!state.conn.isOpen()) {
    state.pendingHost = { type: 'create' };
    state.connSlow = false;
    state.conn.connect();
    paintConn();
    return;
  }
  doCreateNow();
}

async function doCreateNow() {
  if (state.creating) return;
  state.creating = true;
  state.resuming = false;
  paintConn();
  try {
    const res = await state.conn.request({ type: 'host:create', config: INITIAL_CONFIG }, { timeout: 12000 });
    state.host = { gameId: res.gameId, hostToken: res.hostToken };
    state.resultModalShownFor = null;
    state.renderedGameKey = null;
    state.lastTurnKey = null;
    state.savedAtThrottle = Date.now();
    rememberGame({
      gameId: res.gameId, hostToken: res.hostToken, teamCount: res.view.config.teamCount,
      status: res.view.status, turnNumber: 0,
    });
    applyView(res.view);
    setScreen('lobby');
    announce('Lobby ready. Teams can scan their QR codes to join.');
  } catch (err) {
    showRequestError(err, 'Could not set up the lobby');
  } finally {
    state.creating = false;
    if (state.connStatus === 'open') state.connSlow = false;
    paintConn();
  }
}

function resumeSaved() {
  if (state.creating || state.resuming || state.pendingHost) return;
  const saved = loadSavedGames();
  if (saved.length === 0) { renderMenu(); return; }
  if (saved.length === 1) { startResume(saved[0]); return; }
  const modal = openModal({
    title: 'Saved games',
    iconHtml: icon('refresh', 24),
    className: 'modal-narrow',
    body: `<p class="muted">Choose a game to reopen on this screen.</p>
      <ul class="saved-list">
        ${saved.map((s, i) => `<li class="saved-item">
          <div class="saved-info"><strong>${esc(describeSaved(s))}</strong></div>
          <div class="row">
            <button type="button" class="btn btn-primary btn-sm" data-resume-index="${i}">Continue</button>
            <button type="button" class="btn btn-ghost btn-sm" data-forget-index="${i}">Forget</button>
          </div>
        </li>`).join('')}
      </ul>`,
    actions: [{ label: 'Close', kind: 'ghost' }],
  });
  modal.el.addEventListener('click', (ev) => {
    const r = ev.target.closest('[data-resume-index]');
    if (r) {
      const entry = saved[Number(r.dataset.resumeIndex)];
      modal.close();
      if (entry) startResume(entry);
      return;
    }
    const f = ev.target.closest('[data-forget-index]');
    if (f) {
      const entry = saved[Number(f.dataset.forgetIndex)];
      if (entry) forgetGame(entry.gameId);
      modal.close();
      renderMenu();
    }
  });
}

function startResume(entry) {
  if (state.creating || state.resuming || state.pendingHost) return;
  if (!state.conn.isOpen()) {
    state.pendingHost = { type: 'resume', gameId: entry.gameId, hostToken: entry.hostToken };
    state.connSlow = false;
    state.conn.connect();
    paintConn();
    return;
  }
  doResumeNow(entry, { silent: false });
}

async function doResumeNow(entry, { silent = false } = {}) {
  state.resuming = true;
  paintConn();
  try {
    const res = await state.conn.request({ type: 'host:resume', gameId: entry.gameId, hostToken: entry.hostToken }, { timeout: 12000 });
    state.host = { gameId: res.gameId, hostToken: entry.hostToken };
    state.resultModalShownFor = null;
    state.renderedGameKey = null;
    state.lastTurnKey = null;
    state.pendingConfig = null;
    state.lobbyQueue = null;
    state.lobbyBusy = false;
    applyView(res.view);
    if (res.view.status === 'lobby') setScreen('lobby');
    else setScreen('game');
    if (!silent) {
      announce(res.view.status === 'lobby' ? 'Lobby restored.' : res.view.status === 'finished' ? 'Finished game restored.' : 'Game restored. Welcome back.');
    }
  } catch (err) {
    if (err instanceof RequestError && err.code === 'INVALID_HOST_TOKEN') {
      forgetGame(entry.gameId);
      if (!silent) {
        openModal({
          title: 'Saved game not found',
          iconHtml: icon('warn', 24),
          className: 'modal-narrow',
          body: '<p>This server no longer has that saved game. It may have been removed from the server, or you may now be connected to a different server.</p><p class="muted">You can start a new game from the menu.</p>',
          actions: [{ label: 'OK', kind: 'primary' }],
        });
      } else if (state.host) {
        // Our live session is gone (for example the server restarted with a different data folder).
        state.host = null;
        state.view = null;
        setScreen('menu');
        announce('That game is no longer available on this server.');
      }
    } else if (!silent) {
      showRequestError(err, 'Could not reopen that game');
    }
  } finally {
    state.resuming = false;
    paintConn();
  }
}

function leaveToMenu() {
  const hadGame = Boolean(state.view);
  state.host = null;
  state.view = null;
  state.pendingConfig = null;
  state.lobbyQueue = null;
  state.lobbyBusy = false;
  state.starting = false;
  state.seatsDirty = false;
  state.resultModalShownFor = null;
  state.renderedGameKey = null;
  state.lastTurnKey = null;
  closeAllModals();
  setScreen('menu');
  if (hadGame) announce('Saved. Choose Continue saved game to pick up where you left off.');
}

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------
function errorTitle(context) {
  const map = {
    lobby: 'Could not update the lobby',
    rename: 'Could not rename that team',
    start: 'Could not start the game',
    resume: 'Could not reopen that game',
    create: 'Could not set up the lobby',
  };
  return map[context] || 'Something went wrong';
}

function showRequestError(err, title) {
  const message = err && err.message ? err.message : 'Please try again.';
  const code = err && err.code ? ` (${err.code})` : '';
  openModal({
    title,
    iconHtml: icon('warn', 24),
    className: 'modal-narrow',
    body: `<p>${esc(message)}</p><p class="result-note">Nothing was lost — if you were in a game it is saved and will still be there when the connection is back.${esc(code)}</p>`,
    actions: [{ label: 'OK', kind: 'primary' }],
  });
  announce(`${title}. ${message}`, { assertive: true });
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function currentCfg() {
  return { ...(state.pendingConfig || (state.view && state.view.config) || INITIAL_CONFIG) };
}

function bindLobbyControls() {
  qs('#cfg-teams-minus').addEventListener('click', () => adjustTeams(-1));
  qs('#cfg-teams-plus').addEventListener('click', () => adjustTeams(1));
  qs('#cfg-humans-minus').addEventListener('click', () => adjustHumans(-1));
  qs('#cfg-humans-plus').addEventListener('click', () => adjustHumans(1));
  qs('#cfg-dice').addEventListener('change', (ev) => {
    if (ev.target.name !== 'cfg-dice') return;
    pushLobbyConfig({ ...currentCfg(), diceCount: Number(ev.target.value) });
  });
  qs('#cfg-mode').addEventListener('change', (ev) => {
    if (ev.target.name !== 'cfg-mode') return;
    pushLobbyConfig({ ...currentCfg(), disappearanceMode: ev.target.value });
  });
  qs('#cfg-redistribution').addEventListener('change', (ev) => {
    pushLobbyConfig({ ...currentCfg(), redistribution: ev.target.checked });
  });
  qs('#btn-start').addEventListener('click', startGameRequest);
  const grid = qs('#seats-grid');
  grid.addEventListener('change', (ev) => {
    const input = ev.target.closest('input[data-seat-name]');
    if (!input) return;
    renameTeam(Number(input.dataset.seatName), input.value);
  });
  grid.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.matches('input[data-seat-name]')) {
      ev.preventDefault();
      ev.target.blur();
    }
  });
  grid.addEventListener('focusout', () => {
    if (!state.seatsDirty) return;
    setTimeout(() => {
      if (!state.seatsDirty) return;
      const ae = document.activeElement;
      if (ae && grid.contains(ae) && ae.matches('input[data-seat-name]')) return;
      renderSeats(true);
    }, 0);
  });
}

function adjustTeams(delta) {
  const c = currentCfg();
  const next = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, c.teamCount + delta));
  if (next === c.teamCount) return;
  pushLobbyConfig({ ...c, teamCount: next, humanCount: Math.min(c.humanCount, next) });
}

function adjustHumans(delta) {
  const c = currentCfg();
  const next = Math.min(c.teamCount, Math.max(1, c.humanCount + delta));
  if (next === c.humanCount) return;
  pushLobbyConfig({ ...c, humanCount: next });
}

async function pushLobbyConfig(config) {
  if (!state.view || state.view.status !== 'lobby' || state.starting) return;
  state.pendingConfig = config;
  syncLobbyControls();
  if (state.lobbyBusy) { state.lobbyQueue = config; return; }
  state.lobbyBusy = true;
  let target = config;
  try {
    while (target) {
      state.lobbyQueue = null;
      const res = await state.conn.request({ type: 'host:updateLobby', patch: { config: target } }, { timeout: 10000 });
      applyView(res.view);
      target = state.lobbyQueue;
      if (target) state.pendingConfig = target;
    }
  } catch (err) {
    state.lobbyQueue = null;
    showRequestError(err, errorTitle('lobby'));
  } finally {
    state.lobbyBusy = false;
    state.pendingConfig = null;
    if (state.view && state.view.status === 'lobby' && state.screen === 'lobby') {
      syncLobbyControls();
    }
  }
}

async function renameTeam(index, rawName) {
  if (!state.view || state.view.status !== 'lobby' || state.starting) return;
  const names = state.view.teams.map((t) => t.name);
  if (index < 0 || index >= names.length) return;
  names[index] = rawName;
  const trimmed = String(rawName || '').trim();
  if (trimmed === (state.view.teams[index].name || '')) { renderSeats(true); return; }
  try {
    const res = await state.conn.request({ type: 'host:updateLobby', patch: { teamNames: names } }, { timeout: 10000 });
    applyView(res.view);
    if (state.screen === 'lobby') renderSeats(true);
  } catch (err) {
    showRequestError(err, errorTitle('rename'));
    if (state.screen === 'lobby') renderSeats(true);
  }
}

async function startGameRequest() {
  if (state.starting || state.lobbyBusy || !state.view || state.view.status !== 'lobby') return;
  state.starting = true;
  syncLobbyControls();
  try {
    const res = await state.conn.request({ type: 'host:start' }, { timeout: 12000 });
    applyView(res.view);
  } catch (err) {
    showRequestError(err, errorTitle('start'));
  } finally {
    state.starting = false;
    if (state.view && state.view.status === 'lobby' && state.screen === 'lobby') syncLobbyControls();
  }
}

function syncLobbyControls() {
  if (!state.view) return;
  const cfg = state.pendingConfig || state.view.config;
  const busy = state.lobbyBusy || state.starting;
  const { teamCount, humanCount } = cfg;
  qs('#cfg-teams-value').textContent = String(teamCount);
  qs('#cfg-humans-value').textContent = String(humanCount);
  qs('#cfg-teams-minus').disabled = busy || teamCount <= MIN_TEAMS;
  qs('#cfg-teams-plus').disabled = busy || teamCount >= MAX_TEAMS;
  qs('#cfg-humans-minus').disabled = busy || humanCount <= 1;
  qs('#cfg-humans-plus').disabled = busy || humanCount >= teamCount;

  const diceRadios = qsa('input[name="cfg-dice"]');
  for (const r of diceRadios) { r.checked = Number(r.value) === cfg.diceCount; r.disabled = busy; }
  const modeRadios = qsa('input[name="cfg-mode"]');
  for (const r of modeRadios) { r.checked = r.value === cfg.disappearanceMode; r.disabled = busy; }
  const redis = qs('#cfg-redistribution');
  redis.checked = Boolean(cfg.redistribution);
  redis.disabled = busy;

  const aiCount = teamCount - humanCount;
  qs('#cfg-teams-hint').textContent = `${teamCount} teams take part, from ${MIN_TEAMS} to ${MAX_TEAMS}.`;
  qs('#cfg-humans-hint').textContent = aiCount === 0
    ? 'Every seat has a phone — no AI investigators in this game.'
    : `${humanCount} human team${humanCount === 1 ? '' : 's'} scan QR codes; ${aiCount} AI investigator${aiCount === 1 ? '' : 's'} fill the rest.`;

  const cases = computeDisappearances(cfg.disappearanceMode, teamCount);
  qs('#cfg-mode-hint').textContent = cfg.disappearanceMode === 'single'
    ? 'One mystery to solve, whatever the number of teams.'
    : `${cases} ${cases === 1 ? 'mystery' : 'mysteries'} to solve for ${teamCount} teams (rounds down, minimum one).`;

  const castCount = castSizeFor(teamCount);
  const deckSize = 2 * castCount + ROOMS.length;
  qs('#setup-summary').textContent = `This game: ${teamCount} teams · ${cases} ${cases === 1 ? 'mystery' : 'mysteries'} · ${castCount} residents in the cast · ${deckSize - 3 * cases} evidence cards dealt.`;

  const startBtn = qs('#btn-start');
  startBtn.disabled = busy;
  qs('#btn-start-label').textContent = state.starting ? 'Starting…' : 'Start the investigation';
}

function renderLobby() {
  const view = state.view;
  if (!view) return;
  const code = qs('#lobby-game-code');
  if (code) code.textContent = `Game ${view.gameId}`;
  syncLobbyControls();
  renderSeats(false);
  paintConn();
}

// Avoid regenerating every remaining QR matrix on each phone arrival.
const seatCodes = new Map();
function seatHtml(team, view, joined) {
  const inv = INVESTIGATOR_BY_ID[team.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  const token = investigatorTokenSVG(inv, { size: 46 });
  if (team.isAI) {
    return `<article class="seat-card ai" data-team-id="${esc(team.id)}" aria-label="AI investigator seat ${team.index + 1}: ${esc(team.name)}">
      <div class="seat-head">
        <span class="seat-label">AI seat ${team.index + 1}</span>
        <span class="pill pill-gold">${icon('spark', 14)} AI investigator</span>
      </div>
      <div class="seat-ai-name">${esc(team.name)}</div>
      <div class="seat-inv">${token}<div><strong>${esc(investigatorFullName(inv))}</strong><span>${esc(inv.role)}</span></div></div>
      <p class="seat-ai-note">Plays automatically: questions witnesses, searches rooms and only accuses when certain.</p>
    </article>`;
  }
  const url = view.joinUrls ? view.joinUrls[team.id] : '';
  const label = `Join QR code for ${team.name}, seat ${team.index + 1}`;
  const cached = seatCodes.get(team.id);
  const qr = !url ? '' : cached?.url === url && cached.label === label ? cached.qr : qrSvg(url, { size: 200, label });
  if (url) seatCodes.set(team.id, { url, label, qr });
  else seatCodes.delete(team.id);
  const status = joined
    ? `<span class="pill pill-ok">${icon('check', 14)} Phone joined</span>`
    : '<span class="pill pill-dark">Waiting for phone</span>';
  const inputId = `seat-name-${team.index}`;
  return `<article class="seat-card${joined ? ' is-joined' : ''}" data-team-id="${esc(team.id)}">
    <div class="seat-head">
      <span class="seat-label">Seat ${team.index + 1}</span>
      ${status}
    </div>
    <label class="sr-only" for="${inputId}">Team name for seat ${team.index + 1}</label>
    <input class="seat-name-input" id="${inputId}" data-seat-name="${team.index}" type="text" maxlength="${RULES.TEAM_NAME_MAX}" value="${esc(team.name)}" autocomplete="off" spellcheck="false" enterkeyhint="done">
    <div class="seat-inv">${token}<div><strong>${esc(investigatorFullName(inv))}</strong><span>${esc(inv.role)}</span></div></div>
    ${url ? `<div class="qr-box">${qr}</div>
    <code class="join-url">${esc(url)}</code>
    <p class="seat-hint">${icon('qr', 16)}<span>Scan with a phone camera to open this team's private controller.</span></p>`
      : joined ? '' : replaceButton(team)}
  </article>`;
}

function renderSeats(force = false) {
  const view = state.view;
  if (!view || view.status !== 'lobby') return;
  const grid = qs('#seats-grid');
  if (!grid) return;
  const ae = document.activeElement;
  if (!force && ae && grid.contains(ae) && ae.matches('input[data-seat-name]')) {
    state.seatsDirty = true;
    return;
  }
  state.seatsDirty = false;
  const humanTeams = view.teams.filter((t) => !t.isAI);
  const joined = humanTeams.filter((t) => t.connected).length;
  const aiCount = view.teams.length - humanTeams.length;
  grid.innerHTML = view.teams.map((t) => seatHtml(t, view, Boolean(t.connected))).join('');
  const summary = qs('#seats-summary');
  if (summary) summary.textContent = `${joined} of ${humanTeams.length} phone${humanTeams.length === 1 ? '' : 's'} joined · ${aiCount} AI`;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
function applyView(view) {
  if (!view || typeof view !== 'object') return;
  if (state.host && view.gameId && view.gameId !== state.host.gameId) return;
  const prev = state.view;
  if (prev && prev.gameId === view.gameId && typeof prev.rev === 'number' && typeof view.rev === 'number' && view.rev < prev.rev) return;
  const prevStatus = prev && prev.gameId === view.gameId ? prev.status : null;
  state.view = view;

  if (state.host && (prevStatus !== view.status || Date.now() - state.savedAtThrottle > 12000)) {
    rememberGame({
      gameId: state.host.gameId, hostToken: state.host.hostToken, teamCount: view.config.teamCount,
      status: view.status, turnNumber: view.turn ? view.turn.number : 0,
    });
    state.savedAtThrottle = Date.now();
  }

  if (state.screen === 'rules') {
    // Keep the rulebook open; the stored view renders when the host goes back.
  } else if (view.status === 'lobby') {
    if (state.screen !== 'lobby') setScreen('lobby');
    else renderLobby();
  } else if (state.screen !== 'game') {
    setScreen('game');
  } else {
    renderGame();
  }

  if (state.screen === 'game' && view.status === 'finished' && state.resultModalShownFor !== view.gameId) {
    openResultModal();
  }
  announceChanges(prev, view);
}

function announceChanges(prev, view) {
  const sameGame = Boolean(prev && prev.gameId === view.gameId);
  if (view.status === 'lobby') {
    if (sameGame && prev.status === 'lobby') {
      for (const t of view.teams) {
        if (t.isAI) continue;
        const was = prev.teams.find((p) => p.id === t.id);
        if (t.connected && !(was && was.connected)) announce(`${t.name} joined the lobby on a phone.`);
      }
    }
    return;
  }
  const turnKey = view.turn ? `${view.gameId}:${view.turn.number}:${view.turn.activeTeamIndex}` : null;
  if (!sameGame) {
    if (turnKey) state.lastTurnKey = turnKey;
    return;
  }
  const prevIds = new Set((prev.announcements || []).map((a) => a.id));
  const fresh = (view.announcements || []).filter((a) => !prevIds.has(a.id));
  const msgs = fresh.slice(-4).map((a) => a.text);
  const turnChanged = view.status === 'playing' && turnKey && state.lastTurnKey !== turnKey;
  if (turnChanged && prev.status === 'playing') {
    const covered = fresh.some((a) => ['move', 'eliminated', 'game-start', 'rescue-success', 'game-over'].includes(a.type));
    if (!covered) msgs.push(`Turn ${view.turn.number}: ${view.teams[view.turn.activeTeamIndex].name} to play.`);
  }
  if (turnKey) state.lastTurnKey = turnKey;
  if (msgs.length) announce(msgs.join(' '));
}

// ---------------------------------------------------------------------------
// Game screen rendering
// ---------------------------------------------------------------------------
const BOARD_ROOMS = ['library', 'ballroom', 'conservatory', 'study', 'entrance', 'dining', 'drawing', 'music', 'games'];

function replaceButton(team) {
  return `<button class="btn btn-ghost btn-sm" data-action="replace" data-seat="${esc(team.id)}">New QR for ${esc(team.name)}</button>`;
}

async function hostControl(action, btn) {
  const turn = state.view.turn?.number;
  const teamId = btn.dataset.seat;
  if (action === 'skip' || action === 'replace') {
    const ok = await dialogConfirm({
      title: action === 'skip' ? 'Skip this offline turn?' : 'Replace this phone?',
      body: action === 'skip' ? '<p>The team keeps its cards and lives.</p>' : '<p>The old phone will lose access. Only show the new code to this team.</p>',
      danger: true,
    });
    if (!ok) return;
  }
  try {
    await state.conn.request({ type: 'host:' + action, turn, teamId });
    if (action === 'pause' || action === 'unpause') {
      qs('#game-top [data-action="pause"], #game-top [data-action="unpause"]')?.focus();
    }
  } catch (err) {
    openModal({ title: 'Could not change play', body: `<p>${esc(err.message)}</p>` });
  }
}

function renderGame() {
  const view = state.view;
  if (!view) return;
  const key = `${view.gameId}:${view.rev}:${view.status}:${view.teams.map(t => Number(t.connected)).join("")}`;
  if (state.screen === 'game' && state.renderedGameKey === key) return;
  state.renderedGameKey = key;

  const playing = view.status === 'playing';
  const turn = view.turn;
  const activeTeam = turn ? view.teams[turn.activeTeamIndex] : null;

  // ---- top bar -------------------------------------------------------------
  const top = qs('#game-top');
  if (top) {
    top.innerHTML = `
      <span class="brand-mark brand-mark-small" aria-hidden="true">${logoMarkSVG(34)}</span>
      <h1 id="game-title" class="sr-only">Wrenfield Hall game board</h1>
      <div class="top-titles">
        <p class="top-kicker">${esc(GAME.title)}</p>
        <p class="top-title">${view.status === 'finished' ? 'Case closed' : `Turn ${turn ? turn.number : 1}`}</p>
      </div>
      <span class="pill pill-dark" data-conn-pill>${esc(connLabel())}</span>
      <span class="top-sep" aria-hidden="true"></span>
      <span class="top-stat">${icon('search', 18)}<span>${view.disappearancesRemaining} of ${view.disappearancesTotal} ${view.disappearancesTotal === 1 ? 'case' : 'cases'} open</span></span>
      <span class="top-stat">${icon('users', 18)}<span>${view.config.teamCount} teams</span></span>
      <span class="spacer"></span>
      ${playing ? `<button class="btn btn-primary btn-sm" data-action="${view.paused ? 'unpause' : 'pause'}">${view.paused ? 'Resume' : 'Pause'}</button>` : ''}
      ${view.result ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-result">${icon('trophy', 18)}<span>Final results</span></button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-rules">${icon('book', 18)}<span>Rules</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-settings">${icon('gear', 18)}<span>Settings</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="leave">${icon('back', 18)}<span>Save &amp; exit</span></button>
    `;
  }

  // ---- board ---------------------------------------------------------------
  const reach = new Map();
  if (playing && turn && turn.phase === 'awaiting-move') {
    for (const r of turn.reachable || []) reach.set(r.roomId, r.cost);
  }
  const piecesByRoom = new Map();
  for (const t of view.teams) {
    if (t.eliminated || !t.position) continue;
    if (!piecesByRoom.has(t.position)) piecesByRoom.set(t.position, []);
    piecesByRoom.get(t.position).push(t);
  }
  const roomHtml = (id) => {
    const room = ROOM_BY_ID[id];
    const cost = reach.get(id);
    const reachable = cost !== undefined;
    const pieces = piecesByRoom.get(id) || [];
    const pieceClass = pieces.length >= 17 ? 'swarm' : pieces.length >= 10 ? 'lots' : pieces.length >= 5 ? 'many' : '';
    return `<div class="room${reachable ? ' is-reachable' : ''}" data-room="${id}">
      ${roomArtSVG(id)}
      <div class="room-head">
        <span class="room-name"><b>${esc(room.name)}</b><small>${esc(WING_BY_ID[room.wing].name)}</small></span>
        ${reachable ? `<span class="room-reach">${icon('die', 15)}<span>Search · ${cost} ${cost === 1 ? 'step' : 'steps'}</span></span>` : ''}
      </div>
      ${pieces.length ? `<div class="room-pieces ${pieceClass}">${pieces.map((p) => pieceHtml(p)).join('')}</div>` : ''}
    </div>`;
  };
  const decoLeft = `<div class="board-deco" aria-hidden="true">${icon('home', 26)}<span>Wrenfield Hall<br><small>Est. 1847</small></span></div>`;
  const decoRight = `<div class="board-deco" aria-hidden="true">${icon('search', 26)}<span>Ten rooms. Three witnesses.<br>One truth.</span></div>`;
  const board = qs('#board');
  if (board) {
    board.innerHTML = `${BOARD_ROOMS.map(roomHtml).join('')}${decoLeft}${roomHtml('kitchen')}${decoRight}`;
  }

  // ---- turn card -----------------------------------------------------------
  const turnCard = qs('#turn-card');
  if (turnCard) turnCard.innerHTML = turnCardHtml(view, playing, turn, activeTeam);

  // ---- teams ---------------------------------------------------------------
  const teamsPanel = qs('#teams-panel');
  if (teamsPanel) {
    const activeCount = view.teams.filter((t) => !t.eliminated).length;
    teamsPanel.innerHTML = `<p class="panel-title">${icon('users', 16)}<span>Investigators</span><span class="count">${activeCount} active · ${view.teams.length} teams</span></p>
      <div class="team-list">${view.teams.map((t) => teamRowHtml(t)).join('')}</div>`;
  }

  // ---- solved cases --------------------------------------------------------
  const solvedPanel = qs('#solved-panel');
  if (solvedPanel) {
    const solved = view.solvedCases || [];
    solvedPanel.innerHTML = `<p class="panel-title">${icon('check', 16)}<span>Closed cases</span><span class="count">${solved.length} of ${view.disappearancesTotal}</span></p>
      ${solved.length === 0
        ? '<p class="solved-empty">No cases closed yet — the first rescue is still out there.</p>'
        : `<ul class="solved-list">${solved.map((s) => `<li class="solved-item">${icon('check', 18)}<span><strong>${esc(CAST_BY_ID[s.missing] ? CAST_BY_ID[s.missing].name : s.missing)}</strong> was found in <strong>${esc(ROOM_BY_ID[s.room] ? ROOM_BY_ID[s.room].name : s.room)}</strong> — ${esc(CAST_BY_ID[s.culprit] ? CAST_BY_ID[s.culprit].name : s.culprit)} was responsible. <span class="muted">Solved by ${esc(s.solvedByTeamName || 'a team')} on turn ${s.solvedTurn == null ? '—' : esc(s.solvedTurn)}.</span></span></li>`).join('')}</ul>`}`;
  }

  // ---- announcements feed --------------------------------------------------
  const feedPanel = qs('#feed-panel');
  if (feedPanel) {
    const anns = (view.announcements || []).slice(-10).reverse();
    const iconFor = {
      'game-start': 'spark', roll: 'die', move: 'map', question: 'search',
      'rescue-success': 'trophy', 'rescue-fail': 'heart', eliminated: 'close', 'game-over': 'flag',
    };
    feedPanel.innerHTML = `<p class="panel-title">${icon('info', 16)}<span>Announcements</span></p>
      ${anns.length === 0
        ? '<p class="solved-empty">The house is quiet… for now.</p>'
        : `<ol class="feed-list">${anns.map((a) => `<li class="feed-item type-${esc(a.type)}">${icon(iconFor[a.type] || 'info', 18)}<span>${esc(a.text)}</span></li>`).join('')}</ol>`}`;
  }

  paintConn();
}

function pieceHtml(team) {
  const inv = INVESTIGATOR_BY_ID[team.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  return `<span class="piece${team.isTurn ? ' is-turn' : ''}"><span class="piece-token">${investigatorTokenSVG(inv, { size: 48 })}</span><span class="piece-name">${esc(team.name)}</span></span>`;
}

function teamRowHtml(t) {
  const inv = INVESTIGATOR_BY_ID[t.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  const meta = [];
  if (t.isTurn) meta.push('<span class="turn-flag">Turn</span>');
  if (t.isAI) meta.push('<span class="ai-flag">AI</span>');
  meta.push(`<span class="m">${icon('heart', 12)}<span>${t.lives}</span><span class="sr-only"> ${t.lives === 1 ? 'life' : 'lives'} remaining</span></span>`);
  meta.push(`<span class="m">${icon('trophy', 12)}<span>${t.rescueCount}</span><span class="sr-only"> ${t.rescueCount === 1 ? 'rescue' : 'rescues'}</span></span>`);
  if (t.eliminated) meta.push('<span class="out-flag">Out</span>');
  else if (!t.isAI && t.connected === false) meta.push('<span class="m">offline</span>');
  return `<div class="team-row${t.isTurn ? ' is-turn' : ''}${t.eliminated ? ' is-out' : ''}">
    ${investigatorTokenSVG(inv, { size: 28 })}
    <div class="team-body"><span class="team-name">${esc(t.name)}</span><span class="team-meta">${meta.join('')}</span></div>
  </div>`;
}

function turnCardHtml(view, playing, turn, activeTeam) {
  if (!turn || !activeTeam) {
    return `<p class="panel-title">${icon('flag', 16)}<span>Investigation</span></p><p class="turn-line">${icon('info', 18)}<span>Waiting for the investigation to begin.</span></p>`;
  }
  const inv = INVESTIGATOR_BY_ID[activeTeam.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  const parts = [];
  if (playing && view.paused) parts.push('<p role="status">Game paused</p>');
  if (playing && activeTeam.connected === false) {
    const url = view.joinUrls[activeTeam.id];
    parts.push(`<p role="status">Phone offline. Wait for reconnection.</p>
      ${url ? `<div class="qr-box">${qrSvg(url, { label: 'Join ' + activeTeam.name })}</div><code class="join-url">${esc(url)}</code>` : replaceButton(activeTeam)}
      ${view.paused ? '' : '<button class="btn btn-ghost btn-sm" data-action="skip">Skip offline turn</button>'}`);
  }
  if (playing && !view.paused) {
    if (turn.phase === 'awaiting-roll') {
      if (view.aiThinking) {
        parts.push(`<p class="turn-line"><span class="thinking">${icon('spark', 18)}<span>AI investigator is thinking<span class="dots">…</span></span></span></p>`);
      } else {
        parts.push(`<p class="turn-line">${icon('clock', 18)}<span>Choosing whether to question or accuse, then rolling the dice.</span></p>`);
      }
    } else if (turn.phase === 'awaiting-move') {
      const dice = (turn.dice || []).map((d) => diceSVG(d, { size: 44, label: `Die showing ${d}` })).join('');
      parts.push(`<div class="dice-row">${dice}<span class="dice-total">= ${turn.total}</span></div>`);
      parts.push(`<p class="turn-line">${icon('map', 18)}<span>Choosing a room to search. Highlighted rooms can be reached.</span></p>`);
    }
    const chips = [
      turn.questionUsed ? `<span class="pill pill-ok">${icon('check', 14)} Question asked</span>` : '<span class="pill pill-dark">Question available</span>',
      turn.rescueUsed ? `<span class="pill pill-ok">${icon('check', 14)} Rescue attempted</span>` : '<span class="pill pill-dark">Rescue available</span>',
    ].join('');
    parts.push(`<div class="turn-chips">${chips}</div>`);
  } else if (!playing) {
    parts.push(`<p class="turn-line">${icon('flag', 18)}<span>The game is over. Open the final results to see how every team finished.</span></p>`);
  }
  return `<div class="turn-head">
      <span class="turn-token">${investigatorTokenSVG(inv, { size: 56 })}</span>
      <div class="turn-text">
        <p class="turn-kicker">Turn ${turn.number}${playing ? '' : ' · finished'}</p>
        <h2 class="turn-name">${esc(activeTeam.name)}</h2>
        <p class="turn-sub">${esc(investigatorFullName(inv))}${activeTeam.isAI ? ' · AI investigator' : ''}</p>
      </div>
    </div>
    <div class="turn-status">${parts.join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Final results
// ---------------------------------------------------------------------------
function openResultModal() {
  const view = state.view;
  if (!view || !view.result) return;
  const res = view.result;
  const solvedAll = res.reason === 'all-solved';
  const winningIds = res.winningTeamIds || [];
  const winners = view.teams.filter((t) => winningIds.includes(t.id));
  const counts = res.rescueCounts || [];
  const teamById = new Map(view.teams.map((t) => [t.id, t]));

  let winnerHtml;
  if (winners.length > 0) {
    winnerHtml = `<div class="result-winners">
      <h3>${winners.length === 1 ? 'Winning team' : 'Winning teams — shared victory'}</h3>
      ${winners.map((t) => {
        const inv = INVESTIGATOR_BY_ID[t.investigatorId] || INVESTIGATOR_BY_ID.hartley;
        return `<div class="winner-row">${investigatorTokenSVG(inv, { size: 34 })}<span>${esc(t.name)}</span><span class="winner-rescues">${esc(investigatorFullName(inv))} · ${t.rescueCount} ${t.rescueCount === 1 ? 'rescue' : 'rescues'}</span></div>`;
      }).join('')}
    </div>`;
  } else {
    winnerHtml = `<div class="result-winners"><h3>No winning team</h3><p class="result-note">No rescues were completed this game.</p></div>`;
  }

  const rows = counts.map((c, i) => {
    const t = teamById.get(c.teamId);
    const isWinner = winningIds.includes(c.teamId);
    const flags = [
      isWinner ? '<span class="pill pill-gold">Winner</span>' : '',
      t && t.eliminated ? '<span class="pill pill-dark">Eliminated</span>' : '',
      t && t.isAI ? '<span class="pill pill-dark">AI</span>' : '',
    ].filter(Boolean).join(' ');
    return `<tr class="${isWinner ? 'is-winner' : ''}"><td>${i + 1}</td><td>${esc(c.teamName)} ${flags}</td><td>${c.rescues}</td></tr>`;
  }).join('');

  const body = `<div class="result-head">
      <span class="result-emblem" aria-hidden="true">${icon(solvedAll ? 'trophy' : 'flag', 38)}</span>
      <div>
        <p class="muted small">Turn ${view.turn ? esc(view.turn.number) : '—'} · Game ${esc(view.gameId)}</p>
        <p class="result-sub">${solvedAll
          ? (res.total === 1 ? 'The case was solved.' : `All ${res.total} cases were solved.`)
          : 'Every investigation team was eliminated before the mystery could be solved.'}</p>
      </div>
    </div>
    ${winnerHtml}
    <table class="result-table">
      <caption class="sr-only">Final standings by number of rescues</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">Rescues</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="result-note">${solvedAll
      ? 'Teams level on rescues share the win. Great detective work, everyone.'
      : 'With no active teams left, the case files stay open. Why not play again?'}</p>`;

  state.resultModalShownFor = view.gameId;
  openModal({
    title: solvedAll ? 'Case closed!' : 'The mystery remains unsolved',
    iconHtml: icon(solvedAll ? 'trophy' : 'flag', 24),
    className: 'modal-wide',
    body,
    actions: [
      { label: 'View the board', kind: 'ghost' },
      { label: 'Back to menu', kind: 'primary', onClick: () => { leaveToMenu(); } },
    ],
  });
}

// ---------------------------------------------------------------------------
// Modals: rules & settings
// ---------------------------------------------------------------------------
function openRulesModal() {
  openModal({
    title: 'How to play',
    iconHtml: icon('book', 24),
    className: 'modal-wide',
    body: rulesHTML(),
    actions: [{ label: 'Close', kind: 'primary' }],
  });
}

function openSettingsModal() {
  const s = { ...state.settings };
  const modal = openModal({
    title: 'Display settings',
    iconHtml: icon('gear', 24),
    className: 'modal-narrow',
    body: `<div class="settings-group">
        <h3 id="set-textsize-label">Text size</h3>
        <div class="seg" role="group" aria-labelledby="set-textsize-label">
          ${[['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']].map(([v, l]) => `<label><input type="radio" name="set-textsize" value="${v}" class="sr-only" ${s.textSize === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
        </div>
      </div>
      <div class="settings-group">
        <label class="check-row" for="set-contrast"><input type="checkbox" id="set-contrast" ${s.highContrast ? 'checked' : ''}><span><strong>High contrast</strong><small>Stronger borders, plain black backgrounds and brighter text.</small></span></label>
      </div>
      <div class="settings-group">
        <label class="check-row" for="set-motion"><input type="checkbox" id="set-motion" ${s.reduceMotion ? 'checked' : ''}><span><strong>Reduce motion</strong><small>Turn off decorative animation and transitions.</small></span></label>
      </div>
      <p class="settings-hint">These settings apply to this screen only and are remembered on this device. Each phone controller has its own similar settings.</p>`,
    actions: [{ label: 'Done', kind: 'primary' }],
  });
  modal.el.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.name === 'set-textsize') s.textSize = t.value;
    else if (t.id === 'set-contrast') s.highContrast = t.checked;
    else if (t.id === 'set-motion') s.reduceMotion = t.checked;
    state.settings = { ...s };
    saveTvSettings(state.settings);
    applyTvSettings(state.settings);
  });
}

// ---------------------------------------------------------------------------
// Global events & boot
// ---------------------------------------------------------------------------
function bindEvents() {
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'open-rules') openRulesModal();
    else if (action === 'open-settings') openSettingsModal();
    else if (['pause', 'unpause', 'skip', 'replace'].includes(action)) hostControl(action, btn);
    else if (action === 'leave') leaveToMenu();
    else if (action === 'open-result') openResultModal();
    else if (action === 'rules-back') {
      if (state.host && state.view) setScreen(state.view.status === 'lobby' ? 'lobby' : 'game');
      else setScreen('menu');
    }
  });
  const newBtn = qs('#btn-new-game');
  const contBtn = qs('#btn-continue');
  if (newBtn) newBtn.addEventListener('click', startCreate);
  if (contBtn) contBtn.addEventListener('click', resumeSaved);
}

function init() {
  state.settings = loadTvSettings();
  applyTvSettings(state.settings);
  injectStaticArt();
  bindLobbyControls();
  bindEvents();
  initConnection();
  renderMenu();
  if (location.hash === '#rules') setScreen('rules', { focus: false });
  // Give the first connection attempt a moment before showing "not reachable" hints.
  setTimeout(() => {
    if (!state.everConnected) { state.connSlow = true; paintConn(); }
  }, 4500);
}

init();
