import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveKnowledge, findCertainTriples } from '../../shared/knowledge.mjs';
import {
  makeGame, seededRng, assertKnowledgeSound, checkAnswerTruth, mulberry32,
} from './helpers.mjs';
import { applyQuestion, applyRescue, applyRoll, applyMove, answerQuestion, GameError } from '../../shared/engine.mjs';
import { ROOMS, ROOM_BY_ID, CAST_BY_ID, QUESTIONS, WITNESSES, ROOMS_BY_WING } from '../../shared/content.mjs';

function blankTeam(game, index = 0) {
  return {
    index, cards: [], notebook: [], observations: [], q4Given: [], eliminated: false,
    observationsX: [],
  };
}

function emptyNotebookTeam(game) {
  const { teams } = game;
  return { index: 0, cards: [], notebook: [], observations: [], q4Given: [], eliminated: false, teamRef: teams[0] };
}

test('private cards rule characters and rooms out of the solution', () => {
  const { game } = makeGame(501, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const team = blankTeam(game);
  const cast = game.castIds;
  team.cards = [`missing:${cast[0]}`, `responsible:${cast[1]}`, 'room:library', 'room:study'];
  const k = deriveKnowledge(game, team);
  assert.ok(k.notMissing.has(cast[0]));
  assert.ok(!k.notCulprit.has(cast[0]));
  assert.ok(!k.notMissing.has(cast[1]));
  assert.ok(k.notCulprit.has(cast[1]));
  assert.ok(!k.missingCandidates.includes(cast[0]));
  assert.ok(k.missingCandidates.includes(cast[1]));
  assert.ok(!k.culpritCandidates.includes(cast[1]));
  assert.ok(k.culpritCandidates.includes(cast[0]));
  assert.ok(!k.roomCandidates.includes('library'));
  assert.ok(!k.roomCandidates.includes('study'));
  assert.equal(k.roomCandidates.length, 8);
  assert.equal(k.u, 1);
});

test('room observations: "all calm" clears a room, "found" makes it mandatory while unsolved', () => {
  const { game } = makeGame(502, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const sol = game.solution[0];
  const calmRooms = ROOMS.filter((r) => r.id !== sol.room).map((r) => r.id);
  const team = blankTeam(game);
  team.observations = [
    { roomId: calmRooms[0], found: false, turn: 1 },
    { roomId: calmRooms[1], found: false, turn: 2 },
    { roomId: sol.room, found: true, turn: 3 },
  ];
  const k = deriveKnowledge(game, team);
  assert.ok(k.notRoom.has(calmRooms[0]));
  assert.ok(k.notRoom.has(calmRooms[1]));
  assert.ok(!k.roomCandidates.includes(calmRooms[0]));
  assert.ok(k.roomCandidates.includes(sol.room), 'a found room is not ruled out');
  assert.deepEqual(k.roomHints, [sol.room]);
  // Once that case is publicly solved, the observation is spent.
  sol.solved = true;
  const k2 = deriveKnowledge(game, team);
  assert.equal(k2.roomHints.length, 0);
  assert.ok(!k2.roomCandidates.includes(sol.room));
  assert.equal(k2.u, 0);
  assert.deepEqual(k2.certainTriples, []);
});

test('exact clues give a certain triple: missing-room + room-culprit on the same room', () => {
  const { game } = makeGame(503, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const sol = game.solution[0];
  const team = blankTeam(game);
  team.notebook = [
    { info: { kind: 'missing-room', characterId: sol.missing, roomId: sol.room } },
    { info: { kind: 'room-culprit', roomId: sol.room, culpritId: sol.culprit } },
  ];
  const k = deriveKnowledge(game, team);
  assert.ok(k.missingRoomHints.some((h) => h.characterId === sol.missing && h.roomId === sol.room));
  assert.ok(k.roomCulpritHints.some((h) => h.roomId === sol.room && h.culpritId === sol.culprit));
  assert.deepEqual(k.certainTriples, [{ missing: sol.missing, room: sol.room, culprit: sol.culprit }]);
  // The culprit is never a missing-candidate, the missing character never a culprit-candidate.
  assert.ok(!k.culpritCandidates.includes(sol.missing));
  assert.ok(!k.missingCandidates.includes(sol.culprit));
});

test('wing hints + cleared rooms force a triple when only one room fits the wing', () => {
  const { game } = makeGame(504, { teamCount: 6, humanCount: 6, disappearanceMode: 'single' });
  const sol = game.solution[0];
  const wing = ROOM_BY_ID[sol.room].wing;
  const wingRooms = ROOMS.filter((r) => r.wing === wing).map((r) => r.id);
  assert.ok(wingRooms.length >= 2);
  const team = blankTeam(game);
  team.notebook = [
    { info: { kind: 'missing-wing', characterId: sol.missing, wing } },
    { info: { kind: 'culprit-wing', characterId: sol.culprit, wing } },
    // Clear every other room in that wing; other wings are ruled out by compatibility only.
    ...wingRooms.filter((r) => r !== sol.room).map((r) => ({ info: { kind: 'room-clear', roomId: r } })),
  ];
  // Without the room-clear facts the triple is far from certain (many rooms in the wing).
  const loose = deriveKnowledge(game, { ...team, notebook: team.notebook.slice(0, 2) });
  assert.equal(loose.certainTriples.length, 0);
  // With them, only sol.room can host both the missing character and the culprit.
  const k = deriveKnowledge(game, team);
  assert.deepEqual(k.certainTriples, [{ missing: sol.missing, room: sol.room, culprit: sol.culprit }]);
});

test('fixed-point propagation: exactly-u candidates on one side removes them from the other', () => {
  const { game } = makeGame(505, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  assert.equal(game.solution.length, 2);
  const team = blankTeam(game);
  const solM = game.solution.map((s) => s.missing);
  // Rule out everyone else as missing (via clean-clear: rules out missing and culprit).
  const others = game.castIds.filter((c) => !game.solution.some((s) => s.missing === c || s.culprit === c));
  team.notebook = others.map((c) => ({ info: { kind: 'clean-clear', characterId: c } }));
  const k = deriveKnowledge(game, team);
  assert.equal(k.u, 2);
  // missingCandidates = 2 missing + 2 culprits = 4 before propagation; the two culprits are
  // known to be the only other viable missing candidates, so both sides have 4 candidates.
  assert.equal(k.missingCandidates.length, 4);
  assert.equal(k.culpritCandidates.length, 4);
  // Now explicitly clear the two missing characters as culprits -> exactly 2 missing candidates
  // remain, so those two must be the missing people and can no longer be culprits.
  team.notebook.push(...solM.map((c) => ({ info: { kind: 'culprit-clear', characterId: c } })));
  const k2 = deriveKnowledge(game, team);
  assert.deepEqual([...k2.missingCandidates].sort(), [...solM].sort());
  assert.equal(k2.culpritCandidates.length, 2);
  for (const m of solM) assert.ok(!k2.culpritCandidates.includes(m));
  assertKnowledgeSound(game, { ...team, cards: [], observations: [], q4Given: [] });
});

test('solved cases are excluded from all candidate sets', () => {
  const { game } = makeGame(506, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  const [a, b] = game.solution;
  a.solved = true;
  const team = blankTeam(game);
  const k = deriveKnowledge(game, team);
  assert.equal(k.u, 1);
  assert.ok(!k.missingCandidates.includes(a.missing));
  assert.ok(!k.missingCandidates.includes(a.culprit));
  assert.ok(!k.culpritCandidates.includes(a.culprit));
  assert.ok(!k.culpritCandidates.includes(a.missing));
  assert.ok(!k.roomCandidates.includes(a.room));
  assert.ok(k.missingCandidates.includes(b.missing));
  assert.ok(k.roomCandidates.includes(b.room));
  // Stale hints about the solved case are dropped.
  team.notebook = [
    { info: { kind: 'missing-room', characterId: a.missing, roomId: a.room } },
    { info: { kind: 'room-culprit', roomId: a.room, culpritId: a.culprit } },
  ];
  const k2 = deriveKnowledge(game, team);
  assert.equal(k2.missingRoomHints.length, 0);
  assert.equal(k2.roomCulpritHints.length, 0);
  assert.deepEqual(k2.certainTriples, []);
});

test('certain triples are never claimed when candidates are wide open', () => {
  const { game } = makeGame(507, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  const k = deriveKnowledge(game, blankTeam(game));
  assert.equal(k.u, 2);
  assert.deepEqual(k.certainTriples, []);
});

test('certainty soundness under a full interrogation: a team that asks everything ends up certain', () => {
  const configs = [
    { teamCount: 6, humanCount: 6, disappearanceMode: 'single' },
    { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' },
    { teamCount: 18, humanCount: 18, disappearanceMode: 'perSix' },
    { teamCount: 24, humanCount: 24, disappearanceMode: 'perSix' },
  ];
  for (let seed = 1; seed <= 3; seed += 1) {
    for (const cfg of configs) {
      const { game } = makeGame(seed * 101 + cfg.teamCount, cfg);
      const team = game.teams[0];
      // Keep the team's private cards; wipe everything else so the interrogation is the only source.
      team.notebook = [];
      team.observations = [];
      team.q4Given = [];
      const ask = (query) => {
        const before = deriveKnowledge(game, team);
        const ans = answerQuestion(game, team, query);
        checkAnswerTruth(game, team, query, ans);
        team.notebook.push({ n: team.notebook.length + 1, info: ans.info, witnessId: query.witnessId, questionId: query.questionId, target: null, kind: ans.kind, text: ans.text });
        if (ans.voucherKey) team.q4Given.push(ans.voucherKey);
        assertKnowledgeSound(game, team);
        return { before, ans };
      };
      // Ask rooms, characters and vouchers in a round-robin fashion.
      let roomIdx = 0;
      let charIdx = 0;
      let guard = 0;
      let solved = 0;
      const w = WITNESSES[seed % WITNESSES.length].id;
      while (deriveKnowledge(game, team).certainTriples.length === 0 && guard < 120) {
        guard += 1;
        const k = deriveKnowledge(game, team);
        if (k.u === 0) break;
        // Rooms first, then characters.
        const probeRooms = k.roomCandidates.filter((r) => !team.notebook.some((n) => n.questionId === 'recent_room' && n.target && n.target.roomId === r));
        if (probeRooms.length > 0) {
          const r = probeRooms[0];
          const { ans } = ask({ witnessId: w, questionId: 'recent_room', roomId: r });
          team.notebook[team.notebook.length - 1].target = { roomId: r };
          if (ans.info.kind === 'none' && ans.info.kind !== 'room-culprit') { /* noop */ }
          roomIdx += 1;
          continue;
        }
        const probeChars = k.missingCandidates.filter((c) => !team.notebook.some((n) => n.questionId === 'where_might_be' && n.target && n.target.characterId === c));
        if (probeChars.length > 0) {
          const c = probeChars[0];
          const { ans } = ask({ witnessId: w, questionId: 'where_might_be', characterId: c });
          team.notebook[team.notebook.length - 1].target = { characterId: c };
          void ans;
          charIdx += 1;
          continue;
        }
        const { ans } = ask({ witnessId: w, questionId: 'unusual' });
        if (ans.info.kind === 'none') break;
      }
      const finalK = deriveKnowledge(game, team);
      assertKnowledgeSound(game, team);
      // By exhaustive questioning the team must be able to prove at least one whole triple.
      assert.ok(finalK.certainTriples.length >= 1, `cfg=${JSON.stringify(cfg)} seed=${seed}: expected a certain triple after ${guard} questions (u=${finalK.u})`);
      // Every certain triple must be a real unsolved case.
      const unsolved = game.solution.filter((s) => !s.solved);
      for (const t of finalK.certainTriples) {
        assert.ok(unsolved.some((s) => s.missing === t.missing && s.room === t.room && s.culprit === t.culprit));
      }
      // Now "solve" those triples: a certain triple must be solvable.
      const t = finalK.certainTriples[0];
      team.accusationLog = [];
      // Use a fresh seat so the game-level assertions are easy: mark solved directly via applyRescue
      // by temporarily making this the active team.
      game.turn.activeTeamIndex = 0;
      game.turn.phase = 'awaiting-roll';
      game.turn.rescueUsed = false;
      const res = applyRescue(game, 0, t);
      assert.equal(res.success, true, 'a previously certain triple must be a correct accusation');
      solved += 1;
      assert.ok(solved >= 1);
      void roomIdx; void charIdx;
    }
  }
});

test('random interrogation fuzz: knowledge stays sound at every step and never produces a false certainty', () => {
  const configs = [
    { teamCount: 6, humanCount: 6, disappearanceMode: 'single', diceCount: 1 },
    { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix', diceCount: 2 },
    { teamCount: 18, humanCount: 18, disappearanceMode: 'perSix', diceCount: 1 },
    { teamCount: 24, humanCount: 24, disappearanceMode: 'perSix', diceCount: 2 },
  ];
  for (let seed = 1; seed <= 8; seed += 1) {
    const cfg = configs[seed % configs.length];
    const { game } = makeGame(seed * 211 + 3, cfg);
    const rng = mulberry32(seed * 7919);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    for (let turn = 0; turn < 24 && game.status === 'playing'; turn += 1) {
      const idx = game.turn.activeTeamIndex;
      const team = game.teams[idx];
      // Ask a random valid question.
      if (!game.turn.questionUsed && rng() < 0.85) {
        const q = pick(QUESTIONS);
        const query = { witnessId: pick(WITNESSES).id, questionId: q.id };
        if (q.target === 'character') query.characterId = pick(game.castIds);
        if (q.target === 'room') query.roomId = pick(ROOMS).id;
        const ans = applyQuestion(game, idx, query);
        checkAnswerTruth(game, team, query, ans);
      }
      // Occasionally gamble on a random accusation (mostly wrong) to eliminate teams.
      if (!game.turn.rescueUsed && rng() < 0.18) {
        const sol = game.solution.find((s) => !s.solved);
        const correct = rng() < 0.3;
        const acc = correct
          ? { missing: sol.missing, room: sol.room, culprit: sol.culprit }
          : { missing: pick(game.castIds), room: pick(ROOMS).id, culprit: pick(game.castIds) };
        const res = applyRescue(game, idx, acc, mulberry32(seed + turn));
        if (res.success) assert.ok(game.solution.some((s) => s.solved));
        if (res.eliminated) assert.ok(team.eliminated);
      }
      if (game.status !== 'playing') break;
      // Every team's knowledge must remain sound after every state change.
      for (const t of game.teams) {
        if (t.eliminated) {
          // Eliminated teams may keep old knowledge; it must still be sound w.r.t. public state.
        }
        assertKnowledgeSound(game, t);
      }
      if (game.turn.activeTeamIndex === idx) {
        const roll = applyRoll(game, idx, rng);
        assert.ok(roll.reachable.length > 0);
        const dest = pick(roll.reachable);
        const mv = applyMove(game, idx, dest.roomId);
        const expectedFound = game.solution.some((s) => !s.solved && s.room === dest.roomId);
        assert.equal(mv.observation.found, expectedFound);
      }
    }
  }
});

test('solver respects the model cap: no certainties claimed when enumeration aborts early', () => {
  // A knowledge state with u=2 and wide open candidates yields no certainties quickly.
  const t0 = Date.now();
  const { game } = makeGame(508, { teamCount: 24, humanCount: 24, disappearanceMode: 'perSix' });
  const k = deriveKnowledge(game, blankTeam(game));
  const elapsed = Date.now() - t0;
  assert.equal(k.certainTriples.length, 0);
  assert.ok(elapsed < 1500, `derivation took too long (${elapsed}ms)`);
  // Synthetic state where every combination is valid: certainty must be empty.
  const synthetic = {
    u: 2,
    solvedMissing: [], solvedCulprits: [], solvedRooms: [],
    castIds: game.castIds,
    notMissing: new Set(), notCulprit: new Set(), notRoom: new Set(),
    missingHints: [], missingRoomHints: [], culpritHints: [], roomCulpritHints: [], roomHints: [],
    missingCandidates: [...game.castIds],
    culpritCandidates: [...game.castIds],
    roomCandidates: ROOMS.map((r) => r.id),
  };
  const certain = findCertainTriples(synthetic, game.castIds);
  assert.deepEqual(certain, []);
});

test('knowledge does not mutate team data', () => {
  const { game } = makeGame(509, { teamCount: 12, humanCount: 12, disappearanceMode: 'perSix' });
  const team = game.teams[0];
  const snapshot = JSON.stringify({ cards: team.cards, notebook: team.notebook, observations: team.observations });
  deriveKnowledge(game, team);
  assert.equal(JSON.stringify({ cards: team.cards, notebook: team.notebook, observations: team.observations }), snapshot);
});
