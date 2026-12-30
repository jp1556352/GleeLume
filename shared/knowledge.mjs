// Knowledge derivation and deductive reasoning for The Wrenfield Vanishing.
// Pure module shared by the browser (team notebook) and the server (AI players).
// Everything here is derived ONLY from information a team legitimately holds:
// its private cards, its own room observations, its own question answers, and
// publicly announced successful rescues.

import { CAST_BY_ID, ROOMS, ROOM_BY_ID, ROOMS_BY_WING, WING_BY_ID } from './content.mjs';

const MODEL_CAP = 1600;

/**
 * Derive everything a team can logically conclude.
 * @param {object} game  engine state (needs config, castIds, solution)
 * @param {object} team  team record (cards, observations, notebook)
 */
export function deriveKnowledge(game, team) {
  const solution = game.solution || [];
  const solved = solution.filter((s) => s.solved);
  const solvedMissing = new Set(solved.map((s) => s.missing));
  const solvedCulprits = new Set(solved.map((s) => s.culprit));
  const solvedRooms = new Set(solved.map((s) => s.room));
  const u = solution.length - solved.length;
  const castIds = game.castIds && game.castIds.length ? game.castIds : Object.keys(CAST_BY_ID);

  const notMissing = new Set();
  const notCulprit = new Set();
  const notRoom = new Set();

  // ---- private cards -------------------------------------------------------
  for (const cardId of team.cards || []) {
    const [type, target] = cardId.split(':');
    if (type === 'missing') notMissing.add(target);
    else if (type === 'responsible') notCulprit.add(target);
    else if (type === 'room') notRoom.add(target);
  }

  // ---- room observations ---------------------------------------------------
  const observedFound = new Set();
  for (const obs of team.observations || []) {
    if (obs.found) observedFound.add(obs.roomId);
    else notRoom.add(obs.roomId);
  }

  // ---- question answers ----------------------------------------------------
  const missingHintMap = new Map();
  const missingRoomMap = new Map(); // characterId -> roomId (exact)
  const culpritHintMap = new Map();
  const roomCulpritMap = new Map(); // roomId -> culpritId

  for (const entry of team.notebook || []) {
    const info = entry && entry.info;
    if (!info || info.kind === 'none') continue;
    switch (info.kind) {
      case 'missing-wing':
        if (!solvedMissing.has(info.characterId) && !solvedCulprits.has(info.characterId)) {
          missingHintMap.set(info.characterId, info.wing);
        }
        break;
      case 'missing-room':
        if (
          !solvedMissing.has(info.characterId) && !solvedCulprits.has(info.characterId) &&
          !solvedRooms.has(info.roomId)
        ) {
          missingRoomMap.set(info.characterId, info.roomId);
        }
        break;
      case 'missing-clear':
        notMissing.add(info.characterId);
        break;
      case 'culprit-wing':
        if (!solvedCulprits.has(info.characterId) && !solvedMissing.has(info.characterId)) {
          culpritHintMap.set(info.characterId, info.wing);
        }
        break;
      case 'culprit-clear':
        notCulprit.add(info.characterId);
        break;
      case 'clean-clear':
        notMissing.add(info.characterId);
        notCulprit.add(info.characterId);
        break;
      case 'room-culprit':
        if (!solvedRooms.has(info.roomId) && !solvedCulprits.has(info.culpritId) && !solvedMissing.has(info.culpritId)) {
          roomCulpritMap.set(info.roomId, info.culpritId);
        }
        break;
      case 'room-clear':
        notRoom.add(info.roomId);
        break;
      default:
        break;
    }
  }

  // Observations of a hiding room remain "live" only while that room's case is unsolved.
  const roomHintSet = new Set();
  for (const roomId of observedFound) {
    if (!solvedRooms.has(roomId)) roomHintSet.add(roomId);
  }
  for (const roomId of roomCulpritMap.keys()) roomHintSet.add(roomId);

  // ---- implications --------------------------------------------------------
  for (const c of solvedMissing) notCulprit.add(c);
  for (const c of solvedCulprits) notMissing.add(c);
  for (const c of missingHintMap.keys()) notCulprit.add(c);
  for (const c of missingRoomMap.keys()) notCulprit.add(c);
  for (const c of culpritHintMap.keys()) notMissing.add(c);
  for (const c of roomCulpritMap.values()) notMissing.add(c);

  // ---- candidate sets + fixed-point propagation ----------------------------
  let missingCandidates = castIds.filter((c) => !notMissing.has(c) && !solvedMissing.has(c) && !solvedCulprits.has(c));
  let culpritCandidates = castIds.filter((c) => !notCulprit.has(c) && !solvedCulprits.has(c) && !solvedMissing.has(c));
  let roomCandidates = ROOMS.filter((r) => !notRoom.has(r.id) && !solvedRooms.has(r.id)).map((r) => r.id);

  const mandatoryRooms = new Set([...roomHintSet, ...missingRoomMap.values()].filter((r) => !solvedRooms.has(r)));
  const mandatoryCulprits = new Set([...culpritHintMap.keys(), ...roomCulpritMap.values()]);
  const mandatoryMissing = new Set([...missingHintMap.keys(), ...missingRoomMap.keys()]);

  if (u > 0) {
    let changed = true;
    let guard = 0;
    while (changed && guard < 32) {
      changed = false;
      guard += 1;

      // A mandatory culprit/missing character can never be on the other side.
      if (missingCandidates.length === u) {
        const before = culpritCandidates.length;
        culpritCandidates = culpritCandidates.filter((c) => !missingCandidates.includes(c));
        if (culpritCandidates.length !== before) changed = true;
      }
      if (culpritCandidates.length === u) {
        const before = missingCandidates.length;
        missingCandidates = missingCandidates.filter((c) => !culpritCandidates.includes(c));
        if (missingCandidates.length !== before) changed = true;
      }

      // Mandatory rooms: if there are u of them, they are the whole room set.
      if (mandatoryRooms.size === u && roomCandidates.length !== u) {
        roomCandidates = roomCandidates.filter((r) => mandatoryRooms.has(r));
        changed = true;
      }
      // Mandatory missing characters: if there are u of them, they are the whole missing set.
      if (mandatoryMissing.size === u) {
        const next = missingCandidates.filter((c) => mandatoryMissing.has(c));
        if (next.length !== missingCandidates.length) { missingCandidates = next; changed = true; }
      }
      // Mandatory culprits: if there are u of them, they are the whole culprit set.
      if (mandatoryCulprits.size === u) {
        const next = culpritCandidates.filter((c) => mandatoryCulprits.has(c));
        if (next.length !== culpritCandidates.length) { culpritCandidates = next; changed = true; }
      }
      // Rooms linked to a known culprit (room-culprit answers): if all u cases have one, rooms fixed.
      if (roomCulpritMap.size === u) {
        const next = roomCandidates.filter((r) => roomCulpritMap.has(r));
        if (next.length !== roomCandidates.length) { roomCandidates = next; changed = true; }
      }
      // A room whose culprit is known must keep that culprit available.
      for (const [r, c] of roomCulpritMap) {
        if (roomCandidates.includes(r) && !culpritCandidates.includes(c)) {
          // Knowledge would be inconsistent - drop the stale pairing defensively.
          roomCulpritMap.delete(r);
          mandatoryRooms.delete(r);
          mandatoryCulprits.delete(c);
          changed = true;
        }
      }
    }
  }

  // Remove hints that are no longer consistent with the candidate sets.
  const missingHints = [...missingHintMap.entries()]
    .filter(([c]) => missingCandidates.includes(c))
    .map(([characterId, wing]) => ({ characterId, wing }));
  const missingRoomHints = [...missingRoomMap.entries()]
    .filter(([c, r]) => missingCandidates.includes(c) && roomCandidates.includes(r))
    .map(([characterId, roomId]) => ({ characterId, roomId }));
  const culpritHints = [...culpritHintMap.entries()]
    .filter(([c]) => culpritCandidates.includes(c))
    .map(([characterId, wing]) => ({ characterId, wing }));
  const roomCulpritHints = [...roomCulpritMap.entries()]
    .filter(([r, c]) => roomCandidates.includes(r) && culpritCandidates.includes(c))
    .map(([roomId, culpritId]) => ({ roomId, culpritId }));
  const roomHints = [...mandatoryRooms].filter((r) => roomCandidates.includes(r));

  const knowledge = {
    u,
    solvedCount: solved.length,
    total: solution.length,
    castIds: [...castIds],
    solvedMissing: [...solvedMissing],
    solvedCulprits: [...solvedCulprits],
    solvedRooms: [...solvedRooms],
    notMissing,
    notCulprit,
    notRoom,
    missingHints,
    missingRoomHints,
    culpritHints,
    roomCulpritHints,
    roomHints,
    missingCandidates: [...missingCandidates],
    culpritCandidates: [...culpritCandidates],
    roomCandidates: [...roomCandidates],
    certainTriples: [],
  };

  if (u > 0) {
    knowledge.certainTriples = findCertainTriples(knowledge, castIds);
  }
  return knowledge;
}

