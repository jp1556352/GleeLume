// Shared test helpers (seeded RNG, simulations, oracle checks).
import assert from 'node:assert/strict';
import {
  createLobby, updateLobby, startGame, applyRoll, applyMove, applyQuestion, applyRescue, getReachable, GameError,
} from '../../shared/engine.mjs';
import { decideQuestion, decideRescue, chooseMove } from '../../shared/ai.mjs';
import { deriveKnowledge } from '../../shared/knowledge.mjs';
import { ROOM_BY_ID, ROOM_GRAPH, CAST_BY_ID, ROOMS } from '../../shared/content.mjs';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRng(seed) {
  return mulberry32(seed);
}

/** Create + start a game with an explicit config. */
export function makeGame(seed, config) {
  const rng = seededRng(seed);
  const base = {
    diceCount: 1, disappearanceMode: 'single', redistribution: true, teamCount: 6, humanCount: 6,
  };
  const merged = { ...base, ...config };
  const game = createLobby(merged, rng);
  // apply names/config through updateLobby to exercise the real lobby path
  updateLobby(game, { config: merged });
  startGame(game, rng);
  game.id = `test-${seed}`;
  return { game, rng };
}

export function expectGameError(fn, code) {
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    assert.ok(err instanceof GameError, `expected GameError, got ${err}`);
    if (code) assert.equal(err.code, code, `expected error code ${code}, got ${err.code}: ${err.message}`);
  }
  assert.ok(threw, `expected GameError ${code || ''} to be thrown`);
}

export function totalCardsHeld(game) {
  return game.teams.reduce((n, t) => n + t.cards.length, 0);
}

export function allHeldCards(game) {
  const cards = [];
  for (const t of game.teams) for (const c of t.cards) cards.push(c);
  return cards;
}

export function assertCardConservation(game, expectedCount, { redistribution } = {}) {
  const cards = allHeldCards(game);
  assert.equal(cards.length, expectedCount, 'total card count must be conserved');
  assert.equal(new Set(cards).size, cards.length, 'no duplicate cards may exist');
  const solutionCards = new Set();
  for (const s of game.solution) {
    solutionCards.add(`missing:${s.missing}`);
    solutionCards.add(`room:${s.room}`);
    solutionCards.add(`responsible:${s.culprit}`);
  }
  for (const c of cards) assert.ok(!solutionCards.has(c), `solution card ${c} must never be in a hand`);
  if (redistribution) {
    const active = game.teams.filter((t) => !t.eliminated);
    for (const t of game.teams.filter((x) => x.eliminated)) assert.equal(t.cards.length, 0, 'eliminated team must hold no cards when redistribution is on');
    if (active.length > 0) {
      const sizes = active.map((t) => t.cards.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `active hand sizes must differ by at most 1, got ${sizes}`);
    }
  } else {
    for (const t of game.teams.filter((x) => x.eliminated)) {
      assert.ok(t.cardsWithdrawn, 'eliminated team cards should be flagged withdrawn when redistribution is off');
    }
  }
}

/** Assert that a team's derived knowledge is sound against the actual solution. */
export function assertKnowledgeSound(game, team) {
  const k = deriveKnowledge(game, team);
  const unsolved = game.solution.filter((s) => !s.solved);
  assert.equal(k.u, unsolved.length);
  const actualMissing = new Set(unsolved.map((s) => s.missing));
  const actualCulprits = new Set(unsolved.map((s) => s.culprit));
  const actualRooms = new Set(unsolved.map((s) => s.room));
  for (const c of k.missingCandidates) assert.ok(!k.solvedMissing.includes(c));
  for (const m of actualMissing) assert.ok(k.missingCandidates.includes(m), `actual missing ${m} must be a candidate`);
  for (const c of actualCulprits) assert.ok(k.culpritCandidates.includes(c), `actual culprit ${c} must be a candidate`);
  for (const r of actualRooms) assert.ok(k.roomCandidates.includes(r), `actual room ${r} must be a candidate`);
  assert.ok(k.missingCandidates.length >= unsolved.length);
  assert.ok(k.culpritCandidates.length >= unsolved.length);
  assert.ok(k.roomCandidates.length >= unsolved.length);
  for (const t of k.certainTriples) {
    assert.ok(
      unsolved.some((s) => s.missing === t.missing && s.room === t.room && s.culprit === t.culprit),
      `certain triple ${JSON.stringify(t)} is not part of the true unsolved solution`,
    );
  }
  return k;
}

/** True if a path is a valid corridor walk and its cost equals sum of edge costs. */
export function pathCost(path) {
  let cost = 0;
  for (let i = 1; i < path.length; i += 1) {
    const edge = ROOM_GRAPH[path[i - 1]].find((e) => e.to === path[i]);
    assert.ok(edge, `no graph edge ${path[i - 1]} -> ${path[i]}`);
    cost += edge.cost;
  }
  return cost;
}

