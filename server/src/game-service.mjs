// GameService — server-side orchestration around the pure engine:
// tokens, persistence, broadcasts, AI turn scheduling and idempotency.

import crypto from 'node:crypto';
import {
  createLobby, updateLobby, startGame, applyRoll, applyMove, applyQuestion, applyRescue, advanceTurn, GameError,
} from '../../shared/engine.mjs';
import { decideQuestion, decideRescue, chooseMove } from '../../shared/ai.mjs';
import { FileStore } from './store.mjs';

// 32-char base64url token = 192 bits of entropy; game ids are 72 bits.
export function newToken() {
  return crypto.randomBytes(24).toString('base64url');
}
export function newGameId() {
  return crypto.randomBytes(9).toString('base64url');
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb) && a.length === b.length;
}

export class GameService {
  constructor(options = {}) {
    this.store = options.store || new FileStore(options.dataDir);
    this.pending = Promise.resolve();
    this.stopping = false;
    this.publicBaseUrl = (options.publicBaseUrl || '').replace(/\/+$/, '');
    this.aiStepMs = Number.isFinite(options.aiStepMs) ? options.aiStepMs : 1200;
    this.rng = options.rng || Math.random;
    this.now = options.now || Date.now;
    this.ttl = options.sessionMs ?? 30 * 86400000;
    this.snapshots = new Map();
    this.records = new Map();       // gameId -> record
    this.tokenIndex = new Map();    // team token -> {gameId, teamIndex}
    this.aiTimers = new Map();      // gameId -> {key, timer}
    this.hooks = { broadcast: () => {}, presence: () => ({}), onTokensRevoked: () => {} };
  }

  enqueue(task) {
    const result = this.pending.then(task);
    this.pending = result.catch(() => {});
    return result;
  }

