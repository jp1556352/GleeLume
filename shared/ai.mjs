// Lightweight, rule-based AI investigators.
// AI players only ever use knowledge derived from their OWN cards, their OWN
// observations, their OWN question answers and PUBLIC solved rescues — never the
// hidden solution. The server drives the timing of their turns.

import { WITNESSES } from './content.mjs';
import { deriveKnowledge } from './knowledge.mjs';

function pickWitness(team, extra = 0) {
  // Rotate through the three witnesses for variety; deterministic per turn.
  const idx = (team.index + team.notebook.length + extra) % WITNESSES.length;
  return WITNESSES[idx].id;
}

/**
 * Choose the next question for an AI team during its turn.
 * Returns a query object or null when the AI already knows a certain answer.
 */
export function decideQuestion(game, team) {
  if (game.status !== 'playing' || !game.turn || game.turn.activeTeamIndex !== team.index) return null;
  const k = deriveKnowledge(game, team);
  if (k.u === 0 || k.certainTriples.length > 0) return null;

  const witnessId = pickWitness(team, game.turn.number % WITNESSES.length);
  const knownRoomCulprits = new Set(k.roomCulpritHints.map((h) => h.roomId));

  // (a) A room known to hide someone, but the culprit is still unknown.
  const hintRoom = k.roomHints.find((r) => !knownRoomCulprits.has(r));
  if (hintRoom) return { witnessId, questionId: 'recent_room', roomId: hintRoom };

  // (b) Probe unresolved candidate rooms (each answer clears the room or links room -> culprit).
  const probedRooms = new Set(
    team.notebook.filter((e) => e.questionId === 'recent_room' && e.target && e.target.roomId).map((e) => e.target.roomId),
  );
  const roomProbes = k.roomCandidates.filter((r) => !knownRoomCulprits.has(r) && !probedRooms.has(r));
  if (roomProbes.length > 0) {
    const r = roomProbes[(team.index + game.turn.number) % roomProbes.length];
    return { witnessId, questionId: 'recent_room', roomId: r };
  }

  // (c) Find missing characters and where they are hidden (exact room).
  const exactMissing = new Set((k.missingRoomHints || []).map((h) => h.characterId));
  const whereTried = new Set(
    team.notebook.filter((e) => (e.questionId === 'where_might_be') && e.target && e.target.characterId).map((e) => e.target.characterId),
  );
  const missingProbes = k.missingCandidates.filter((c) => !exactMissing.has(c) && !whereTried.has(c));
  if (missingProbes.length > 0) {
    const hinted = missingProbes.filter((c) => k.missingHints.some((h) => h.characterId === c));
    const pool = hinted.length > 0 ? hinted : missingProbes;
    const c = pool[(team.index + game.turn.number) % pool.length];
    return { witnessId, questionId: 'where_might_be', characterId: c };
  }

  // (d) Clear remaining culprit candidates.
  const confirmedCulprits = new Set([
    ...k.culpritHints.map((h) => h.characterId),
    ...k.roomCulpritHints.map((h) => h.culpritId),
  ]);
  const confirmTried = new Set(
    team.notebook.filter((e) => e.questionId === 'confirm' && e.target && e.target.characterId).map((e) => e.target.characterId),
  );
  const culpritProbes = k.culpritCandidates.filter((c) => !confirmedCulprits.has(c) && !confirmTried.has(c));
  if (culpritProbes.length > 0) {
    const c = culpritProbes[(team.index + game.turn.number) % culpritProbes.length];
    return { witnessId, questionId: 'confirm', characterId: c };
  }

  // (e) General vouchers as a last resort.
  return { witnessId, questionId: 'unusual' };
}

/**
 * Return a provably certain triple to accuse, or null.
 * AI players never guess: they only accuse when deductively certain.
 */
export function decideRescue(game, team) {
  if (game.status !== 'playing' || !game.turn || game.turn.activeTeamIndex !== team.index) return null;
  const k = deriveKnowledge(game, team);
  if (!k.certainTriples || k.certainTriples.length === 0) return null;
  const t = k.certainTriples[0];
  return { missing: t.missing, room: t.room, culprit: t.culprit };
}

/**
 * Choose a reachable destination, preferring rooms the AI has not yet cleared
 * or positively identified (so the room observation can teach it something new).
 */
export function chooseMove(game, team) {
  const options = (game.turn && game.turn.reachable) || [];
  if (options.length === 0) return null;
  const k = deriveKnowledge(game, team);
  const unknown = options.filter((o) => k.roomCandidates.includes(o.roomId) && !k.roomHints.includes(o.roomId));
  if (unknown.length > 0) return unknown[0].roomId;
  const candidates = options.filter((o) => k.roomCandidates.includes(o.roomId));
  if (candidates.length > 0) return candidates[0].roomId;
  return options[0].roomId;
}
