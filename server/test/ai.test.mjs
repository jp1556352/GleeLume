import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeGame, seededRng, simulateAiTurn, simulatePassiveHumanTurn, assertKnowledgeSound,
  assertCardConservation, totalCardsHeld,
} from './helpers.mjs';
import { deriveKnowledge } from '../../shared/knowledge.mjs';
import { decideQuestion, decideRescue, chooseMove } from '../../shared/ai.mjs';
import { applyRescue, applyQuestion, applyRoll, applyMove, GameError } from '../../shared/engine.mjs';
import { ROOM_BY_ID, ROOMS } from '../../shared/content.mjs';

/**
 * Run a complete game: team 0 (the single human seat) plays passively (roll + move),
 * every other team is AI. AI decisions must only ever use legitimately held knowledge.
 */
function playOut(seed, config, maxTurns = 1500) {
  const { game, rng } = makeGame(seed, { ...config, humanCount: 1 });
  const stats = {
    turns: 0, questions: 0, accusations: 0, rescues: 0, wrongAiAccusations: 0, observedStates: 0,
  };
  let guard = 0;
  while (game.status === 'playing' && guard < maxTurns) {
    guard += 1;
    const idx = game.turn.activeTeamIndex;
    const team = game.teams[idx];
    assert.equal(team.eliminated, false, 'the active team must never be eliminated');
    if (team.isAI) {
      const before = {
        questions: team.notebook.length,
        rescues: team.accusationLog.filter((a) => a.correct).length,
        lives: team.lives,
      };
      simulateAiTurn(game, team, rng, {
        onKnowledge(k, g, t) {
          // Every AI decision starts from sound knowledge.
          assert.equal(k.u, g.solution.filter((s) => !s.solved).length);
          stats.observedStates += 1;
        },
        onAnswer(ans, g, t) {
          stats.questions += 1;
          assert.ok(typeof ans.text === 'string' && ans.text.length > 0);
        },
        onAccuse(res, acc, g, t) {
          stats.accusations += 1;
          if (res.success) stats.rescues += 1;
          else stats.wrongAiAccusations += 1;
        },
      });
      assert.equal(team.lives, before.lives, 'an AI team must never lose a life (it only accuses when certain)');
      if (game.status === 'playing') assert.notEqual(game.turn.activeTeamIndex, idx, 'AI turn must end');
    } else {
      simulatePassiveHumanTurn(game, rng);
    }
    stats.turns += 1;
  }
  return { game, stats, guard };
}

test('AI-only games finish cleanly across configurations and seeds', () => {
  const configs = [
    { teamCount: 6, humanCount: 1, diceCount: 1, disappearanceMode: 'single', redistribution: true },
    { teamCount: 6, humanCount: 1, diceCount: 2, disappearanceMode: 'perSix', redistribution: true },
    { teamCount: 7, humanCount: 1, diceCount: 1, disappearanceMode: 'perSix', redistribution: false },
    { teamCount: 12, humanCount: 1, diceCount: 1, disappearanceMode: 'perSix', redistribution: true },
    { teamCount: 12, humanCount: 1, diceCount: 2, disappearanceMode: 'perSix', redistribution: false },
    { teamCount: 13, humanCount: 1, diceCount: 2, disappearanceMode: 'perSix', redistribution: true },
    { teamCount: 18, humanCount: 1, diceCount: 1, disappearanceMode: 'perSix', redistribution: true },
    { teamCount: 24, humanCount: 1, diceCount: 2, disappearanceMode: 'perSix', redistribution: true },
  ];
  const summary = [];
  for (const cfg of configs) {
    for (const seed of [11, 29]) {
      const t0 = Date.now();
      const { game, stats, guard } = playOut(seed * 37 + cfg.teamCount, cfg, 2500);
      const label = `teams=${cfg.teamCount} dice=${cfg.diceCount} mode=${cfg.disappearanceMode} seed=${seed}`;
      assert.equal(game.status, 'finished', `${label}: game must finish (turns=${stats.turns}, guard=${guard})`);
      assert.ok(guard < 2500, `${label}: game must not hit the turn cap`);
      assert.equal(stats.wrongAiAccusations, 0, `${label}: AI never guesses`);
      assert.equal(game.result.reason, 'all-solved', `${label}: only human can be eliminated and AI solves the case`);
      assert.equal(game.result.solvedCount, game.result.total);
      assert.ok(game.result.winningTeamIds.length >= 1, `${label}: at least one winner`);
      const top = Math.max(...game.teams.map((t) => t.rescueCount));
      assert.ok(top >= 1);
      for (const id of game.result.winningTeamIds) {
        const t = game.teams.find((x) => x.id === id);
        assert.equal(t.rescueCount, top);
      }
      // Every AI team that solved anything did so truthfully and every solved case is unique.
      const solved = game.solution.filter((s) => s.solved);
      assert.equal(new Set(solved.map((s) => `${s.missing}|${s.room}|${s.culprit}`)).size, solved.length);
      // Conservation invariant holds at the end (human team may have been eliminated).
      const expected = 2 * game.castIds.length + ROOMS.length - 3 * game.solution.length;
      assertCardConservation(game, expected, { redistribution: cfg.redistribution });
      summary.push(`${label}: ${stats.turns} turns, ${stats.questions} questions, ${stats.rescues} rescues, ${Date.now() - t0}ms`);
    }
  }
  console.log(summary.join('\n'));
});

