import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLobby, updateLobby, startGame, applyRoll, applyMove, applyQuestion, applyRescue, getReachable,
  computeDisappearances, castSizeFor, sanitizeTeamName, validateConfig, DEFAULT_CONFIG, GameError,
  answerQuestion, activeTeams, teamById,
} from '../../shared/engine.mjs';
import {
  ROOMS, ROOM_BY_ID, CAST, CAST_BY_ID, WITNESSES, QUESTIONS, INVESTIGATORS, RULES, ROOM_GRAPH,
} from '../../shared/content.mjs';
import {
  seededRng, makeGame, expectGameError, assertCardConservation, totalCardsHeld, allHeldCards,
  assertKnowledgeSound, pathCost, checkAnswerTruth,
} from './helpers.mjs';

// ---------------------------------------------------------------------------
test('disappearance rules: single and per-six with round-down + minimum one', () => {
  assert.equal(computeDisappearances('single', 6), 1);
  assert.equal(computeDisappearances('single', 24), 1);
  const cases = { 6: 1, 7: 1, 11: 1, 12: 2, 17: 2, 18: 3, 23: 3, 24: 4 };
  for (const [teams, expected] of Object.entries(cases)) {
    assert.equal(computeDisappearances('perSix', Number(teams)), expected, `teams=${teams}`);
  }
});

test('config validation rejects invalid settings', () => {
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, diceCount: 3 }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, disappearanceMode: 'weird' }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, teamCount: 5 }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, teamCount: 25 }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, humanCount: 0 }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, humanCount: 7, teamCount: 6 }), 'INVALID_CONFIG');
  expectGameError(() => validateConfig({ ...DEFAULT_CONFIG, teamCount: 6.5 }), 'INVALID_CONFIG');
});

test('sanitizeTeamName strips markup/control chars and enforces length', () => {
  assert.equal(sanitizeTeamName('  The   <b>Rose</b>  Pair '), 'The bRose/b Pair');
  assert.equal(sanitizeTeamName('<script>alert(1)</script>'), 'scriptalert(1)/script');
  assert.equal(sanitizeTeamName('\u0000\u0007'), '');
  assert.equal(sanitizeTeamName('  Rosé & Co  '), 'Rosé & Co');
  assert.equal(Array.from(sanitizeTeamName('A'.repeat(80))).length, RULES.TEAM_NAME_MAX);
});

test('lobby: six positions minimum, AI fills seats, investigators unique, names editable', () => {
  const game = createLobby({ teamCount: 6, humanCount: 1 }, seededRng(1));
  assert.equal(game.status, 'lobby');
  assert.equal(game.teams.length, 6);
  assert.equal(game.teams.filter((t) => !t.isAI).length, 1);
  assert.equal(game.teams.filter((t) => t.isAI).length, 5);
  const ids = game.teams.map((t) => t.investigatorId);
  assert.equal(new Set(ids).size, 6);
  assert.equal(game.teams[0].name, 'Team 1');
  assert.match(game.teams[1].name, /Sergeant/);

  updateLobby(game, {
    config: { diceCount: 2, disappearanceMode: 'perSix', redistribution: false, teamCount: 8, humanCount: 3 },
    teamNames: ['<b>Oak</b>', 'Willow', '', 'AI One', 'AI Two', 'AI Three', 'AI Four', 'AI Five'],
  });
  assert.equal(game.config.diceCount, 2);
  assert.equal(game.config.redistribution, false);
  assert.equal(game.teams.length, 8);
  assert.equal(game.teams.filter((t) => t.isAI).length, 5);
  assert.equal(game.teams[0].name, 'bOak/b');
  assert.equal(game.teams[1].name, 'Willow');
  assert.equal(game.teams[2].name, 'Team 3');
  assert.equal(game.teams[3].name, 'AI One');
  assert.equal(new Set(game.teams.map((t) => t.investigatorId)).size, 8);

  // Shrinking preserves valid state and humanCount must fit.
  updateLobby(game, { config: { teamCount: 6, humanCount: 1 } });
  assert.equal(game.teams.length, 6);
  expectGameError(() => updateLobby(game, { config: { humanCount: 7 } }), 'INVALID_CONFIG');
  // Invalid settings never corrupt the lobby.
  assert.equal(game.config.teamCount, 6);
});

test('cast size increases with teams: 10 base, up to 24', () => {
  assert.equal(castSizeFor(6), 10);
  assert.equal(castSizeFor(10), 10);
  assert.equal(castSizeFor(11), 11);
  assert.equal(castSizeFor(18), 18);
  assert.equal(castSizeFor(24), 24);
  assert.equal(castSizeFor(24), CAST.length);
});

