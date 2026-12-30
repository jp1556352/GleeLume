// Authoritative, pure game engine for The Wrenfield Vanishing.
// The same module runs on the Node server (source of truth) and in tests.
// No DOM, no network, no clock-dependent rules. Randomness is injected via `rng`
// (a function returning floats in [0, 1)) so games can be replayed deterministically.

import {
  RULES, ROOMS, ROOM_BY_ID, ROOM_GRAPH, CAST, CAST_BY_ID, WITNESSES, WITNESS_BY_ID,
  INVESTIGATORS, QUESTIONS, QUESTION_BY_ID, WING_BY_ID, makeCardId,
} from './content.mjs';
import { deriveKnowledge } from './knowledge.mjs';

export class GameError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'GameError';
    this.code = code;
    if (details) this.details = details;
  }
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
export function rngInt(rng, min, max) {
  const span = max - min + 1;
  return min + Math.floor(rng() * span);
}

export function shuffle(rng, arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function sanitizeTeamName(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  let s = raw
    .normalize('NFC')
    // strip control characters and angle brackets (defence in depth against injection)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  s = Array.from(s).slice(0, RULES.TEAM_NAME_MAX).join('').trim();
  return s || fallback;
}

export function defaultTeamName(index, isAI) {
  const inv = INVESTIGATORS[index];
  if (isAI) return `${inv.title} ${inv.name}`;
  return `Team ${index + 1}`;
}

export function computeDisappearances(mode, teamCount) {
  if (mode === 'single') return 1;
  // 'perSix': one disappearance per six teams, rounded DOWN for incomplete groups,
  // with a minimum of one. Capped at MAX_DISAPPEARANCES (4) which keeps the game
  // solvable within the 10 rooms / 24 cast members.
  return Math.min(RULES.MAX_DISAPPEARANCES, Math.max(1, Math.floor(teamCount / 6)));
}

export function castSizeFor(teamCount) {
  return Math.min(CAST.length, Math.max(RULES.BASE_CAST, teamCount));
}

// ---------------------------------------------------------------------------
// Config validation
// ---------------------------------------------------------------------------
export function validateConfig(input) {
  const cfg = {
    diceCount: Number(input.diceCount),
    disappearanceMode: input.disappearanceMode,
    redistribution: Boolean(input.redistribution),
    teamCount: Number(input.teamCount),
    humanCount: Number(input.humanCount),
  };
  if (cfg.diceCount !== 1 && cfg.diceCount !== 2) {
    throw new GameError('INVALID_CONFIG', 'Dice setting must be one or two six-sided dice.');
  }
  if (cfg.disappearanceMode !== 'single' && cfg.disappearanceMode !== 'perSix') {
    throw new GameError('INVALID_CONFIG', 'Disappearance setting must be "single" or "perSix".');
  }
  if (!Number.isInteger(cfg.teamCount) || cfg.teamCount < RULES.MIN_TEAMS || cfg.teamCount > RULES.MAX_TEAMS) {
    throw new GameError('INVALID_CONFIG', `Number of teams must be between ${RULES.MIN_TEAMS} and ${RULES.MAX_TEAMS}.`);
  }
  if (!Number.isInteger(cfg.humanCount) || cfg.humanCount < 1 || cfg.humanCount > cfg.teamCount) {
    throw new GameError('INVALID_CONFIG', 'There must be at least one human team and no more human teams than total teams.');
  }
  return cfg;
}

export const DEFAULT_CONFIG = Object.freeze({
  diceCount: 1,
  disappearanceMode: 'single',
  redistribution: true,
  teamCount: 6,
  humanCount: 6,
});

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function makeTeam(index, name, isAI) {
  const inv = INVESTIGATORS[index];
  return {
    id: `t${index}`,
    index,
    name,
    investigatorId: inv.id,
    isAI,
    lives: RULES.START_LIVES,
    eliminated: false,
    rescueCount: 0,
    position: null,
    cards: [],
    cardsWithdrawn: false,
    observations: [],
    notebook: [],
    notifications: [],
    accusationLog: [],
    q4Given: [],
    eliminatedAtTurn: null,
  };
}

export function createLobby(inputConfig = {}, rng = Math.random) {
  const config = validateConfig({ ...DEFAULT_CONFIG, ...inputConfig });
  const game = {
    status: 'lobby',
    config,
    castIds: [],
    teams: [],
    solution: [],
    turn: null,
    lastRoll: null,
    announcements: [],
    nextAnnouncementId: 1,
    nextNotificationId: 1,
    result: null,
    aiTurn: null,
    createdAt: null,
  };
  game.teams = Array.from({ length: config.teamCount }, (_, i) => {
    const isAI = i >= config.humanCount;
    return makeTeam(i, defaultTeamName(i, isAI), isAI);
  });
  return game;
}

export function updateLobby(game, patch = {}) {
  if (game.status !== 'lobby') throw new GameError('NOT_IN_LOBBY', 'Settings can only be changed before the game starts.');
  const merged = validateConfig({ ...game.config, ...(patch.config || {}) });
  const oldTeams = game.teams;
  const names = Array.isArray(patch.teamNames) ? patch.teamNames : null;
  game.config = merged;
  game.teams = Array.from({ length: merged.teamCount }, (_, i) => {
    const isAI = i >= merged.humanCount;
    let name = '';
    if (names && typeof names[i] === 'string' && names[i].trim() !== '') {
      name = sanitizeTeamName(names[i], '');
    } else if (oldTeams[i] && names === null) {
      name = oldTeams[i].name;
    }
    if (!name) name = defaultTeamName(i, isAI);
    return makeTeam(i, name, isAI);
  });
  return game;
}

// ---------------------------------------------------------------------------
// Starting a game
// ---------------------------------------------------------------------------
export function buildDeck(castIds) {
  const deck = [];
  for (const c of castIds) {
    deck.push(makeCardId('missing', c));
    deck.push(makeCardId('responsible', c));
  }
  for (const r of ROOMS) deck.push(makeCardId('room', r.id));
  return deck;
}

export function startGame(game, rng = Math.random) {
  if (game.status !== 'lobby') throw new GameError('NOT_IN_LOBBY', 'This game has already started.');
  const cfg = validateConfig(game.config);
  if (cfg.humanCount < 1) throw new GameError('NO_HUMAN', 'At least one human team is required.');

  const d = computeDisappearances(cfg.disappearanceMode, cfg.teamCount);
  const castCount = castSizeFor(cfg.teamCount);
  // Pick the cast for this case: always the base 10; larger games add more.
  const castPool = shuffle(rng, CAST.map((c) => c.id));
  const castIds = castPool.slice(0, castCount).sort((a, b) => CAST.findIndex((c) => c.id === a) - CAST.findIndex((c) => c.id === b));

  // Choose the hidden solution: d distinct missing, d distinct culprits (disjoint), d distinct rooms.
  const shuffledCast = shuffle(rng, castIds);
  const missing = shuffledCast.slice(0, d);
  const culprits = shuffledCast.slice(d, 2 * d);
  const rooms = shuffle(rng, ROOMS.map((r) => r.id)).slice(0, d);
  const solution = Array.from({ length: d }, (_, k) => ({
    missing: missing[k],
    room: rooms[k],
    culprit: culprits[k],
    solved: false,
    solvedByTeamId: null,
    solvedByTeamName: null,
    solvedTurn: null,
  }));

  // Remove the 3d solution cards and deal the rest as equally as possible.
  const solutionCards = new Set();
  for (const s of solution) {
    solutionCards.add(makeCardId('missing', s.missing));
    solutionCards.add(makeCardId('room', s.room));
    solutionCards.add(makeCardId('responsible', s.culprit));
  }
  const deck = buildDeck(castIds).filter((id) => !solutionCards.has(id));
  const dealt = shuffle(rng, deck);

  game.castIds = castIds;
  game.solution = solution;
  game.teams = game.teams.map((t) => ({
    ...makeTeam(t.index, t.name, t.isAI),
    investigatorId: INVESTIGATORS[t.index].id,
    position: 'entrance',
    cards: [],
  }));
  dealt.forEach((cardId, i) => {
    game.teams[i % game.teams.length].cards.push(cardId);
  });
  for (const t of game.teams) t.cards = sortCards(t.cards);

  game.status = 'playing';
  game.lastRoll = null;
  game.announcements = [];
  game.nextAnnouncementId = 1;
  game.nextNotificationId = 1;
  game.result = null;
  game.aiTurn = null;
  game.turn = {
    number: 1,
    activeTeamIndex: 0,
    phase: 'awaiting-roll',
    dice: null,
    total: 0,
    reachable: [],
    questionUsed: false,
    rescueUsed: false,
  };
  pushAnnouncement(game, {
    type: 'game-start',
    text: `The investigation begins at Wrenfield Hall. ${d} disappearance${d === 1 ? '' : 's'} to solve.`,
    meta: { disappearances: d },
  });
  return game;
}

export function sortCards(cards) {
  const order = { missing: 0, responsible: 1, room: 2 };
  return [...cards].sort((a, b) => {
    const [ta, xa] = a.split(':');
    const [tb, xb] = b.split(':');
    if (order[ta] !== order[tb]) return order[ta] - order[tb];
    return xa.localeCompare(xb);
  });
}

// ---------------------------------------------------------------------------
// Announcements & notifications
// ---------------------------------------------------------------------------
export function pushAnnouncement(game, { type, text, teamId = null, meta = null }) {
  const a = {
    id: `a${game.nextAnnouncementId}`,
    type,
    text,
    teamId,
    meta,
    at: Date.now(),
  };
  game.nextAnnouncementId += 1;
  game.announcements.push(a);
  if (game.announcements.length > 60) game.announcements.splice(0, game.announcements.length - 60);
  return a;
}

function pushNotification(game, team, { kind, text, meta = null }) {
  team.notifications.push({
    id: `n${game.nextNotificationId}`,
    kind,
    text,
    meta,
    turn: game.turn ? game.turn.number : null,
    at: Date.now(),
  });
  game.nextNotificationId += 1;
  if (team.notifications.length > 20) team.notifications.splice(0, team.notifications.length - 20);
}

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------
/**
 * Rooms reachable from `fromRoom` within `budget` steps (must move at least once).
 * Uses Dijkstra; ties are broken by board order for deterministic results.
 */
export function getReachable(fromRoom, budget) {
  const roomOrder = ROOMS.map((r) => r.id);
  const orderIndex = Object.fromEntries(roomOrder.map((id, i) => [id, i]));
  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const r of roomOrder) dist[r] = Infinity;
  if (!(fromRoom in dist)) return [];
  dist[fromRoom] = 0;
  while (true) {
    let current = null;
    for (const r of roomOrder) {
      if (visited.has(r)) continue;
      if (dist[r] === Infinity) continue;
      if (current === null || dist[r] < dist[current]) current = r;
    }
    if (current === null) break;
    visited.add(current);
    for (const edge of ROOM_GRAPH[current]) {
      const nd = dist[current] + edge.cost;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = current;
      }
    }
  }
  const result = [];
  for (const r of roomOrder) {
    if (r === fromRoom) continue;
    if (dist[r] <= budget) {
      const path = [r];
      let p = r;
      let guard = 0;
      while (p !== fromRoom && prev[p] !== undefined && guard < 50) {
        p = prev[p];
        path.unshift(p);
        guard += 1;
      }
      result.push({ roomId: r, cost: dist[r], path });
    }
  }
  result.sort((a, b) => a.cost - b.cost || orderIndex[a.roomId] - orderIndex[b.roomId]);
  return result;
}