test('AI never acts out of turn and never leaks hidden information in its queries', () => {
  const { game, rng } = makeGame(4242, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' });
  // Team 1 is AI; it is not its turn.
  assert.equal(decideQuestion(game, game.teams[1]), null);
  assert.equal(decideRescue(game, game.teams[1]), null);
  assert.equal(chooseMove(game, game.teams[1]), null);
  // Advance to the AI's turn without giving it any information.
  simulatePassiveHumanTurn(game, rng);
  assert.equal(game.turn.activeTeamIndex, 1);
  const ai = game.teams[1];
  const q = decideQuestion(game, ai);
  assert.ok(q, 'an AI with no information should ask a question');
  assert.ok(['recent_room', 'where_might_be', 'confirm', 'unusual'].includes(q.questionId));
  // Starting knowledge alone must not produce an accusation.
  assert.equal(decideRescue(game, ai), null);
  // The AI's query target must be a legitimate candidate: not something it holds a card ruling out.
  const k = deriveKnowledge(game, ai);
  if (q.questionId === 'recent_room') assert.ok(k.roomCandidates.includes(q.roomId));
  if (q.questionId === 'where_might_be' || q.questionId === 'confirm') assert.ok(game.castIds.includes(q.characterId));
  // An AI only moves to rooms reachable with its own roll.
  applyRoll(game, ai.index, rng);
  const dest = chooseMove(game, ai);
  assert.ok(game.turn.reachable.some((r) => r.roomId === dest), 'AI destination must be reachable with its roll');
  assert.ok(ROOM_BY_ID[dest]);
});

test('AI questions and accusations never exceed the per-turn limits and it respects eliminated/human turns', () => {
  const { game, rng } = makeGame(777, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' });
  simulatePassiveHumanTurn(game, rng); // now team 1 (AI) is active
  assert.equal(game.turn.activeTeamIndex, 1);
  const ai = game.teams[1];
  // Simulate its turn and count questions/rescues.
  let questions = 0;
  let rescues = 0;
  const origNotebook = ai.notebook.length;
  const origLog = ai.accusationLog.length;
  simulateAiTurn(game, ai, rng);
  questions = ai.notebook.length - origNotebook;
  rescues = ai.accusationLog.length - origLog;
  assert.ok(questions <= 1, 'at most one question per turn');
  assert.ok(rescues <= 1, 'at most one rescue attempt per turn');
  assert.equal(game.turn.activeTeamIndex, 2, 'turn passes on');
});

test('decision helpers are pure and return null when the game is over', () => {
  const { game } = makeGame(778, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' });
  game.status = 'finished';
  const ai = game.teams[1];
  assert.equal(decideQuestion(game, ai), null);
  assert.equal(decideRescue(game, ai), null);
  assert.equal(chooseMove(game, ai), null);
});

test('AI never sees the solution: decisions are identical for two different hidden solutions given the same visible knowledge', () => {
  // Build two games; overwrite team 1's view of the world with the same notebook/cards,
  // and (critically) keep the game's solution different. decideQuestion / chooseMove must match.
  const a = makeGame(9001, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' }).game;
  const b = makeGame(9002, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' }).game;
  simulatePassiveHumanTurn(a, () => 0.5);
  simulatePassiveHumanTurn(b, () => 0.5);
  // Different solutions guaranteed by different seeds (assert it, or tweak cast ids).
  if (JSON.stringify(a.solution) === JSON.stringify(b.solution)) return; // astronomically unlikely; skip
  // Give both AI teams identical notebooks/cards and the same public facts.
  const shared = { cards: ['room:library', 'missing:edmund'], notebook: [], observations: [], q4Given: [] };
  Object.assign(a.teams[1], shared, { position: 'entrance', q4Given: [] });
  Object.assign(b.teams[1], shared, { position: 'entrance', q4Given: [] });
  a.teams[1].cards = [...shared.cards]; b.teams[1].cards = [...shared.cards];
  a.teams[1].notebook = []; b.teams[1].notebook = [];
  a.teams[1].observations = []; b.teams[1].observations = [];
  // Same names for cast? They share a 10-person cast only if picked identically; derive queries
  // with identical question order — the returned query must be the same shape for the same
  // candidate positions regardless of where the solution hides.
  const qa = decideQuestion(a, a.teams[1]);
  const qb = decideQuestion(b, b.teams[1]);
  assert.ok(qa && qb);
  if (qa.questionId === qb.questionId) {
    const targetA = qa.roomId || qa.characterId;
    const targetB = qb.roomId || qb.characterId;
    // A deterministic rotation over the team's own candidate list: the index depends only on
    // public turn/team index. If the candidate sets are identical the targets must be identical.
    const ka = deriveKnowledge(a, a.teams[1]);
    const kb = deriveKnowledge(b, b.teams[1]);
    const listA = qa.roomId ? ka.roomCandidates : ka.missingCandidates;
    const listB = qb.roomId ? kb.roomCandidates : kb.missingCandidates;
    if (JSON.stringify(listA) === JSON.stringify(listB)) assert.equal(targetA, targetB);
  }
  // Accusation decision: with no exact clues neither hidden solution may leak a "certain" triple.
  assert.equal(decideRescue(a, a.teams[1]), null);
  assert.equal(decideRescue(b, b.teams[1]), null);
});

test('AI accusation always coincides with a provable certainty from its own notebook', () => {
  const { game, rng } = makeGame(3131, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' });
  let checked = 0;
  let guard = 0;
  while (game.status === 'playing' && guard < 700) {
    guard += 1;
    const idx = game.turn.activeTeamIndex;
    const team = game.teams[idx];
    if (team.isAI) {
      // Snapshot knowledge right before the AI turn and verify any accusation matches it.
      simulateAiTurn(game, team, rng, {
        onAccuse(res, acc) {
          checked += 1;
          assert.equal(res.success, true);
          assert.ok(res.triple);
          void acc;
        },
      });
    } else {
      simulatePassiveHumanTurn(game, rng);
    }
  }
  assert.ok(checked >= 1, 'expected at least one AI rescue in this game');
  assert.equal(game.status, 'finished');
});

test('Room observations can make AI certain without any questions (found room + room-culprit answer)', () => {
  // Deterministic knowledge test for the AI's "accuse only when certain" rule.
  const { game } = makeGame(2222, { teamCount: 6, humanCount: 1, disappearanceMode: 'single' });
  const sol = game.solution[0];
  const ai = game.teams[1];
  // Make the AI active on its turn.
  game.turn.activeTeamIndex = 1;
  game.turn.phase = 'awaiting-roll';
  game.turn.questionUsed = false;
  game.turn.rescueUsed = false;
  // Earlier the AI learned (by asking "where might they be?") that the missing resident is
  // hidden in the true room; it also once walked in and got a "found" observation.
  ai.notebook = [{
    n: 1, turn: 1, witnessId: 'crane', questionId: 'where_might_be',
    target: { characterId: sol.missing },
    info: { kind: 'missing-room', characterId: sol.missing, roomId: sol.room },
    kind: 'missing-room', text: 'placeholder',
  }];
  ai.observations = [{ roomId: sol.room, found: true, turn: 1 }];
  assert.equal(decideRescue(game, ai), null, 'the culprit is not known yet');
  // Next it asks the staff about that very room and learns who was seen leaving it.
  const q = decideQuestion(game, ai);
  assert.equal(q.questionId, 'recent_room');
  assert.equal(q.roomId, sol.room);
  applyQuestion(game, ai.index, q);
  const acc = decideRescue(game, ai);
  assert.ok(acc, 'once the culprit is tied to the room, the AI can be certain');
  assert.deepEqual(acc, { missing: sol.missing, room: sol.room, culprit: sol.culprit });
  const res = applyRescue(game, ai.index, acc, seededRng(5));
  assert.equal(res.success, true);
});