// ---------------------------------------------------------------------------
test('start game: solution, deck and hands are valid across the configuration matrix', () => {
  const matrix = [
    { teamCount: 6, humanCount: 1, diceCount: 1, disappearanceMode: 'single' },
    { teamCount: 6, humanCount: 6, diceCount: 2, disappearanceMode: 'perSix' },
    { teamCount: 7, humanCount: 1, diceCount: 1, disappearanceMode: 'perSix' },
    { teamCount: 12, humanCount: 12, diceCount: 2, disappearanceMode: 'perSix' },
    { teamCount: 13, humanCount: 2, diceCount: 1, disappearanceMode: 'perSix' },
    { teamCount: 18, humanCount: 5, diceCount: 2, disappearanceMode: 'perSix' },
    { teamCount: 24, humanCount: 24, diceCount: 2, disappearanceMode: 'perSix' },
    { teamCount: 24, humanCount: 1, diceCount: 1, disappearanceMode: 'single' },
  ];
  for (const cfg of matrix) {
    for (const redistribution of [true, false]) {
      const { game } = makeGame(100 + cfg.teamCount + (cfg.diceCount * 7), { ...cfg, redistribution });
      const d = computeDisappearances(cfg.disappearanceMode, cfg.teamCount);
      assert.equal(game.status, 'playing');
      assert.equal(game.solution.length, d);
      const C = game.castIds.length;
      assert.equal(C, castSizeFor(cfg.teamCount));
      assert.equal(new Set(game.castIds).size, C);
      const missing = game.solution.map((s) => s.missing);
      const culprits = game.solution.map((s) => s.culprit);
      const rooms = game.solution.map((s) => s.room);
      assert.equal(new Set(missing).size, d, 'missing must be distinct');
      assert.equal(new Set(culprits).size, d, 'culprits must be distinct');
      assert.equal(new Set(rooms).size, d, 'rooms must be distinct');
      for (const m of missing) assert.ok(!culprits.includes(m), 'missing and culprits must be disjoint');
      for (const id of [...missing, ...culprits]) assert.ok(game.castIds.includes(id), 'solution characters must be in the case cast');
      for (const r of rooms) assert.ok(ROOM_BY_ID[r], 'solution room must exist');

      const expectedCards = 2 * C + ROOMS.length - 3 * d;
      assert.equal(totalCardsHeld(game), expectedCards);
      const sizes = game.teams.map((t) => t.cards.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'hands differ by at most 1');
      assert.ok(Math.min(...sizes) >= 1, 'every team receives at least one card');
      assertCardConservation(game, expectedCards, { redistribution });
      for (const t of game.teams) {
        assert.equal(t.lives, 2);
        assert.equal(t.eliminated, false);
        assert.equal(t.position, 'entrance');
      }
      assert.equal(game.turn.activeTeamIndex, 0);
      assert.equal(game.turn.phase, 'awaiting-roll');
      assert.equal(game.turn.number, 1);
    }
  }
});

test('starting twice is rejected and random seeds produce varied, valid solutions', () => {
  const { game, rng } = makeGame(7, { teamCount: 6, humanCount: 6 });
  expectGameError(() => startGame(game, rng), 'NOT_IN_LOBBY');
  const fingerprints = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const g = makeGame(seed * 13, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' }).game;
    const missing = g.solution.map((s) => s.missing);
    assert.equal(new Set(missing).size, 2);
    for (const id of g.castIds) assert.ok(CAST_BY_ID[id]);
    fingerprints.add(g.solution.map((s) => `${s.missing}/${s.room}/${s.culprit}`).sort().join('|'));
  }
  assert.ok(fingerprints.size > 30, 'solutions should vary between seeds');
});

// ---------------------------------------------------------------------------
test('movement graph: costs, paths and dice allowance', () => {
  for (const room of ROOMS) {
    const r1 = getReachable(room.id, 1);
    assert.ok(r1.length >= 1, `${room.id} must have at least one 1-step destination`);
    for (const opt of r1) {
      assert.ok(opt.cost <= 1);
      assert.notEqual(opt.roomId, room.id);
      const cost = pathCost(opt.path);
      assert.equal(cost, opt.cost, 'path cost must equal reported cost');
      assert.equal(opt.path[0], room.id);
      assert.equal(opt.path[opt.path.length - 1], opt.roomId);
    }
  }
  const fromEntrance1 = getReachable('entrance', 1).map((r) => r.roomId).sort();
  assert.deepEqual(fromEntrance1, ['ballroom', 'kitchen', 'music']);
  const fromEntrance2 = getReachable('entrance', 2);
  // entrance-kitchen-games is 2 steps, entrance-ballroom-conservatory is 3, etc.
  assert.deepEqual(fromEntrance2.filter((r) => r.cost === 2).map((r) => r.roomId).sort(), ['conservatory', 'dining', 'drawing', 'games', 'library']);
  // All 10 rooms are connected.
  const all = getReachable('entrance', 99).map((r) => r.roomId);
  assert.equal(all.length, 9);
  // Graph is symmetric.
  for (const [from, edges] of Object.entries(ROOM_GRAPH)) {
    for (const e of edges) {
      assert.ok(ROOM_GRAPH[e.to].some((back) => back.to === from && back.cost === e.cost), `edge ${from}-${e.to} must be symmetric`);
    }
  }
});