export function activeTeam(game) {
  if (!game.turn) return null;
  return game.teams[game.turn.activeTeamIndex] || null;
}

export function teamById(game, teamId) {
  return game.teams.find((t) => t.id === teamId) || null;
}

export function activeTeams(game) {
  return game.teams.filter((t) => !t.eliminated);
}

function requirePlaying(game) {
  if (game.status !== 'playing') throw new GameError('NOT_PLAYING', 'The game is not in progress.');
}

function requireActiveTeam(game, teamIndex) {
  requirePlaying(game);
  if (!Number.isInteger(teamIndex) || teamIndex < 0 || teamIndex >= game.teams.length) {
    throw new GameError('UNKNOWN_TEAM', 'Unknown team.');
  }
  const team = game.teams[teamIndex];
  if (team.eliminated) throw new GameError('ELIMINATED', 'Eliminated teams cannot take actions.');
  if (!game.turn || game.turn.activeTeamIndex !== teamIndex) {
    throw new GameError('NOT_YOUR_TURN', 'It is not your turn.');
  }
  return team;
}

export function applyRoll(game, teamIndex, rng = Math.random) {
  const team = requireActiveTeam(game, teamIndex);
  if (game.turn.phase !== 'awaiting-roll') {
    throw new GameError('WRONG_PHASE', 'The dice have already been rolled this turn.');
  }
  const dice = Array.from({ length: game.config.diceCount }, () => rngInt(rng, 1, 6));
  const total = dice.reduce((a, b) => a + b, 0);
  const reachable = getReachable(team.position, total);
  if (reachable.length === 0) {
    // Should never happen on a connected graph with budget >= 1, but guard anyway.
    throw new GameError('NO_MOVES', 'No rooms are reachable with that roll.');
  }
  game.turn.dice = dice;
  game.turn.total = total;
  game.turn.reachable = reachable;
  game.turn.phase = 'awaiting-move';
  game.lastRoll = { teamId: team.id, dice: [...dice], total, turnNumber: game.turn.number };
  pushAnnouncement(game, {
    type: 'roll',
    teamId: team.id,
    text: `${team.name} rolled ${dice.join(' + ')} = ${total}.`,
    meta: { dice: [...dice], total },
  });
  return { dice: [...dice], total, reachable };
}

