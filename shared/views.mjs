// View builders: the ONLY place game state is shaped for clients.
// Public (TV) views never include private cards, notebooks, observations,
// host/team tokens or any part of the unsolved solution.

import { describeCard } from './content.mjs';
import { computeDisappearances, sortCards } from './engine.mjs';

/**
 * @param {object} game engine state
 * @param {object} presence { connectedTeamIndexes:number[], hostConnected:boolean, aiThinking?:boolean }
 */
export function buildPublicView(game, presence = {}) {
  const connected = new Set(presence.connectedTeamIndexes || []);
  const playing = game.status === 'playing';
  const total = game.solution.length || computeDisappearances(game.config.disappearanceMode, game.config.teamCount);
  const solved = game.solution.filter((s) => s.solved);
  const active = game.turn && playing ? game.teams[game.turn.activeTeamIndex] : null;
  return {
    gameId: game.id || null,
    status: game.status,
    paused: Boolean(game.paused),
    config: { ...game.config },
    castIds: [...(game.castIds || [])],
    disappearancesTotal: total,
    disappearancesRemaining: game.solution.length ? total - solved.length : total,
    turn: playing && game.turn ? {
      number: game.turn.number,
      activeTeamIndex: game.turn.activeTeamIndex,
      activeTeamId: game.teams[game.turn.activeTeamIndex].id,
      phase: game.turn.phase,
      dice: game.turn.dice ? [...game.turn.dice] : null,
      total: game.turn.total,
      reachable: (game.turn.reachable || []).map((r) => ({ roomId: r.roomId, cost: r.cost })),
      questionUsed: game.turn.questionUsed,
      rescueUsed: game.turn.rescueUsed,
    } : null,
    lastRoll: game.lastRoll ? { ...game.lastRoll, dice: [...game.lastRoll.dice] } : null,
    teams: game.teams.map((t) => ({
      id: t.id,
      index: t.index,
      name: t.name,
      investigatorId: t.investigatorId,
      isAI: t.isAI,
      lives: t.lives,
      eliminated: t.eliminated,
      rescueCount: t.rescueCount,
      position: t.position,
      connected: t.isAI ? null : connected.has(t.index),
      isTurn: Boolean(active && active.index === t.index),
    })),
    solvedCases: solved.map((s) => ({
      missing: s.missing,
      room: s.room,
      culprit: s.culprit,
      solvedByTeamId: s.solvedByTeamId,
      solvedByTeamName: s.solvedByTeamName,
      solvedTurn: s.solvedTurn,
    })),
    announcements: game.announcements.map((a) => ({ ...a, meta: a.meta ? { ...a.meta } : null })),
    result: game.result ? { ...game.result, rescueCounts: game.result.rescueCounts.map((r) => ({ ...r })) } : null,
    aiThinking: Boolean(presence.aiThinking),
  };
}

/**
 * Host (shared TV) view. Adds join URLs (which contain team tokens) for human
 * teams so the TV can show/re-display QR codes. Never sent to controllers.
 */
export function buildHostView(game, presence = {}, joinUrls = {}) {
  const view = buildPublicView(game, presence);
  view.joinUrls = { ...joinUrls };
  return view;
}

/**
 * Private controller view for one team.
 */
export function buildTeamView(game, teamIndex, presence = {}) {
  const base = buildPublicView(game, presence);
  const t = game.teams[teamIndex];
  if (!t) return null;
  const canAct = !base.paused && base.status === 'playing' && !t.eliminated && base.turn && base.turn.activeTeamIndex === t.index;
  return {
    ...base,
    you: {
      teamId: t.id,
      index: t.index,
      name: t.name,
      investigatorId: t.investigatorId,
      lives: t.lives,
      eliminated: t.eliminated,
      rescueCount: t.rescueCount,
      cards: t.eliminated ? [] : sortCards(t.cards).map(describeCard),
      cardsWithdrawn: Boolean(t.eliminated && t.cardsWithdrawn),
      notebook: t.notebook.map((n) => ({ ...n, info: { ...n.info }, target: n.target ? { ...n.target } : null })),
      observations: t.observations.map((o) => ({ ...o })),
      accusations: t.accusationLog.map((a) => ({ ...a })),
      notifications: t.notifications.map((n) => ({ ...n, meta: n.meta ? { ...n.meta } : null })),
      canAct: Boolean(canAct),
      isTurn: Boolean(canAct),
    },
  };
}