test('rolling, valid and invalid movement, out-of-turn prevention', () => {
  // rng -> 0 gives die 1; first die 1 is only reachable rooms cost <= 1 from entrance.
  const { game } = makeGame(3, { teamCount: 6, humanCount: 6, diceCount: 1 });
  const zeroRng = () => 0; // always rolls 1
  expectGameError(() => applyRoll(game, 1, zeroRng), 'NOT_YOUR_TURN');
  expectGameError(() => applyMove(game, 0, 'library'), 'WRONG_PHASE');
  const roll = applyRoll(game, 0, zeroRng);
  assert.deepEqual(roll.dice, [1]);
  assert.equal(roll.total, 1);
  assert.deepEqual(roll.reachable.map((r) => r.roomId).sort(), ['ballroom', 'kitchen', 'music']);
  assert.equal(game.turn.phase, 'awaiting-move');
  expectGameError(() => applyRoll(game, 0, zeroRng), 'WRONG_PHASE');
  expectGameError(() => applyMove(game, 0, 'library'), 'INVALID_DESTINATION');
  expectGameError(() => applyMove(game, 0, 'entrance'), 'INVALID_DESTINATION');
  expectGameError(() => applyMove(game, 0, 'nowhere'), 'INVALID_DESTINATION');
  expectGameError(() => applyMove(game, 1, 'ballroom'), 'NOT_YOUR_TURN');
  const moved = applyMove(game, 0, 'music');
  assert.equal(moved.to, 'music');
  assert.equal(moved.from, 'entrance');
  assert.deepEqual(moved.path, ['entrance', 'music']);
  assert.equal(game.teams[0].position, 'music');
  assert.equal(game.turn.activeTeamIndex, 1);
  assert.equal(game.turn.number, 2);
  assert.equal(game.turn.phase, 'awaiting-roll');
  expectGameError(() => applyMove(game, 0, 'ballroom'), 'NOT_YOUR_TURN');
});

test('two dice mode rolls both dice and allows larger totals', () => {
  const { game } = makeGame(4, { teamCount: 6, humanCount: 6, diceCount: 2 });
  let i = 0;
  const seq = [0.99, 0.99]; // 6 + 6
  const roll = applyRoll(game, 0, () => seq[i++]);
  assert.deepEqual(roll.dice, [6, 6]);
  assert.equal(roll.total, 12);
  assert.ok(roll.reachable.length >= 8, 'high roll reaches most rooms');
  const maxCost = Math.max(...roll.reachable.map((r) => r.cost));
  assert.ok(maxCost <= 12);
  const move = applyMove(game, 0, roll.reachable[roll.reachable.length - 1].roomId);
  assert.ok(move.path.length >= 2);
});

test('room observation is truthful (found only in unsolved hiding rooms) and turns advance', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const config = seed % 3 === 0
      ? { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix', diceCount: 2 }
      : { teamCount: 6, humanCount: 6, disappearanceMode: 'single', diceCount: seed % 2 ? 1 : 2 };
    const { game, rng } = makeGame(seed * 17, config);
    for (let turn = 0; turn < 20 && game.status === 'playing'; turn += 1) {
      const team = game.teams[game.turn.activeTeamIndex];
      const roll = applyRoll(game, team.index, rng);
      const dest = roll.reachable[turn % roll.reachable.length];
      const before = game.turn.number;
      const res = applyMove(game, team.index, dest.roomId);
      const expectedFound = game.solution.some((s) => !s.solved && s.room === dest.roomId);
      assert.equal(res.observation.found, expectedFound);
      assert.equal(res.observation.roomId, dest.roomId);
      assert.equal(team.position, dest.roomId);
      assert.equal(game.turn.number, before + 1);
      assert.equal(game.turn.activeTeamIndex, (team.index + 1) % game.teams.length);
    }
  }
});