export function nextActiveIndex(game, fromIndex) {
  const n = game.teams.length;
  for (let i = 1; i <= n; i += 1) {
    const idx = (fromIndex + i) % n;
    if (!game.teams[idx].eliminated) return idx;
  }
  return null;
}

export function advanceTurn(game) {
  const next = nextActiveIndex(game, game.turn.activeTeamIndex);
  if (next === null) return null;
  game.turn = {
    number: game.turn.number + 1,
    activeTeamIndex: next,
    phase: 'awaiting-roll',
    dice: null,
    total: 0,
    reachable: [],
    questionUsed: false,
    rescueUsed: false,
  };
  game.aiTurn = null;
  return next;
}

export function applyMove(game, teamIndex, roomId) {
  const team = requireActiveTeam(game, teamIndex);
  if (game.turn.phase !== 'awaiting-move') {
    throw new GameError('WRONG_PHASE', 'Roll the dice before choosing a room.');
  }
  const option = game.turn.reachable.find((r) => r.roomId === roomId);
  if (!option) {
    throw new GameError('INVALID_DESTINATION', 'That room is not reachable with your dice roll.');
  }
  const from = team.position;
  team.position = roomId;
  const hidingCase = game.solution.find((s) => !s.solved && s.room === roomId);
  const observation = { roomId, found: Boolean(hidingCase), turn: game.turn.number };
  team.observations.push(observation);
  pushAnnouncement(game, {
    type: 'move',
    teamId: team.id,
    text: `${team.name} moved to ${ROOM_BY_ID[roomId].name}.`,
    meta: { from, to: roomId, path: option.path },
  });
  const nextIndex = advanceTurn(game);
  return {
    from,
    to: roomId,
    path: option.path,
    observation,
    nextTeamIndex: nextIndex,
    nextTeamId: nextIndex === null ? null : game.teams[nextIndex].id,
  };
}