export function checkAnswerTruth(game, team, query, answer) {
  const unsolved = game.solution.filter((s) => !s.solved);
  const solved = game.solution.filter((s) => s.solved);
  const info = answer.info;
  const t = team || { cards: [], notebook: [], observations: [], q4Given: [] };
  switch (query.questionId) {
    case 'last_seen': {
      const miss = unsolved.find((s) => s.missing === query.characterId);
      if (miss) {
        assert.equal(info.kind, 'missing-wing');
        assert.equal(info.characterId, query.characterId);
        assert.equal(info.wing, ROOM_BY_ID[miss.room].wing);
      } else if (solved.some((s) => s.missing === query.characterId)) {
        assert.equal(info.kind, 'none');
      } else {
        assert.equal(info.kind, 'missing-clear');
        assert.equal(info.characterId, query.characterId);
      }
      break;
    }
    case 'where_might_be': {
      const miss = unsolved.find((s) => s.missing === query.characterId);
      if (miss) {
        assert.equal(info.kind, 'missing-room');
        assert.equal(info.characterId, query.characterId);
        assert.equal(info.roomId, miss.room);
      } else if (solved.some((s) => s.missing === query.characterId)) {
        assert.equal(info.kind, 'none');
      } else {
        assert.equal(info.kind, 'missing-clear');
      }
      break;
    }
    case 'recent_room': {
      const hc = unsolved.find((s) => s.room === query.roomId);
      if (hc) {
        assert.equal(info.kind, 'room-culprit');
        assert.equal(info.roomId, query.roomId);
        assert.equal(info.culpritId, hc.culprit);
      } else if (solved.some((s) => s.room === query.roomId)) {
        assert.equal(info.kind, 'none');
      } else {
        assert.equal(info.kind, 'room-clear');
        assert.equal(info.roomId, query.roomId);
      }
      break;
    }
    case 'confirm': {
      const miss = unsolved.find((s) => s.missing === query.characterId);
      const culp = unsolved.find((s) => s.culprit === query.characterId);
      if (miss) {
        assert.equal(info.kind, 'missing-wing');
        assert.equal(info.wing, ROOM_BY_ID[miss.room].wing);
      } else if (culp) {
        assert.equal(info.kind, 'culprit-wing');
        assert.equal(info.characterId, query.characterId);
        assert.equal(info.wing, ROOM_BY_ID[culp.room].wing);
      } else if (solved.some((s) => s.culprit === query.characterId || s.missing === query.characterId)) {
        assert.equal(info.kind, 'none');
      } else {
        assert.equal(info.kind, 'culprit-clear');
        assert.equal(info.characterId, query.characterId);
      }
      break;
    }
    case 'unusual': {
      if (info.kind === 'room-clear') {
        assert.ok(!game.solution.some((s) => s.room === info.roomId), 'voucher room must not be a hiding room');
      } else if (info.kind === 'clean-clear') {
        for (const s of game.solution) {
          assert.notEqual(s.missing, info.characterId);
          assert.notEqual(s.culprit, info.characterId);
        }
      } else {
        assert.equal(info.kind, 'none');
      }
      break;
    }
    default:
      throw new Error(`unknown question ${query.questionId}`);
  }
  assert.ok(typeof answer.text === 'string' && answer.text.length > 5, 'answer text must be present');
  assert.ok(!answer.text.includes('{'), `unfilled placeholder in "${answer.text}"`);
  void t;
}

/** Simulate an AI turn synchronously; returns number of engine actions taken. */
export function simulateAiTurn(game, team, rng, hooks = {}) {
  let actions = 0;
  let guard = 0;
  while (game.status === 'playing' && game.turn.activeTeamIndex === team.index && guard < 30) {
    guard += 1;
    if (game.turn.phase === 'awaiting-roll') {
      if (!game.turn.questionUsed) {
        const before = deriveKnowledge(game, team);
        if (hooks.onKnowledge) hooks.onKnowledge(before, game, team);
        const q = decideQuestion(game, team);
        if (q) {
          const ans = applyQuestion(game, team.index, q);
          actions += 1;
          if (hooks.onAnswer) hooks.onAnswer(ans, game, team);
          continue;
        }
      }
      if (!game.turn.rescueUsed) {
        const acc = decideRescue(game, team);
        if (acc) {
          const k = deriveKnowledge(game, team);
          assert.ok(k.certainTriples.some((t) => t.missing === acc.missing && t.room === acc.room && t.culprit === acc.culprit), 'AI may only accuse when certain');
          const res = applyRescue(game, team.index, acc, rng);
          actions += 1;
          if (hooks.onAccuse) hooks.onAccuse(res, acc, game, team);
          continue;
        }
      }
      applyRoll(game, team.index, rng);
      actions += 1;
      continue;
    }
    if (game.turn.phase === 'awaiting-move') {
      const dest = chooseMove(game, team);
      assert.ok(dest, 'AI must choose a destination');
      applyMove(game, team.index, dest);
      actions += 1;
      continue;
    }
  }
  return actions;
}

/** Passive human turn: roll then move to the first listed valid destination. */
export function simulatePassiveHumanTurn(game, rng) {
  const team = game.teams[game.turn.activeTeamIndex];
  const roll = applyRoll(game, team.index, rng);
  applyMove(game, team.index, roll.reachable[0].roomId);
}

export { ROOMS, CAST_BY_ID };