// ---------------------------------------------------------------------------
test('questions: one per turn, active team only, targets validated', () => {
  const { game } = makeGame(21, { teamCount: 6, humanCount: 6 });
  expectGameError(() => applyQuestion(game, 1, { witnessId: 'pemberton', questionId: 'unusual' }), 'NOT_YOUR_TURN');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'nobody', questionId: 'unusual' }), 'INVALID_QUESTION');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'pemberton', questionId: 'telepathy' }), 'INVALID_QUESTION');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'pemberton', questionId: 'last_seen' }), 'INVALID_QUESTION');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'pemberton', questionId: 'last_seen', characterId: 'ghost' }), 'INVALID_QUESTION');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'pemberton', questionId: 'recent_room', roomId: 'attic' }), 'INVALID_QUESTION');
  const ans = applyQuestion(game, 0, { witnessId: 'crane', questionId: 'unusual' });
  assert.ok(ans.text.length > 10);
  assert.equal(game.turn.questionUsed, true);
  assert.equal(game.turn.phase, 'awaiting-roll', 'asking a question does not consume the roll');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'crane', questionId: 'unusual' }), 'QUESTION_USED');
  // Rolling and moving resets the question allowance for the next turn.
  applyRoll(game, 0, () => 0.5);
  applyMove(game, 0, game.turn.reachable[0].roomId);
  assert.equal(game.turn.questionUsed, false);
  // A team may also ask after rolling, before choosing a room.
  const roll = applyRoll(game, 1, () => 0.5);
  assert.ok(roll.dice.length === 1);
  applyQuestion(game, 1, { witnessId: 'tilly', questionId: 'unusual' });
  assert.equal(game.turn.phase, 'awaiting-move');
  applyMove(game, 1, roll.reachable[0].roomId);
});