  setHooks(hooks) {
    this.hooks = { ...this.hooks, ...hooks };
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------
  async load() {
    const saved = await this.store.loadAll();
    for (const rec of saved) {
      if (this.now() - rec.updatedAt >= this.ttl) continue;
      rec.game.paired ??= {};
      rec.actionCache = new Map(
        Array.isArray(rec.actionLog) ? rec.actionLog.map((e) => [e.key, e.result]) : [],
      );
      rec.actionLog = null;
      this.records.set(rec.game.id, rec);
      this.snapshots.set(rec.game.id, structuredClone(rec));
      for (const [teamId, token] of Object.entries(rec.teamTokens || {})) {
        const team = rec.game.teams.find((t) => t.id === teamId);
        if (team && !team.isAI) this.tokenIndex.set(token, { gameId: rec.game.id, teamIndex: team.index });
      }
    }
    for (const rec of this.records.values()) {
      if (rec.game.status === 'playing') this.scheduleAi(rec.game.id);
    }
    return this.records.size;
  }

  async persist(record) {
    // Persist recent action results alongside the game so duplicate-action protection
    // survives a server restart as well as a controller reconnect.
    if (record.actionCache) {
      record.actionLog = [...record.actionCache.entries()].map(([key, result]) => ({ key, result }));
    }
    const id = record.game.id;
    try {
      await this.store.save(record);
    } catch {
      // Never acknowledge or continue from an unsaved turn or token change.
      for (const token of Object.values(record.teamTokens)) this.tokenIndex.delete(token);
      const previous = this.snapshots.get(id);
      if (previous) {
        Object.assign(record, structuredClone(previous));
        this.reconcileTokens(record);
      } else this.records.delete(id);
      throw new GameError('SAVE_FAILED', 'Could not save this change. Check server storage and retry.');
    }
    record.actionLog = null;
    this.snapshots.set(id, structuredClone(record));
  }

  async commit(gameId) {
    const rec = this.records.get(gameId);
    if (!rec) return;
    rec.rev = (rec.rev || 0) + 1;
    rec.updatedAt = this.now();
    await this.persist(rec);
    this.hooks.broadcast(gameId);
    this.scheduleAi(gameId);
  }

  stop() {
    this.stopping = true;
    for (const { timer } of this.aiTimers.values()) clearTimeout(timer);
    this.aiTimers.clear();
  }

  // -------------------------------------------------------------------------
  // Creation, tokens and auth
  // -------------------------------------------------------------------------
  async createGame(config, options = {}) {
    const game = createLobby(config || {});
    let id = newGameId();
    while (this.records.has(id)) id = newGameId();
    game.id = id;
    game.paired = {};
    game.createdAt = this.now();
    const rec = {
      game,
      hostToken: newToken(),
      teamTokens: {},
      baseUrl: (options.baseUrl || this.publicBaseUrl || '').replace(/\/+$/, ''),
      createdAt: this.now(),
      updatedAt: this.now(),
      rev: 0,
      actionCache: new Map(),
    };
    this.reconcileTokens(rec);
    this.records.set(id, rec);
    await this.persist(rec);
    return rec;
  }

  getRecord(gameId) {
    if (typeof gameId !== 'string') return null;
    const rec = this.records.get(gameId);
    if (!rec) return null;
    if (this.now() - rec.updatedAt < this.ttl) return rec;
    // Retain the file for operator recovery, but retire all live capabilities.
    this.records.delete(gameId);
    this.snapshots.delete(gameId);
    clearTimeout(this.aiTimers.get(gameId)?.timer);
    this.aiTimers.delete(gameId);
    for (const token of Object.values(rec.teamTokens)) this.tokenIndex.delete(token);
    this.hooks.expired?.(gameId);
    return null;
  }

  assertHost(gameId, hostToken) {
    const rec = this.getRecord(gameId);
    if (!rec || !safeEqual(rec.hostToken, hostToken)) {
      throw new GameError('INVALID_HOST_TOKEN', 'That saved game could not be opened on this device.');
    }
    return rec;
  }

  tokenInfo(token) {
    if (typeof token !== 'string' || token.length < 16) return null;
    const entry = this.tokenIndex.get(token);
    if (!entry) return null;
    const rec = this.getRecord(entry.gameId);
    if (!rec) return null;
    const team = rec.game.teams[entry.teamIndex];
    if (!team || team.isAI) return null;
    return { record: rec, teamIndex: entry.teamIndex, team };
  }

  /** Create tokens for human seats, keep existing ones, revoke obsolete ones. */
  reconcileTokens(rec) {
    const prev = rec.teamTokens || {};
    const next = {};
    const revoked = [];
    const added = [];
    for (const team of rec.game.teams) {
      if (team.isAI) continue;
      const token = prev[team.id] || newToken();
      next[team.id] = token;
      if (!prev[team.id]) added.push(token);
      this.tokenIndex.set(token, { gameId: rec.game.id, teamIndex: team.index });
    }
    for (const [teamId, token] of Object.entries(prev)) {
      if (next[teamId] !== token) {
        delete rec.game.paired[teamId];
        revoked.push(token);
        this.tokenIndex.delete(token);
      }
    }
    rec.teamTokens = next;
    return { revoked, added };
  }

  async pair(info) {
    const { record: rec, team } = info;
    if (!rec.game.paired[team.id]) {
      this.tokenIndex.delete(rec.teamTokens[team.id]);
      rec.teamTokens[team.id] = newToken();
      rec.game.paired[team.id] = true;
      this.reconcileTokens(rec);
      await this.persist(rec);
    }
    return rec.teamTokens[team.id];
  }

  async control(id, hostToken, msg) {
    const rec = this.assertHost(id, hostToken);
    const g = rec.game;
    const online = this.presence(id).connectedTeamIndexes || [];
    if (msg.type === 'host:replace') {
      const seat = g.teams.find(t => t.id === msg.teamId);
      if (!seat || seat.isAI || online.includes(seat.index) || g.status === 'finished')
        throw new GameError('UNAVAILABLE', 'Only offline human seats can be paired again.');
      this.tokenIndex.delete(rec.teamTokens[seat.id]);
      delete rec.teamTokens[seat.id];
      delete g.paired[seat.id];
      this.reconcileTokens(rec);
    } else {
      if (g.status !== 'playing') throw new GameError('NOT_PLAYING', 'No active turn.');
      if (msg.type === 'host:skip') {
        const seat = g.teams[g.turn.activeTeamIndex];
        if (g.paused || seat.isAI || online.includes(seat.index) || msg.turn !== g.turn.number)
          throw new GameError('UNAVAILABLE', 'Only the current offline player can be skipped.');
        advanceTurn(g);
      } else g.paused = msg.type === 'host:pause';
    }
    await this.commit(id);
  }

  joinUrls(rec) {
    const base = this.publicBaseUrl || rec.baseUrl || '';
    const out = {};
    for (const team of rec.game.teams) {
      if (team.isAI) continue;
      const token = rec.teamTokens[team.id];
      if (token && !rec.game.paired[team.id]) out[team.id] = `${base}/clue-and-seek/controller.html#join=${encodeURIComponent(token)}`;
    }
    return out;
  }

  presence(gameId) {
    return this.hooks.presence(gameId) || { connectedTeamIndexes: [], hostConnected: false };
  }

  // -------------------------------------------------------------------------
  // Host actions
  // -------------------------------------------------------------------------
  async hostUpdateLobby(gameId, hostToken, patch) {
    const rec = this.assertHost(gameId, hostToken);
    updateLobby(rec.game, patch || {});
    const { revoked } = this.reconcileTokens(rec);
    await this.commit(gameId);
    if (revoked.length > 0) this.hooks.onTokensRevoked(revoked);
    return rec;
  }

  async hostStart(gameId, hostToken) {
    const rec = this.assertHost(gameId, hostToken);
    startGame(rec.game, this.rng);
    await this.commit(gameId);
    return rec;
  }

  // -------------------------------------------------------------------------
  // Team actions (server-authoritative)
  // -------------------------------------------------------------------------
  async applyTeamAction(token, action, reqId) {
    const info = this.tokenInfo(token);
    if (!info) throw new GameError('INVALID_TOKEN', 'This controller link is no longer valid.');
    const { record: rec, teamIndex } = info;
    const gameId = rec.game.id;
    const rawReqId = typeof reqId === 'number' ? String(reqId) : reqId;
    const cacheKey = typeof rawReqId === 'string' && rawReqId.length > 0 && rawReqId.length <= 80 ? `${teamIndex}:${rawReqId}` : null;
    if (cacheKey && rec.actionCache.has(cacheKey)) {
      return { ...rec.actionCache.get(cacheKey), duplicate: true };
    }
    const game = rec.game;
    if (game.paused) throw new GameError('PAUSED', 'The host has paused play.');
    if (!action || typeof action !== 'object') throw new GameError('INVALID_ACTION', 'Unknown action.');
    let result;
    switch (action.kind) {
      case 'roll':
        result = applyRoll(game, teamIndex, this.rng);
        break;
      case 'move':
        result = applyMove(game, teamIndex, typeof action.roomId === 'string' ? action.roomId : '');
        break;
      case 'question':
        result = applyQuestion(game, teamIndex, {
          witnessId: typeof action.witnessId === 'string' ? action.witnessId : '',
          questionId: typeof action.questionId === 'string' ? action.questionId : '',
          characterId: typeof action.characterId === 'string' ? action.characterId : undefined,
          roomId: typeof action.roomId === 'string' ? action.roomId : undefined,
        });
        break;
      case 'rescue':
        result = applyRescue(game, teamIndex, {
          missing: typeof action.missing === 'string' ? action.missing : '',
          room: typeof action.room === 'string' ? action.room : '',
          culprit: typeof action.culprit === 'string' ? action.culprit : '',
        }, this.rng);
        break;
      default:
        throw new GameError('INVALID_ACTION', 'Unknown action.');
    }
    if (cacheKey) {
      // Record the result before committing so the persisted action log
      // (which protects against duplicates across a reconnect or restart)
      // includes this action in the very same save.
      const cache = rec.actionCache;
      cache.set(cacheKey, result);
      if (cache.size > 200) cache.delete(cache.keys().next().value);
    }
    await this.commit(gameId);
    return result;
  }

  // -------------------------------------------------------------------------
  // AI scheduling
  // -------------------------------------------------------------------------
  aiActive(game) {
    if (game.paused || game.status !== 'playing' || !game.turn) return null;
    const team = game.teams[game.turn.activeTeamIndex];
    if (!team || team.eliminated || !team.isAI) return null;
    return team;
  }

  scheduleAi(gameId) {
    if (this.stopping) return;
    const rec = this.records.get(gameId);
    if (!rec) return;
    const game = rec.game;
    const team = this.aiActive(game);
    if (!team) return;
    const key = `${game.turn.number}:${team.index}:${rec.rev}`;
    const existing = this.aiTimers.get(gameId);
    if (existing && existing.key === key) return;
    if (existing) clearTimeout(existing.timer);
    const timer = setTimeout(async () => {
      this.aiTimers.delete(gameId);
      try {
        await this.enqueue(() => this.stopping ? undefined : this.runAiStep(gameId));
      } catch (err) {
        console.error(`[ai] Step failed for game ${gameId}: ${err.message}`);
        // Avoid an infinite hot loop if something unexpected happens: slow retry.
        if (this.stopping) return;
        const retry = setTimeout(() => { this.aiTimers.delete(gameId); this.scheduleAi(gameId); }, Math.max(500, this.aiStepMs));
        retry.unref?.();
        this.aiTimers.set(gameId, { key: `${key}:retry`, timer: retry });
      }
    }, this.aiStepMs);
    timer.unref?.();
    this.aiTimers.set(gameId, { key, timer });
  }

  async runAiStep(gameId) {
    const rec = this.getRecord(gameId);
    if (!rec) return;
    const game = rec.game;
    const team = this.aiActive(game);
    if (!team) return;
    const turnKey = `${game.turn.number}:${team.index}`;
    if (!game.aiTurn || game.aiTurn.key !== turnKey) {
      game.aiTurn = { key: turnKey, questionDecided: false, rescueDecided: false };
    }

    if (game.turn.phase === 'awaiting-roll') {
      if (!game.aiTurn.questionDecided && !game.turn.questionUsed) {
        game.aiTurn.questionDecided = true;
        const q = decideQuestion(game, team);
        if (q) applyQuestion(game, team.index, q);
      } else if (!game.aiTurn.rescueDecided && !game.turn.rescueUsed) {
        game.aiTurn.rescueDecided = true;
        const acc = decideRescue(game, team);
        if (acc) applyRescue(game, team.index, acc, this.rng);
      } else if (game.status === 'playing' && game.turn && game.turn.activeTeamIndex === team.index && game.turn.phase === 'awaiting-roll') {
        applyRoll(game, team.index, this.rng);
      }
    } else if (game.turn.phase === 'awaiting-move' && game.status === 'playing') {
      const dest = chooseMove(game, team);
      if (dest) applyMove(game, team.index, dest);
    }
    // Commit always: persists AI decisions, broadcasts, and schedules the next step.
    await this.commit(gameId);
  }
}