/**
 * Enumerate valid assignments consistent with the team's knowledge (capped).
 * A triple is "certain" when it appears in every consistent assignment.
 * If the model cap is hit, no certainty is claimed (conservative and safe).
 */
export function findCertainTriples(k, castIds) {
  const u = k.u;
  if (u <= 0) return [];
  const rooms = k.roomCandidates;
  const culprits = k.culpritCandidates;
  const missings = k.missingCandidates;
  if (rooms.length < u || culprits.length < u || missings.length < u) return [];

  const missingHintMap = new Map(k.missingHints.map((h) => [h.characterId, h.wing]));
  const missingRoomMap = new Map((k.missingRoomHints || []).map((h) => [h.characterId, h.roomId]));
  const fixedMissingByRoom = new Map((k.missingRoomHints || []).map((h) => [h.roomId, h.characterId]));
  const culpritHintMap = new Map(k.culpritHints.map((h) => [h.characterId, h.wing]));
  const roomCulpritMap = new Map(k.roomCulpritHints.map((h) => [h.roomId, h.culpritId]));
  const culpritFixedRoom = new Map(k.roomCulpritHints.map((h) => [h.culpritId, h.roomId]));
  const mandatoryRooms = new Set([...k.roomHints, ...k.roomCulpritHints.map((h) => h.roomId), ...missingRoomMap.values()]);
  const mandatoryCulprits = new Set([...k.culpritHints.map((h) => h.characterId), ...k.roomCulpritHints.map((h) => h.culpritId)]);
  const mandatoryMissings = new Set([...k.missingHints.map((h) => h.characterId), ...missingRoomMap.keys()]);

  // Basic consistency check for mandatory items.
  for (const r of mandatoryRooms) if (!rooms.includes(r)) return [];
  for (const c of mandatoryCulprits) if (!culprits.includes(c)) return [];
  for (const m of mandatoryMissings) if (!missings.includes(m)) return [];

  // Precompute wing compatibility lists.
  const roomWing = (r) => ROOM_BY_ID[r].wing;
  const missingAllowedForRoom = new Map();
  const culpritAllowedForRoom = new Map();
  for (const r of rooms) {
    const w = roomWing(r);
    const fixedC = roomCulpritMap.get(r);
    const fixedM = fixedMissingByRoom.get(r);
    missingAllowedForRoom.set(r, missings.filter((m) => {
      if (fixedM && m !== fixedM) return false;
      const exactRoom = missingRoomMap.get(m);
      if (exactRoom && exactRoom !== r) return false;
      const hint = missingHintMap.get(m);
      return !hint || hint === w;
    }));
    culpritAllowedForRoom.set(r, culprits.filter((c) => {
      if (fixedC && c !== fixedC) return false;
      const fixedR = culpritFixedRoom.get(c);
      if (fixedR && fixedR !== r) return false;
      const hint = culpritHintMap.get(c);
      return !hint || hint === w;
    }));
  }

  const roomIndex = new Map(rooms.map((r, i) => [r, i]));
  const mandatoryRoomIdx = [...mandatoryRooms].map((r) => roomIndex.get(r)).sort((a, b) => a - b);

  let models = 0;
  let aborted = false;
  let common = null;
  const usedCulprits = new Set();
  const usedMissings = new Set();
  const usedCulpritMandatory = new Set();
  const usedMissingMandatory = new Set();
  const usedRoomsMandatory = new Set();
  const chosen = [];

  function leaf() {
    models += 1;
    const triples = chosen.map((t) => ({ ...t, key: `${t.missing}|${t.room}|${t.culprit}` }));
    if (common === null) {
      common = new Map(triples.map((t) => [t.key, t]));
    } else {
      for (const key of [...common.keys()]) {
        if (!triples.some((t) => t.key === key)) common.delete(key);
      }
    }
    if (models >= MODEL_CAP) aborted = true;
  }

  function dfs(depth, startRoomIdx) {
    if (aborted) return;
    if (depth === u) {
      if (usedCulpritMandatory.size === mandatoryCulprits.size && usedMissingMandatory.size === mandatoryMissings.size && usedRoomsMandatory.size === mandatoryRooms.size) {
        leaf();
      }
      return;
    }
    const remainingAfter = u - depth - 1;

    for (let ri = startRoomIdx; ri < rooms.length; ri += 1) {
      // Rooms are chosen in increasing index order (unique canonical enumeration).
      // If we skip past a mandatory room, this branch can never be valid.
      if (mandatoryRoomIdx.some((mi) => mi >= startRoomIdx && mi < ri && !usedRoomsMandatory.has(rooms[mi]))) continue;
      if (rooms.length - ri < u - depth) break;

      const r = rooms[ri];
      const rWing = roomWing(r);
      const rMandatory = mandatoryRooms.has(r);
      const roomMandatoryBefore = usedRoomsMandatory.size;
      if (rMandatory) usedRoomsMandatory.add(r);
      // Check remaining mandatory rooms fit.
      if (mandatoryRooms.size - usedRoomsMandatory.size > remainingAfter) {
        if (rMandatory) usedRoomsMandatory.delete(r);
        continue;
      }

      const cList = culpritAllowedForRoom.get(r);
      for (const c of cList) {
        if (usedCulprits.has(c) || usedMissings.has(c)) continue;
        const cMandatory = mandatoryCulprits.has(c);
        if (cMandatory) usedCulpritMandatory.add(c);
        // culprit fixed to another room would have been filtered; check mandatory culprit slots
        if (mandatoryCulprits.size - usedCulpritMandatory.size > remainingAfter) {
          if (cMandatory) usedCulpritMandatory.delete(c);
          continue;
        }
        // Distinctness: every remaining culprit candidate must be usable; quick count check
        if (culprits.length - usedCulprits.size - 1 < remainingAfter) {
          if (cMandatory) usedCulpritMandatory.delete(c);
          continue;
        }
        usedCulprits.add(c);

        const mList = missingAllowedForRoom.get(r);
        for (const m of mList) {
          if (usedMissings.has(m) || usedCulprits.has(m)) continue;
          const mMandatory = mandatoryMissings.has(m);
          if (mMandatory) usedMissingMandatory.add(m);
          if (mandatoryMissings.size - usedMissingMandatory.size > remainingAfter) {
            if (mMandatory) usedMissingMandatory.delete(m);
            continue;
          }
          if (missings.length - usedMissings.size - 1 < remainingAfter) {
            if (mMandatory) usedMissingMandatory.delete(m);
            continue;
          }
          usedMissings.add(m);
          chosen.push({ missing: m, room: r, culprit: c });
          dfs(depth + 1, ri + 1);
          chosen.pop();
          usedMissings.delete(m);
          if (mMandatory) usedMissingMandatory.delete(m);
          if (aborted) break;
        }
        usedCulprits.delete(c);
        if (cMandatory) usedCulpritMandatory.delete(c);
        if (aborted) break;
      }
      if (rMandatory) usedRoomsMandatory.delete(r);
      if (aborted) break;
    }
  }

  // Fast structural rejection: hints require at least this many distinct rooms in the right wings.
  dfs(0, 0);

  if (aborted || common === null) return [];
  return [...common.values()].map(({ missing, room, culprit }) => ({ missing, room, culprit }));
}