test('every answer is truthful and consistent across witnesses and many seeds', () => {
  const configs = [
    { teamCount: 6, humanCount: 6, disappearanceMode: 'single' },
    { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix', diceCount: 2 },
    { teamCount: 18, humanCount: 18, disappearanceMode: 'perSix' },
    { teamCount: 24, humanCount: 24, disappearanceMode: 'perSix', diceCount: 2 },
  ];
  for (let seed = 1; seed <= 6; seed += 1) {
    const cfg = configs[seed % configs.length];
    const { game } = makeGame(seed * 31 + 5, cfg);
    const team = game.teams[0];
    for (const q of QUESTIONS) {
      for (const w of WITNESSES) {
        const makeQuery = () => {
          if (q.target === 'character') {
            for (const c of game.castIds) {
              const query = { witnessId: w.id, questionId: q.id, characterId: c };
              const a = answerQuestion(game, team, query);
              checkAnswerTruth(game, team, query, a);
            }
          } else if (q.target === 'room') {
            for (const r of ROOMS) {
              const query = { witnessId: w.id, questionId: q.id, roomId: r.id };
              const a = answerQuestion(game, team, query);
              checkAnswerTruth(game, team, query, a);
            }
          } else {
            const probeTeam = { ...team, notebook: [], q4Given: [] };
            const query = { witnessId: w.id, questionId: q.id };
            const first = answerQuestion(game, probeTeam, query);
            checkAnswerTruth(game, probeTeam, query, first);
            // Deterministic phrasing for the same witness + question.
            const again = answerQuestion(game, probeTeam, query);
            assert.equal(again.text, first.text);
            // Asking the same question to a different witness gives the same FACT.
            const other = answerQuestion(game, { ...probeTeam, q4Given: [] }, { witnessId: WITNESSES.find((x) => x.id !== w.id).id, questionId: q.id });
            assert.deepEqual(other.info, first.info, 'facts must be consistent across witnesses');
          }
        };
        makeQuery();
      }
    }
  }
});

test('"anything unusual" never repeats and never reveals a solution card', () => {
  const { game } = makeGame(55, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const team = game.teams[0];
  const solutionRooms = new Set(game.solution.map((s) => s.room));
  const involved = new Set();
  for (const s of game.solution) { involved.add(s.missing); involved.add(s.culprit); }
  // Vouchers the team does not already hold as private cards (Q4 never repeats known facts).
  const knownRooms = new Set(team.cards.filter((c) => c.startsWith('room:')).map((c) => c.slice('room:'.length)));
  const knownMissing = new Set(team.cards.filter((c) => c.startsWith('missing:')).map((c) => c.slice(8)));
  const knownResp = new Set(team.cards.filter((c) => c.startsWith('responsible:')).map((c) => c.slice(12)));
  // A character clean-clear is new information unless the team already knows BOTH
  // that the character is not missing and that they are not responsible.
  const expectedVouchers = ROOMS.filter((r) => !solutionRooms.has(r.id) && !knownRooms.has(r.id)).length
    + game.castIds.filter((c) => !involved.has(c) && !(knownMissing.has(c) && knownResp.has(c))).length;
  assert.ok(expectedVouchers < 17, 'the test team should hold at least one card that suppresses a voucher');
  const infos = [];
  for (let i = 0; i < expectedVouchers + 3; i += 1) {
    game.turn.questionUsed = false;
    const ans = applyQuestion(game, team.index, { witnessId: 'pemberton', questionId: 'unusual' });
    infos.push(ans.info);
    if (ans.info.kind === 'room-clear') assert.ok(!solutionRooms.has(ans.info.roomId));
    if (ans.info.kind === 'clean-clear') assert.ok(!involved.has(ans.info.characterId));
  }
  const facts = infos.filter((i) => i.kind !== 'none').map((i) => `${i.kind}:${i.roomId || i.characterId}`);
  assert.equal(new Set(facts).size, facts.length, 'voucher answers must not repeat');
  assert.equal(facts.length, expectedVouchers, 'all true vouchers should be delivered');
  assert.equal(infos[infos.length - 1].kind, 'none');
});

test('question answers stay truthful after a case is solved', () => {
  const { game } = makeGame(77, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  const first = game.solution[0];
  const res = applyRescue(game, 0, { missing: first.missing, room: first.room, culprit: first.culprit });
  assert.equal(res.success, true);
  assert.equal(res.remaining, 1);
  const team = game.teams[1];
  for (const q of QUESTIONS) {
    if (q.target === 'character') {
      for (const c of game.castIds) {
        const query = { witnessId: 'pemberton', questionId: q.id, characterId: c };
        checkAnswerTruth(game, team, query, answerQuestion(game, team, query));
      }
    } else if (q.target === 'room') {
      for (const r of ROOMS) {
        const query = { witnessId: 'crane', questionId: q.id, roomId: r.id };
        checkAnswerTruth(game, team, query, answerQuestion(game, team, query));
      }
    } else {
      const ans = answerQuestion(game, { ...team, q4Given: [] }, { witnessId: 'tilly', questionId: q.id });
      checkAnswerTruth(game, team, { witnessId: 'tilly', questionId: q.id }, ans);
    }
  }
});

// ---------------------------------------------------------------------------
test('correct rescue: no life lost, case solved, public announcement, turn continues', () => {
  const { game, rng } = makeGame(88, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  const [caseA, caseB] = game.solution;
  expectGameError(() => applyRescue(game, 1, { missing: caseA.missing, room: caseA.room, culprit: caseA.culprit }), 'NOT_YOUR_TURN');
  expectGameError(() => applyRescue(game, 0, { missing: 'nobody', room: caseA.room, culprit: caseA.culprit }), 'INVALID_RESCUE');
  expectGameError(() => applyRescue(game, 0, { missing: caseA.missing, room: 'moon', culprit: caseA.culprit }), 'INVALID_RESCUE');

  const res = applyRescue(game, 0, { missing: caseA.missing, room: caseA.room, culprit: caseA.culprit });
  assert.equal(res.success, true);
  assert.equal(res.remaining, 1);
  assert.equal(res.gameOver, false);
  assert.equal(game.teams[0].lives, 2, 'correct rescue never costs a life');
  assert.equal(game.teams[0].rescueCount, 1);
  assert.equal(game.turn.activeTeamIndex, 0, 'successful team continues its turn');
  assert.equal(game.turn.phase, 'awaiting-roll');
  assert.equal(game.turn.rescueUsed, true);
  const ann = game.announcements.find((a) => a.type === 'rescue-success');
  assert.ok(ann.text.includes(CAST_BY_ID[caseA.missing].name));
  assert.ok(ann.text.includes(ROOM_BY_ID[caseA.room].name));
  assert.ok(ann.text.includes(CAST_BY_ID[caseA.culprit].name));
  assert.equal(ann.meta.remaining, 1);
  // A second accusation in the same turn is blocked.
  expectGameError(() => applyRescue(game, 0, { missing: caseB.missing, room: caseB.room, culprit: caseB.culprit }), 'RESCUE_USED');
  // ...but the team still rolls and moves.
  const roll = applyRoll(game, 0, rng);
  applyMove(game, 0, roll.reachable[0].roomId);
  assert.equal(game.turn.activeTeamIndex, 1);
});

test('solving every disappearance ends the game and declares the top investigator(s)', () => {
  const { game, rng } = makeGame(99, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  assert.equal(game.solution.length, 2);
  // Team 0 solves the first case.
  applyRescue(game, 0, { missing: game.solution[0].missing, room: game.solution[0].room, culprit: game.solution[0].culprit });
  applyRoll(game, 0, rng); applyMove(game, 0, game.turn.reachable[0].roomId);
  // Teams 1..10 simply take a turn each, team 11 solves the second case.
  for (let i = 1; i <= 10; i += 1) { applyRoll(game, i, rng); applyMove(game, i, game.turn.reachable[0].roomId); }
  assert.equal(game.turn.activeTeamIndex, 11);
  const res = applyRescue(game, 11, { missing: game.solution[1].missing, room: game.solution[1].room, culprit: game.solution[1].culprit });
  assert.equal(res.success, true);
  assert.equal(res.gameOver, true);
  assert.equal(game.status, 'finished');
  assert.equal(game.result.reason, 'all-solved');
  assert.equal(game.result.solvedCount, 2);
  assert.equal(game.result.total, 2);
  assert.deepEqual(game.result.winningTeamIds.sort(), ['t0', 't11']);
  assert.equal(game.announcements[game.announcements.length - 1].type, 'game-over');
  // No further actions once finished.
  expectGameError(() => applyRoll(game, 0, rng), 'NOT_PLAYING');
  expectGameError(() => applyRescue(game, 0, { missing: game.solution[0].missing, room: game.solution[0].room, culprit: game.solution[0].culprit }), 'NOT_PLAYING');
});

test('incorrect rescue: life lost, solution not revealed, elimination after second miss', () => {
  const { game, rng } = makeGame(123, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const sol = game.solution[0];
  const wrongCharacters = game.castIds.filter((c) => c !== sol.missing && c !== sol.culprit);
  const wrongAcc = { missing: wrongCharacters[0], room: sol.room, culprit: sol.culprit };

  const r1 = applyRescue(game, 0, wrongAcc);
  assert.equal(r1.success, false);
  assert.equal(r1.livesRemaining, 1);
  assert.equal(r1.eliminated, false);
  assert.equal(game.teams[0].eliminated, false);
  assert.equal(game.status, 'playing');
  assert.equal(game.turn.activeTeamIndex, 0, 'team continues after first miss');
  const failAnn = game.announcements.find((a) => a.type === 'rescue-fail');
  assert.equal(failAnn.text, 'Incorrect accusation — Team 1 loses a life.');
  assert.ok(!JSON.stringify(failAnn).includes(sol.room));
  assert.ok(!JSON.stringify(failAnn).includes(sol.missing));
  assert.ok(!JSON.stringify(failAnn).includes(sol.culprit));
  assert.equal(failAnn.meta.missing, undefined);

  // Same turn: cannot accuse again.
  expectGameError(() => applyRescue(game, 0, wrongAcc), 'RESCUE_USED');
  // Finish turn, advance through all other teams back to team 0.
  applyRoll(game, 0, rng); applyMove(game, 0, game.turn.reachable[0].roomId);
  for (let i = 1; i < 6; i += 1) { applyRoll(game, i, rng); applyMove(game, i, game.turn.reachable[0].roomId); }
  assert.equal(game.turn.activeTeamIndex, 0);
  // Second miss eliminates team 0.
  const r2 = applyRescue(game, 0, wrongAcc);
  assert.equal(r2.success, false);
  assert.equal(r2.livesRemaining, 0);
  assert.equal(r2.eliminated, true);
  assert.equal(game.teams[0].eliminated, true);
  assert.equal(game.teams[0].lives, 0);
  assert.equal(game.turn.activeTeamIndex, 1, 'turn passes to the next active team');
  assert.equal(game.status, 'playing');
  const elim = game.announcements.find((a) => a.type === 'eliminated');
  assert.ok(elim.text.includes('Team 1'));
  assert.ok(!JSON.stringify(elim).includes(sol.room));
  // Eliminated teams can never act again.
  for (let round = 0; round < 6 && game.turn.activeTeamIndex !== 5; round += 1) {
    const idx = game.turn.activeTeamIndex;
    applyRoll(game, idx, rng); applyMove(game, idx, game.turn.reachable[0].roomId);
  }
  applyRoll(game, 5, rng); applyMove(game, 5, game.turn.reachable[0].roomId);
  assert.equal(game.turn.activeTeamIndex, 1, 'eliminated team 0 is skipped in turn order');
  expectGameError(() => applyRoll(game, 0, rng), 'ELIMINATED');
  expectGameError(() => applyQuestion(game, 0, { witnessId: 'pemberton', questionId: 'unusual' }), 'ELIMINATED');
  expectGameError(() => applyRescue(game, 0, wrongAcc), 'ELIMINATED');
  // Team 1 can still solve the case and win.
  const win = applyRescue(game, 1, { missing: sol.missing, room: sol.room, culprit: sol.culprit });
  assert.equal(win.success, true);
  assert.equal(game.status, 'finished');
  assert.deepEqual(game.result.winningTeamIds, ['t1']);
});

// ---------------------------------------------------------------------------
test('card redistribution enabled: cards move to remaining teams as equally as possible', () => {
  const { game, rng } = makeGame(200, { teamCount: 6, humanCount: 6, disappearanceMode: 'single', redistribution: true });
  const total = totalCardsHeld(game);
  const sol = game.solution[0];
  const wrong = { missing: game.castIds.find((c) => c !== sol.missing && c !== sol.culprit), room: sol.room, culprit: sol.culprit };
  const originalTeam0Cards = [...game.teams[0].cards];
  assert.ok(originalTeam0Cards.length >= 4);
  const s01 = game.teams[0].cards.length;
  const s11 = game.teams[1].cards.length;

  // Eliminate team 0 (two wrong accusations over two of its turns).
  applyRescue(game, 0, wrong); // life 2 -> 1
  applyRoll(game, 0, rng); applyMove(game, 0, game.turn.reachable[0].roomId);
  // Let teams 1..5 take a turn each.
  for (let i = 1; i <= 5; i += 1) { applyRoll(game, i, rng); applyMove(game, i, game.turn.reachable[0].roomId); }
  assert.equal(game.turn.activeTeamIndex, 0);
  const res = applyRescue(game, 0, wrong);
  assert.equal(res.eliminated, true);
  assert.equal(res.redistribution.enabled, true);
  assert.equal(res.redistribution.moved, s01);
  assert.equal(game.teams[0].cards.length, 0);
  assertCardConservation(game, total, { redistribution: true });
  // Every original card of team 0 now sits with an active team, exactly once.
  const activeCards = game.teams.filter((t) => !t.eliminated).flatMap((t) => t.cards);
  for (const card of originalTeam0Cards) assert.ok(activeCards.includes(card));
  // Notifications inform recipients privately.
  const recipients = game.teams.filter((t) => t.notifications.some((n) => n.kind === 'cards-received'));
  assert.ok(recipients.length >= 1);
  for (const t of recipients) {
    assert.ok(t.notifications.some((n) => n.text.includes('Team 1')));
  }
  // Public announcement never reveals card contents.
  const elim = game.announcements.filter((a) => a.type === 'eliminated').pop();
  for (const card of originalTeam0Cards) assert.ok(!elim.text.includes(card));
  assert.ok(s11 >= 0);

  // Eliminate two more teams in a row to confirm balancing holds repeatedly.
  for (const victim of [1, 2]) {
    // Team `victim` needs two turns: use wrong accusations.
    if (game.turn.activeTeamIndex !== victim) {
      let guard = 0;
      while (game.turn.activeTeamIndex !== victim && guard < 20) {
        const idx = game.turn.activeTeamIndex;
        applyRoll(game, idx, rng); applyMove(game, idx, game.turn.reachable[0].roomId);
        guard += 1;
      }
    }
    applyRescue(game, victim, wrong);
    applyRoll(game, victim, rng); applyMove(game, victim, game.turn.reachable[0].roomId);
    let guard = 0;
    while (game.turn.activeTeamIndex !== victim && guard < 20) {
      const idx = game.turn.activeTeamIndex;
      applyRoll(game, idx, rng); applyMove(game, idx, game.turn.reachable[0].roomId);
      guard += 1;
    }
    const r = applyRescue(game, victim, wrong);
    assert.equal(r.eliminated, true);
    assertCardConservation(game, total, { redistribution: true });
  }
});

test('card redistribution disabled: eliminated team cards are withdrawn and never moved', () => {
  const { game, rng } = makeGame(201, { teamCount: 6, humanCount: 6, disappearanceMode: 'single', redistribution: false });
  const total = totalCardsHeld(game);
  const sol = game.solution[0];
  const wrong = { missing: game.castIds.find((c) => c !== sol.missing && c !== sol.culprit), room: sol.room, culprit: sol.culprit };
  const team0Cards = [...game.teams[0].cards];
  const othersBefore = game.teams.slice(1).map((t) => [...t.cards]);
  applyRescue(game, 0, wrong);
  applyRoll(game, 0, rng); applyMove(game, 0, game.turn.reachable[0].roomId);
  for (let i = 1; i <= 5; i += 1) { applyRoll(game, i, rng); applyMove(game, i, game.turn.reachable[0].roomId); }
  const res = applyRescue(game, 0, wrong);
  assert.equal(res.eliminated, true);
  assert.equal(res.redistribution.enabled, false);
  assert.equal(res.redistribution.moved, 0);
  assert.deepEqual(game.teams[0].cards, team0Cards, 'eliminated team keeps its cards outside active play');
  assert.equal(game.teams[0].cardsWithdrawn, true);
  for (let i = 1; i < 6; i += 1) assert.deepEqual(game.teams[i].cards, othersBefore[i - 1], 'active hands unchanged');
  assertCardConservation(game, total, { redistribution: false });
  const elim = game.announcements.filter((a) => a.type === 'eliminated').pop();
  assert.ok(elim.text.includes('withdrawn from play'));
  assert.ok(!game.teams.slice(1).some((t) => t.notifications.some((n) => n.kind === 'cards-received')));
});

test('if every team is eliminated the game ends with the mystery unsolved', () => {
  const { game, rng } = makeGame(202, { teamCount: 6, humanCount: 6, disappearanceMode: 'single', redistribution: true });
  const total = totalCardsHeld(game);
  const sol = game.solution[0];
  const wrong = { missing: game.castIds.find((c) => c !== sol.missing && c !== sol.culprit), room: sol.room, culprit: sol.culprit };
  let safety = 0;
  while (game.status === 'playing' && safety < 200) {
    safety += 1;
    const idx = game.turn.activeTeamIndex;
    const activeBefore = game.teams.filter((t) => !t.eliminated).length;
    if (!game.turn.rescueUsed) applyRescue(game, idx, wrong);
    if (activeBefore > 1) {
      // While at least one other team remains, every card must stay in active hands.
      assertCardConservation(game, total, { redistribution: true });
    }
    if (game.status === 'playing' && game.turn.activeTeamIndex === idx) {
      applyRoll(game, idx, rng); applyMove(game, idx, game.turn.reachable[0].roomId);
    }
  }
  assert.equal(game.status, 'finished');
  assert.equal(game.result.reason, 'all-eliminated');
  assert.deepEqual(game.result.winningTeamIds, []);
  assert.ok(game.teams.every((t) => t.eliminated));
  assert.deepEqual(activeTeams(game), []);
  // With redistribution on, the final team's hand leaves play: no active teams, no recipients.
  assert.equal(totalCardsHeld(game), 0);
  assert.equal(game.result.solvedCount, 0);
  assert.equal(game.announcements[game.announcements.length - 1].type, 'game-over');
  assert.equal(game.announcements[game.announcements.length - 2].type, 'eliminated');
  assert.equal(game.announcements[game.announcements.length - 2].meta.final, true);
  expectGameError(() => applyRoll(game, 0, rng), 'NOT_PLAYING');
});

test('knowledge is sound for every team at the start of a game', () => {
  for (const cfg of [
    { teamCount: 6, humanCount: 6, disappearanceMode: 'single' },
    { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' },
    { teamCount: 24, humanCount: 24, disappearanceMode: 'perSix' },
  ]) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const { game } = makeGame(seed * 9 + cfg.teamCount, cfg);
      for (const team of game.teams) assertKnowledgeSound(game, team);
    }
  }
});

test('investigators and content are complete and unique', () => {
  assert.equal(INVESTIGATORS.length, 24);
  assert.equal(new Set(INVESTIGATORS.map((i) => i.id)).size, 24);
  assert.equal(new Set(INVESTIGATORS.map((i) => i.initials)).size, 24);
  assert.equal(new Set(INVESTIGATORS.map((i) => i.color.toLowerCase())).size, 24);
  assert.equal(CAST.length, 24);
  assert.equal(new Set(CAST.map((c) => c.id)).size, 24);
  assert.equal(new Set(CAST.map((c) => c.name)).size, 24);
  assert.equal(ROOMS.length, 10);
  assert.equal(WITNESSES.length, 3);
  assert.equal(QUESTIONS.length, 5);
  // Witnesses are not part of the cast (so "ask the missing person" can never happen).
  const castNames = new Set(CAST.map((c) => c.name));
  for (const w of WITNESSES) assert.ok(!castNames.has(w.name));
  // Every question template exists for all witnesses.
  for (const w of WITNESSES) {
    for (const kind of ['missingWing', 'missingRoom', 'missingClear', 'culpritWing', 'culpritClear', 'roomCulprit', 'roomClear', 'voucherRoom', 'voucherCharacter', 'none', 'solvedMissing', 'solvedCulpritConfirm', 'solvedRoom']) {
      assert.ok(Array.isArray(w.voice[kind]) && w.voice[kind].length > 0, `${w.id}.${kind}`);
    }
  }
});

test('GameError is a proper Error subclass', () => {
  const err = new GameError('X', 'message');
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'GameError');
  assert.equal(err.code, 'X');
  assert.equal(teamById(createLobby({}, seededRng(1)), 't2').index, 2);
});