// ---------------------------------------------------------------------------
// Questioning
// ---------------------------------------------------------------------------
function pickTemplate(witness, kind, key) {
  const variants = witness.voice[kind];
  const idx = hashString(`${witness.id}|${kind}|${key}`) % variants.length;
  return variants[idx];
}

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));
}

/**
 * Work out the truthful answer to a question for a specific team.
 * Returned `info` is the machine-readable fact; `text` is what the witness says.
 */
export function answerQuestion(game, team, query) {
  const witness = WITNESS_BY_ID[query.witnessId];
  if (!witness) throw new GameError('INVALID_QUESTION', 'Choose one of the members of staff to question.');
  const q = QUESTION_BY_ID[query.questionId];
  if (!q) throw new GameError('INVALID_QUESTION', 'Choose one of the listed questions.');

  const unsolved = game.solution.filter((s) => !s.solved);
  const solved = game.solution.filter((s) => s.solved);
  const solvedMissing = new Set(solved.map((s) => s.missing));
  const solvedCulprits = new Set(solved.map((s) => s.culprit));
  const solvedRooms = new Set(solved.map((s) => s.room));

  switch (q.id) {
    case 'last_seen':
    case 'where_might_be': {
      const x = query.characterId;
      if (!x || !game.castIds.includes(x)) throw new GameError('INVALID_QUESTION', 'Choose a character to ask about.');
      const name = CAST_BY_ID[x].name;
      const missingCase = unsolved.find((s) => s.missing === x);
      if (missingCase) {
        if (q.id === 'where_might_be') {
          // Stronger, exact clue: names the room the missing character is hidden in.
          const room = missingCase.room;
          return {
            kind: 'missing-room',
            info: { kind: 'missing-room', characterId: x, roomId: room },
            text: fill(pickTemplate(witness, 'missingRoom', x), { name, room: ROOM_BY_ID[room].shortName }),
          };
        }
        const wing = ROOM_BY_ID[missingCase.room].wing;
        return {
          kind: 'missing-wing',
          info: { kind: 'missing-wing', characterId: x, wing },
          text: fill(pickTemplate(witness, 'missingWing', `${q.id}|${x}`), { name, wing: WING_BY_ID[wing].name }),
        };
      }
      if (solvedMissing.has(x)) {
        return {
          kind: 'solved',
          info: { kind: 'none' },
          text: fill(pickTemplate(witness, 'solvedMissing', x), { name }),
        };
      }
      return {
        kind: 'missing-clear',
        info: { kind: 'missing-clear', characterId: x },
        text: fill(pickTemplate(witness, 'missingClear', `${q.id}|${x}`), { name }),
      };
    }
    case 'recent_room': {
      const r = query.roomId;
      if (!r || !ROOM_BY_ID[r]) throw new GameError('INVALID_QUESTION', 'Choose a room to ask about.');
      // Templates say "the {room}", so use the short form ("Library", "Entrance Hall").
      const roomName = ROOM_BY_ID[r].shortName;
      const hidingCase = unsolved.find((s) => s.room === r);
      if (hidingCase) {
        const culpritName = CAST_BY_ID[hidingCase.culprit].name;
        return {
          kind: 'room-culprit',
          info: { kind: 'room-culprit', roomId: r, culpritId: hidingCase.culprit },
          text: fill(pickTemplate(witness, 'roomCulprit', r), { room: roomName, culprit: culpritName }),
        };
      }
      if (solvedRooms.has(r)) {
        return {
          kind: 'solved',
          info: { kind: 'none' },
          text: fill(pickTemplate(witness, 'solvedRoom', r), { room: roomName }),
        };
      }
      return {
        kind: 'room-clear',
        info: { kind: 'room-clear', roomId: r },
        text: fill(pickTemplate(witness, 'roomClear', r), { room: roomName }),
      };
    }
    case 'confirm': {
      const x = query.characterId;
      if (!x || !game.castIds.includes(x)) throw new GameError('INVALID_QUESTION', 'Choose a character to ask about.');
      const name = CAST_BY_ID[x].name;
      const missingCase = unsolved.find((s) => s.missing === x);
      if (missingCase) {
        const wing = ROOM_BY_ID[missingCase.room].wing;
        return {
          kind: 'missing-wing',
          info: { kind: 'missing-wing', characterId: x, wing },
          text: fill(pickTemplate(witness, 'missingWing', `confirm|${x}`), { name, wing: WING_BY_ID[wing].name }),
        };
      }
      const culpritCase = unsolved.find((s) => s.culprit === x);
      if (culpritCase) {
        const wing = ROOM_BY_ID[culpritCase.room].wing;
        return {
          kind: 'culprit-wing',
          info: { kind: 'culprit-wing', characterId: x, wing },
          text: fill(pickTemplate(witness, 'culpritWing', x), { name, wing: WING_BY_ID[wing].name }),
        };
      }
      if (solvedCulprits.has(x)) {
        return {
          kind: 'solved',
          info: { kind: 'none' },
          text: fill(pickTemplate(witness, 'solvedCulpritConfirm', x), { name }),
        };
      }
      if (solvedMissing.has(x)) {
        return {
          kind: 'solved',
          info: { kind: 'none' },
          text: fill(pickTemplate(witness, 'solvedMissing', x), { name }),
        };
      }
      return {
        kind: 'culprit-clear',
        info: { kind: 'culprit-clear', characterId: x },
        text: fill(pickTemplate(witness, 'culpritClear', x), { name }),
      };
    }
    case 'unusual': {
      // A rotating list of guaranteed-true vouchers: rooms that are not hiding places
      // and characters uninvolved in any disappearance. Never repeats a fact the team
      // already knows.
      const knowledge = deriveKnowledge(game, team);
      const solutionRooms = new Set(game.solution.map((s) => s.room));
      const involved = new Set();
      for (const s of game.solution) { involved.add(s.missing); involved.add(s.culprit); }
      const vouchers = [];
      for (const r of ROOMS) {
        if (!solutionRooms.has(r.id)) vouchers.push({ key: `v:room:${r.id}`, type: 'room', id: r.id });
      }
      for (const c of game.castIds) {
        if (!involved.has(c)) vouchers.push({ key: `v:char:${c}`, type: 'character', id: c });
      }
      const given = new Set(team.q4Given || []);
      const next = vouchers.find((v) => {
        if (given.has(v.key)) return false;
        if (v.type === 'room') return !knowledge.notRoom.has(v.id);
        return !(knowledge.notMissing.has(v.id) && knowledge.notCulprit.has(v.id));
      });
      if (!next) {
        return { kind: 'none', info: { kind: 'none' }, text: pickTemplate(witness, 'none', witness.id), voucherKey: null };
      }
      if (next.type === 'room') {
        return {
          kind: 'room-clear',
          info: { kind: 'room-clear', roomId: next.id },
          text: fill(pickTemplate(witness, 'voucherRoom', next.id), { room: ROOM_BY_ID[next.id].shortName }),
          voucherKey: next.key,
        };
      }
      return {
        kind: 'clean-clear',
        info: { kind: 'clean-clear', characterId: next.id },
        text: fill(pickTemplate(witness, 'voucherCharacter', next.id), { name: CAST_BY_ID[next.id].name }),
        voucherKey: next.key,
      };
    }
    default:
      throw new GameError('INVALID_QUESTION', 'Unknown question.');
  }
}