/**
 * Human-friendly summary of derived knowledge for the controller notebook.
 */
export function summariseKnowledge(k, castIds, roomIds) {
  const cast = castIds || k.castIds;
  const rooms = roomIds || ROOMS.map((r) => r.id);
  return {
    u: k.u,
    missingPossible: k.missingCandidates,
    culpritPossible: k.culpritCandidates,
    roomsPossible: k.roomCandidates,
    missingRuledOut: cast.filter((c) => !k.missingCandidates.includes(c)),
    culpritRuledOut: cast.filter((c) => !k.culpritCandidates.includes(c)),
    roomsRuledOut: rooms.filter((r) => !k.roomCandidates.includes(r)),
    certainTriples: k.certainTriples,
    hints: describeHints(k),
  };
}

export function describeHints(k) {
  const hints = [];
  const exactMissing = new Set((k.missingRoomHints || []).map((h) => h.characterId));
  for (const h of k.missingRoomHints || []) {
    const name = CAST_BY_ID[h.characterId]?.name || h.characterId;
    const room = ROOM_BY_ID[h.roomId]?.name || h.roomId;
    hints.push({ kind: 'missing-room', text: `${name} is missing — you know they are hidden in ${room}.` });
  }
  for (const h of k.missingHints) {
    if (exactMissing.has(h.characterId)) continue;
    const name = CAST_BY_ID[h.characterId]?.name || h.characterId;
    hints.push({ kind: 'missing', text: `${name} is missing — last seen heading toward the ${WING_BY_ID[h.wing].name}.` });
  }
  for (const h of k.culpritHints) {
    const name = CAST_BY_ID[h.characterId]?.name || h.characterId;
    hints.push({ kind: 'culprit', text: `${name} is responsible — seen near the ${WING_BY_ID[h.wing].name}.` });
  }
  for (const h of k.roomCulpritHints) {
    const c = CAST_BY_ID[h.culpritId]?.name || h.culpritId;
    const r = ROOM_BY_ID[h.roomId]?.shortName || h.roomId;
    hints.push({ kind: 'room-culprit', text: `${c} was seen leaving the ${r}. Someone is hidden there.` });
  }
  const linkedRooms = new Set([
    ...k.roomCulpritHints.map((h) => h.roomId),
    ...(k.missingRoomHints || []).map((h) => h.roomId),
  ]);
  for (const r of k.roomHints) {
    if (linkedRooms.has(r)) continue;
    hints.push({ kind: 'room', text: `You know someone is hidden in ${ROOM_BY_ID[r].name}.` });
  }
  return hints;
}

/**
 * Rooms in a wing (used by tests and UI hints).
 */
export function roomsInWing(wing) {
  return ROOMS_BY_WING[wing] || [];
}