export function applyQuestion(game, teamIndex, query = {}) {
  const team = requireActiveTeam(game, teamIndex);
  if (game.turn.questionUsed) {
    throw new GameError('QUESTION_USED', 'Your team has already asked a question this turn.');
  }
  const answer = answerQuestion(game, team, query);
  if (answer.voucherKey) team.q4Given.push(answer.voucherKey);
  const target = query.roomId ? { roomId: query.roomId } : query.characterId ? { characterId: query.characterId } : null;
  const entry = {
    n: team.notebook.length + 1,
    turn: game.turn.number,
    witnessId: query.witnessId,
    questionId: query.questionId,
    target,
    info: answer.info,
    kind: answer.kind,
    text: answer.text,
    at: Date.now(),
  };
  team.notebook.push(entry);
  game.turn.questionUsed = true;
  const witness = WITNESS_BY_ID[query.witnessId];
  pushAnnouncement(game, {
    type: 'question',
    teamId: team.id,
    text: `${team.name} questioned ${witness.name}.`,
    meta: { witnessId: witness.id },
  });
  return {
    witnessId: query.witnessId,
    questionId: query.questionId,
    target,
    kind: answer.kind,
    info: answer.info,
    text: answer.text,
    entry,
  };
}

// ---------------------------------------------------------------------------
// Rescue attempts, lives, elimination and card redistribution
// ---------------------------------------------------------------------------
function buildResult(game, reason) {
  const rescueCounts = game.teams
    .map((t) => ({ teamId: t.id, teamName: t.name, rescues: t.rescueCount }))
    .sort((a, b) => b.rescues - a.rescues);
  let winningTeamIds = [];
  if (reason === 'all-solved') {
    const top = Math.max(0, ...game.teams.map((t) => t.rescueCount));
    winningTeamIds = top > 0 ? game.teams.filter((t) => t.rescueCount === top).map((t) => t.id) : [];
  }
  return {
    reason,
    winningTeamIds,
    rescueCounts,
    solvedCount: game.solution.filter((s) => s.solved).length,
    total: game.solution.length,
  };
}

function finishGame(game, reason) {
  game.status = 'finished';
  game.result = buildResult(game, reason);
  game.aiTurn = null;
  if (reason === 'all-solved') {
    pushAnnouncement(game, {
      type: 'game-over',
      text: 'Every missing resident has been found. The case is closed!',
      meta: { reason },
    });
  } else {
    pushAnnouncement(game, {
      type: 'game-over',
      text: 'Every investigation team has been eliminated. The mystery remains unsolved.',
      meta: { reason },
    });
  }
}

function redistributeCards(game, eliminatedTeam, rng) {
  const active = game.teams.filter((t) => !t.eliminated);
  const summary = { enabled: true, moved: 0, recipients: [] };
  const cards = shuffle(rng, eliminatedTeam.cards);
  eliminatedTeam.cards = [];
  eliminatedTeam.cardsWithdrawn = false;
  if (active.length === 0) {
    // No active teams remain - the collected cards leave play. Nothing is duplicated or lost.
    return { ...summary, moved: 0, discarded: cards.length };
  }
  const received = new Map(active.map((t) => [t.id, 0]));
  for (const cardId of cards) {
    const min = Math.min(...active.map((t) => t.cards.length));
    const pool = active.filter((t) => t.cards.length === min);
    const recipient = pool[Math.floor(rng() * pool.length)];
    recipient.cards.push(cardId);
    received.set(recipient.id, received.get(recipient.id) + 1);
    summary.moved += 1;
  }
  for (const t of active) {
    t.cards = sortCards(t.cards);
    const count = received.get(t.id);
    if (count > 0) {
      summary.recipients.push({ teamId: t.id, count });
      pushNotification(game, t, {
        kind: 'cards-received',
        text: `You received ${count} new evidence card${count === 1 ? '' : 's'} from ${eliminatedTeam.name}.`,
        meta: { count, fromTeamId: eliminatedTeam.id },
      });
    }
  }
  return summary;
}

export function applyRescue(game, teamIndex, accusation = {}, rng = Math.random) {
  const team = requireActiveTeam(game, teamIndex);
  if (game.turn.rescueUsed) {
    throw new GameError('RESCUE_USED', 'Your team has already attempted a rescue this turn.');
  }
  const { missing, room, culprit } = accusation;
  if (!missing || !game.castIds.includes(missing)) throw new GameError('INVALID_RESCUE', 'Choose who has disappeared.');
  if (!room || !ROOM_BY_ID[room]) throw new GameError('INVALID_RESCUE', 'Choose where they are hidden.');
  if (!culprit || !game.castIds.includes(culprit)) throw new GameError('INVALID_RESCUE', 'Choose who is responsible.');
  game.turn.rescueUsed = true;

  const match = game.solution.find((s) => !s.solved && s.missing === missing && s.room === room && s.culprit === culprit);
  const missingName = CAST_BY_ID[missing].name;
  const roomName = ROOM_BY_ID[room].name;
  const culpritName = CAST_BY_ID[culprit].name;

  if (match) {
    match.solved = true;
    match.solvedByTeamId = team.id;
    match.solvedByTeamName = team.name;
    match.solvedTurn = game.turn.number;
    team.rescueCount += 1;
    team.accusationLog.push({ turn: game.turn.number, missing, room, culprit, correct: true });
    const remaining = game.solution.filter((s) => !s.solved).length;
    pushAnnouncement(game, {
      type: 'rescue-success',
      teamId: team.id,
      text: `Rescue successful! ${team.name} found ${missingName} hidden in ${roomName}. ${culpritName} was responsible.`,
      meta: { missing, room, culprit, remaining, teamName: team.name },
    });
    let gameOver = false;
    if (remaining === 0) {
      gameOver = true;
      finishGame(game, 'all-solved');
    }
    return {
      success: true,
      triple: { missing, room, culprit },
      remaining,
      gameOver,
      result: gameOver ? game.result : null,
      turnContinues: !gameOver,
    };
  }

  // ---- Incorrect accusation ------------------------------------------------
  team.lives -= 1;
  team.accusationLog.push({ turn: game.turn.number, missing, room, culprit, correct: false });
  pushAnnouncement(game, {
    type: 'rescue-fail',
    teamId: team.id,
    text: `Incorrect accusation — ${team.name} loses a life.`,
    meta: { livesRemaining: Math.max(0, team.lives) },
  });

  if (team.lives > 0) {
    return {
      success: false,
      livesRemaining: team.lives,
      eliminated: false,
      redistribution: null,
      gameOver: false,
      turnContinues: true,
    };
  }

  // ---- Elimination ---------------------------------------------------------
  team.lives = 0;
  team.eliminated = true;
  team.eliminatedAtTurn = game.turn.number;
  let redistribution = null;
  const remainingActive = game.teams.filter((t) => !t.eliminated);

  if (remainingActive.length === 0) {
    // The final team falls: the game ends immediately with the mystery unsolved.
    // There is nobody to redistribute cards to; with redistribution on the final
    // hand leaves play, with redistribution off it stays with the eliminated team.
    if (game.config.redistribution) {
      redistribution = redistributeCards(game, team, rng);
    } else {
      team.cardsWithdrawn = true;
      redistribution = { enabled: false, moved: 0, recipients: [], retained: team.cards.length };
    }
    pushAnnouncement(game, {
      type: 'eliminated',
      teamId: team.id,
      text: `${team.name} has been eliminated. No investigation teams remain.`,
      meta: { redistribution: false, final: true },
    });
    finishGame(game, 'all-eliminated');
    return {
      success: false,
      livesRemaining: 0,
      eliminated: true,
      redistribution,
      gameOver: true,
      result: game.result,
      turnContinues: false,
    };
  }

  if (game.config.redistribution) {
    redistribution = redistributeCards(game, team, rng);
    pushAnnouncement(game, {
      type: 'eliminated',
      teamId: team.id,
      text: `${team.name} has been eliminated. Their evidence cards were shared among the remaining teams.`,
      meta: { redistribution: true },
    });
  } else {
    team.cardsWithdrawn = true;
    redistribution = { enabled: false, moved: 0, recipients: [], retained: team.cards.length };
    pushAnnouncement(game, {
      type: 'eliminated',
      teamId: team.id,
      text: `${team.name} has been eliminated. Their evidence cards have been withdrawn from play.`,
      meta: { redistribution: false },
    });
  }

  const nextIndex = advanceTurn(game);
  return {
    success: false,
    livesRemaining: 0,
    eliminated: true,
    redistribution,
    gameOver: false,
    result: null,
    turnContinues: false,
    nextTeamIndex: nextIndex,
    nextTeamId: nextIndex === null ? null : game.teams[nextIndex].id,
  };
}

// Re-exported for convenience in tests / server.
export { deriveKnowledge };
