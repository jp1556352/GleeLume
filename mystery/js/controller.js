// Clue & Seek — private phone controller.
//
// Each phone holds one team's join token. It receives only that team's private
// view from the authoritative server: its own cards, notebook, room observations
// and private notes. Nothing on this page is ever shown on the shared TV.

import {
  ROOMS, ROOM_BY_ID, WING_BY_ID, CAST_BY_ID, WITNESSES, WITNESS_BY_ID,
  QUESTIONS, QUESTION_BY_ID, CARD_TYPE_LIST, INVESTIGATOR_BY_ID,
  investigatorFullName,
} from '../../shared/content.mjs';
import { deriveKnowledge, describeHints } from '../../shared/knowledge.mjs';
import { portraitSVG, investigatorTokenSVG, diceSVG, logoMarkSVG, icon } from './art.js';
import { Connection, RequestError, wsUrl, nextReqId } from './net.js';
import { loadTeamToken, saveTeamToken, clearTeamToken } from './settings.js';
import { esc, qs, qsa, announce, openModal, closeAllModals, timeAgo } from './ui.js';
import { rulesHTML, QUICK_TIPS } from './rules.js';

const SETTINGS_KEY = 'gleelume.controllerSettings.v1';

const state = {
  token: null,
  conn: null,
  connStatus: 'closed',
  everConnected: false,
  connSlow: false,
  view: null,
  fatal: null,
  screen: 'loading',
  tab: 'turn',
  busy: false,
  helloInFlight: false,
  unconfirmed: null,
  lastHandledReqId: null,
  results: [],
  reviewFromFinished: false,
  settings: { reduceMotion: false, highContrast: false, textSize: 'normal' },
  renderKeys: { turn: '', cards: '', notes: '' },
  topKey: '',
  seenNotifIds: null,
  seenAnnIds: null,
};

// ---------------------------------------------------------------------------
// Display settings (remembered per phone)
// ---------------------------------------------------------------------------
function loadSettings() {
  let base = { reduceMotion: false, highContrast: false, textSize: 'normal' };
  try { base.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : base.reduceMotion,
        highContrast: Boolean(raw.highContrast),
        textSize: ['normal', 'large', 'xlarge'].includes(raw.textSize) ? raw.textSize : 'normal',
      };
    }
  } catch { /* ignore */ }
  return base;
}

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch { /* ignore */ }
}

function applySettings() {
  const root = document.documentElement;
  const s = state.settings;
  root.dataset.motion = s.reduceMotion ? 'reduce' : 'full';
  root.dataset.contrast = s.highContrast ? 'high' : 'normal';
  root.dataset.textsize = s.textSize || 'normal';
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function nameOf(id) {
  return CAST_BY_ID[id] ? CAST_BY_ID[id].name : (id || 'Unknown');
}
function roomNameOf(id) {
  return ROOM_BY_ID[id] ? ROOM_BY_ID[id].name : (id || 'Unknown room');
}

function questionText(questionId, target) {
  const q = QUESTION_BY_ID[questionId];
  if (!q) return 'Question';
  let s = q.label;
  if (target && target.characterId) s = s.replace('{character}', nameOf(target.characterId));
  // Sentences read "in the {room}", so use the short name ("Library", "Entrance Hall").
  if (target && target.roomId) s = s.replace('{room}', ROOM_BY_ID[target.roomId] ? ROOM_BY_ID[target.roomId].shortName : roomNameOf(target.roomId));
  return s.replace('{character}', 'someone').replace('{room}', 'a room');
}

/**
 * Rebuild the minimal engine state that deriveKnowledge needs from the team's
 * private view. Solved cases are public; unsolved cases are represented by
 * anonymous placeholders (only their count matters to the logic).
 */
function knowledgeFor(view) {
  const solved = (view.solvedCases || []).map((s) => ({
    missing: s.missing, room: s.room, culprit: s.culprit, solved: true,
  }));
  const unsolved = Math.max(0, (view.disappearancesTotal || 0) - solved.length);
  const placeholders = Array.from({ length: unsolved }, (_, i) => ({
    missing: `__unsolved_${i}`, room: `__unsolved_${i}`, culprit: `__unsolved_${i}`, solved: false,
  }));
  const pseudoGame = {
    config: view.config,
    castIds: view.castIds || [],
    solution: [...solved, ...placeholders],
  };
  const pseudoTeam = {
    cards: (view.you.cards || []).map((c) => c.id),
    observations: view.you.observations || [],
    notebook: view.you.notebook || [],
  };
  return deriveKnowledge(pseudoGame, pseudoTeam);
}

function connText() {
  switch (state.connStatus) {
    case 'open': return 'Live';
    case 'connecting': return state.everConnected ? 'Reconnecting…' : 'Connecting…';
    case 'waiting': return 'Reconnecting…';
    default: return state.everConnected ? 'Reconnecting…' : 'Offline';
  }
}

function focusHeading(selector) {
  const el = qs(selector);
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  try { el.focus({ preventScroll: false }); } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Token handling and fatal states
// ---------------------------------------------------------------------------
function readJoinToken() {
  try {
    const u = new URL(location.href);
    const fragment = new URLSearchParams(u.hash.slice(1));
    const raw = (fragment.get('join') ?? u.searchParams.get('join') ?? '').trim();
    if ((fragment.has('join') || u.searchParams.has('join')) && raw.length < 16) return null;
    if (raw.length >= 16) {
      // Keep the private token out of the address bar after the first load.
      try {
        u.hash = '';
        u.searchParams.delete('join');
        history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
      } catch { /* ignore */ }
      return { token: raw, source: 'url' };
    }
  } catch { /* ignore */ }
  const saved = loadTeamToken();
  if (saved) return { token: saved.token, source: 'stored' };
  return null;
}

function setFatal(code, title, message) {
  if (state.fatal) return;
  state.fatal = { code, title, message };
  state.view = null;
  try { if (state.conn) state.conn.close(); } catch { /* ignore */ }
  if (code !== 'NO_SERVER' && loadTeamToken()?.token === state.token) clearTeamToken();
  closeAllModals();
  state.results = [];
  for (const panel of qsa('[role="tabpanel"]')) panel.replaceChildren();
  renderFatal();
  showScreen('error');
  paintConn();
  focusHeading('#error-title');
}

function renderFatal() {
  const f = state.fatal;
  if (!f) return;
  qs('#error-title').textContent = f.title;
  qs('#error-text').textContent = f.message;
  qs('#error-icon').innerHTML = icon(f.code === 'NO_SERVER' ? 'warn' : 'lock', 32);
  const help = {
    NO_TOKEN: [
      'Look at the big screen in the lobby.',
      "Find your team's card and scan its private QR code with this phone's camera.",
      'Keep the page open while you play — it is your team controller.',
    ],
    INVALID_TOKEN: [
      'Ask the host to show the lobby QR codes on the big screen again.',
      "Scan your team's code once more with this phone.",
      'If the game has finished or the seats were changed, ask the host to open the lobby and share a fresh code.',
    ],
    SEAT_CHANGED: [
      'The host changed the number of teams or seats, so this old link no longer works.',
      'The lobby on the big screen now shows a fresh QR code for every team.',
      "Scan your team's new QR code to rejoin the investigation.",
    ],
    NO_SERVER: [
      'This controller has to be opened from the link shown on the lobby screen.',
      'If you are hosting the game yourself, start the GleeLume game server and open the game from its address.',
      'Then scan the QR code on the lobby screen again.',
    ],
  }[f.code] || ['Ask the host to show the lobby QR codes again.'];
  qs('#error-help').innerHTML = `<h2>What to do next</h2><ul>${help.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------------------
// Connection, hello and reconnect
// ---------------------------------------------------------------------------
function startConnection() {
  state.conn = new Connection({
    url: wsUrl(),
    onStatus: (status) => {
      state.connStatus = status;
      if (status !== 'open' && state.tab === 'cards') selectTab('turn');
      if (status === 'open') { state.everConnected = true; state.connSlow = false; }
      paintConn();
    },
    onOpen: () => { sendHello(); },
    onMessage: (msg) => { handleMessage(msg); },
  });
  state.conn.connect();
}

async function sendHello() {
  if (!state.conn || state.fatal || state.helloInFlight) return;
  state.helloInFlight = true;
  try {
    const res = await state.conn.request(
      { type: 'team:hello', token: state.token, reqId: nextReqId('hello') },
      { expect: 'team:welcome', timeout: 12000 },
    );
    onWelcome(res);
  } catch (err) {
    if (state.fatal) return;
    if (err instanceof RequestError && err.code === 'INVALID_TOKEN') {
      setFatal('INVALID_TOKEN', "This team link isn't active", err.message || 'This controller link is not valid or has expired.');
    }
    // Other failures are transient (socket closed, timeout): auto-reconnect retries hello.
  } finally {
    state.helloInFlight = false;
    paintConn();
  }
}

function onWelcome(res) {
  if (state.fatal || !res || !res.view) return;
  state.token = res.session;
  saveTeamToken(res.session);
  const first = !state.view;
  state.everConnected = true;
  state.connSlow = false;
  applyView(res.view);
  if (!first) announce('Reconnected. You are back in your team seat.');
  if (state.unconfirmed) resendUnconfirmed();
  paintConn();
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object' || state.fatal) return;
  if (msg.type === 'team:update' && msg.view) { applyView(msg.view); return; }
  if (msg.type === 'error') {
    if (msg.code === 'SEAT_CHANGED') {
      setFatal('SEAT_CHANGED', 'Your seat was changed', msg.message || 'The host changed this seat. This controller link is no longer active.');
    } else if (msg.code === 'INVALID_TOKEN') {
      setFatal('INVALID_TOKEN', "This team link isn't active", msg.message || 'This controller link is not valid or has expired.');
    } else if (msg.code === 'RATE_LIMITED') {
      announce('Please slow down a little.', { assertive: true });
    }
  }
}

// ---------------------------------------------------------------------------
// Applying team views
// ---------------------------------------------------------------------------
function applyView(view) {
  if (!view || typeof view !== 'object' || !view.you || state.fatal) return;
  if (view.paused && !state.view?.paused) {
    closeAllModals();
    announce('Game paused by the host.');
  }
  const prev = state.view;
  if (prev && typeof prev.rev === 'number' && typeof view.rev === 'number' && view.rev < prev.rev) return;

  const first = !prev;
  if (prev && prev.gameId !== view.gameId) {
    state.results = [];
    state.seenNotifIds = new Set();
    state.seenAnnIds = new Set();
    state.renderKeys = { turn: '', cards: '', notes: '' };
    state.topKey = '';
    state.lastHandledReqId = null;
    state.unconfirmed = null;
    state.reviewFromFinished = false;
  }
  state.view = view;

  const polite = [];
  const urgent = [];

  if (first) {
    state.seenNotifIds = new Set((view.you.notifications || []).map((n) => n.id));
    state.seenAnnIds = new Set((view.announcements || []).map((a) => a.id));
    state.tab = 'turn';
    state.reviewFromFinished = false;
  } else {
    const wasCanAct = Boolean(prev.you && prev.you.canAct);
    const canAct = Boolean(view.you.canAct);
    if (view.status === 'playing' && canAct && !wasCanAct) {
      state.tab = 'turn';
      polite.push(`Your turn, ${view.you.name}. Turn ${view.turn.number}.`);
    }
    for (const n of view.you.notifications || []) {
      if (!state.seenNotifIds.has(n.id)) { state.seenNotifIds.add(n.id); polite.push(n.text); }
    }
    for (const a of view.announcements || []) {
      if (state.seenAnnIds.has(a.id)) continue;
      state.seenAnnIds.add(a.id);
      if (a.type === 'game-over') urgent.push(a.text);
      else if (a.type === 'rescue-success' && a.teamId !== view.you.teamId) polite.push(a.text);
      else if (a.type === 'eliminated' && a.teamId !== view.you.teamId && a.meta && a.meta.final) polite.push(a.text);
    }
    if (prev.status === 'lobby' && view.status === 'playing') {
      state.tab = 'turn';
      state.results = [];
      const firstTeam = view.turn ? view.teams[view.turn.activeTeamIndex] : null;
      polite.push(`The investigation has begun.${firstTeam ? ` Turn ${view.turn.number}: ${firstTeam.name} to play.` : ''}`);
    }
    if (prev.status !== 'finished' && view.status === 'finished') {
      state.reviewFromFinished = false;
      state.unconfirmed = null;
      state.results = [];
      const res = view.result || {};
      const solvedAll = res.reason === 'all-solved';
      urgent.push(solvedAll
        ? `Every missing resident has been found. The game is over after ${view.turn ? view.turn.number : ''} turns.`
        : 'Every investigation team has been eliminated. The mystery remains unsolved.');
    }
    if (prev.status === 'finished' && view.status !== 'finished') state.reviewFromFinished = false;
  }

  if (polite.length) announce(polite.join(' '));
  if (urgent.length) announce(urgent.join(' '), { assertive: true });
  renderAll();
}

// ---------------------------------------------------------------------------
// Actions (server-authoritative; reqId gives idempotent duplicate protection)
// ---------------------------------------------------------------------------
function canActNow() {
  const v = state.view;
  return Boolean(v && v.status === 'playing' && v.you && v.you.canAct && !state.fatal);
}

function wireAction(action, reqId) {
  return state.conn.request({ type: 'team:action', action, reqId }, { expect: 'ack', timeout: 10000 });
}

async function doAction(action) {
  if (state.busy) return null;
  if (!canActNow()) { announce('It is not your turn right now.'); return null; }
  if (!state.conn || !state.conn.isOpen()) {
    announce('Still reconnecting — please try again in a moment.', { assertive: true });
    paintConn();
    return null;
  }
  const reqId = nextReqId('act');
  state.busy = true;
  state.unconfirmed = { reqId, action };
  try {
    const res = await wireAction(action, reqId);
    if (state.unconfirmed && state.unconfirmed.reqId === reqId) state.unconfirmed = null;
    handleActionResult(action, res.result, reqId);
    return res.result;
  } catch (err) {
    const transient = err instanceof RequestError && (err.code === 'DISCONNECTED' || err.code === 'TIMEOUT' || err.code === 'CLOSED');
    if (!transient) {
      if (state.unconfirmed && state.unconfirmed.reqId === reqId) state.unconfirmed = null;
      showActionError(err);
    } else {
      announce('Connection interrupted. Your move will be sent again when you reconnect.', { assertive: true });
      paintConn();
    }
    return null;
  } finally {
    state.busy = false;
  }
}

/** Re-send an action whose acknowledgement was lost, using the same reqId. */
async function resendUnconfirmed() {
  const pending = state.unconfirmed;
  if (!pending || state.busy || state.fatal) return;
  state.unconfirmed = null;
  state.busy = true;
  try {
    const res = await wireAction(pending.action, pending.reqId);
    handleActionResult(pending.action, res.result, pending.reqId);
  } catch { /* definitive errors or another drop: nothing more to do */ }
  finally { state.busy = false; }
}

function showActionError(err) {
  const message = err && err.message ? err.message : 'The server could not complete that action. Please try again.';
  const code = err && err.code ? err.code : '';
  openModal({
    title: "That action didn't go through",
    iconHtml: icon('warn', 24),
    className: 'modal',
    body: `<p>${esc(message)}</p><p class="wiz-hint">Nothing was lost. Check the latest turn on the big screen, then try again if the action is still available.</p>`,
    actions: [{ label: 'OK', kind: 'primary', wide: true }],
  });
  announce(`That action didn't go through. ${message}${code ? ` (${code})` : ''}`, { assertive: true });
}

function redistributionLine(result) {
  const r = result.redistribution;
  if (!r) return '';
  if (!r.enabled) return 'Your evidence cards were withdrawn from play.';
  if (result.gameOver) return 'No teams remain, so your evidence cards have left play.';
  return 'Your evidence cards were shared with the remaining teams.';
}

function handleActionResult(action, result, reqId) {
  if (!result || typeof result !== 'object' || state.fatal) return;
  if (reqId && state.lastHandledReqId === reqId) return;
  if (reqId) state.lastHandledReqId = reqId;
  if (state.unconfirmed && state.unconfirmed.reqId === reqId) state.unconfirmed = null;
  const id = reqId || nextReqId('res');
  const kind = action.kind;

  if (kind === 'roll') {
    const dice = result.dice || [];
    state.results.unshift({ id, kind: 'roll', dice, total: result.total, at: Date.now() });
    announce(`You rolled ${dice.join(' plus ')}. Total ${result.total}. Choose a room to search.`);
  } else if (kind === 'move') {
    const obs = result.observation || {};
    state.results.unshift({ id, kind: 'move', roomId: obs.roomId, found: Boolean(obs.found), at: Date.now() });
    announce(obs.found
      ? `You searched ${roomNameOf(obs.roomId)}. Signs of someone hidden: this room is the hiding place for an unsolved case.`
      : `You searched ${roomNameOf(obs.roomId)}. All calm — nobody is hidden here.`);
  } else if (kind === 'question') {
    state.results.unshift({
      id, kind: 'question', witnessId: result.witnessId, questionId: result.questionId,
      target: result.target, text: result.text, infoKind: result.kind, at: Date.now(),
    });
    const w = WITNESS_BY_ID[result.witnessId];
    announce(`${w ? w.name : 'The witness'} says: ${result.text}`);
  } else if (kind === 'rescue') {
    if (result.success) {
      state.results.unshift({
        id, kind: 'rescue-ok', triple: result.triple, remaining: result.remaining,
        gameOver: Boolean(result.gameOver), at: Date.now(),
      });
      const t = result.triple || {};
      announce(`Rescue successful! ${nameOf(t.missing)} was found in ${roomNameOf(t.room)}, and ${nameOf(t.culprit)} was responsible. ${result.gameOver ? 'Every case is solved.' : `${result.remaining} ${result.remaining === 1 ? 'case' : 'cases'} remaining.`}`, { assertive: true });
    } else {
      state.results.unshift({
        id, kind: 'rescue-fail', livesRemaining: result.livesRemaining, eliminated: Boolean(result.eliminated),
        redistribution: result.redistribution || null, gameOver: Boolean(result.gameOver), at: Date.now(),
      });
      let msg = result.eliminated
        ? 'Incorrect accusation. You lost your last life and your team has been eliminated.'
        : `Incorrect accusation. You lost a life. ${result.livesRemaining} ${result.livesRemaining === 1 ? 'life' : 'lives'} remaining.`;
      if (result.eliminated) msg += ` ${redistributionLine(result)}`;
      announce(msg, { assertive: true });
    }
  }

  state.results = state.results.slice(0, 4);
  if (state.view && state.view.you && state.view.you.eliminated && state.view.status === 'playing') {
    // After elimination the Turn tab explains what happened; the result card is still useful on review.
  }
  state.tab = 'turn';
  renderAll();
  if (state.screen === 'game') focusTurnHeading();
}

// ---------------------------------------------------------------------------
// Screens, top bar and connection paint
// ---------------------------------------------------------------------------
function screenMain(name) {
  return qs(`[data-cscreen="${name}"] .screen-main`);
}

function showScreen(name) {
  const changed = state.screen !== name;
  state.screen = name;
  for (const sec of qsa('[data-cscreen]')) {
    const on = sec.dataset.cscreen === name;
    sec.hidden = !on;
    const main = sec.querySelector('main');
    if (main) {
      if (on) main.id = 'main-content';
      else if (main.id === 'main-content') main.removeAttribute('id');
    }
  }
  const top = qs('#app-top');
  const signedIn = Boolean(state.view && !state.fatal && (name === 'lobby' || name === 'game' || name === 'finished'));
  top.hidden = !signedIn;
  if (changed) { try { window.scrollTo(0, 0); } catch { /* ignore */ } }
  return changed;
}

function renderAll() {
  if (state.fatal) { showScreen('error'); paintConn(); return; }
  const v = state.view;
  if (!v) { showScreen('loading'); paintConn(); return; }
  let target = 'game';
  if (v.status === 'lobby') target = 'lobby';
  else if (v.status === 'finished' && !state.reviewFromFinished) target = 'finished';
  const changed = showScreen(target);
  if (target === 'lobby') {
    renderLobby();
    paintConn();
    if (changed) focusHeading('#lobby-title');
  } else if (target === 'finished') {
    renderFinished();
    paintConn();
    if (changed) focusHeading('#finished-title');
  } else {
    renderGame();
    paintConn();
    if (changed) focusHeading('#game-h1');
  }
}

function paintConn() {
  const open = state.connStatus === 'open';
  const text = connText();
  for (const el of qsa('[data-conn-text]')) el.textContent = text;
  for (const dot of qsa('[data-conn-dot]')) dot.dataset.state = open ? 'ok' : 'down';
  const lt = qs('#loading-text');
  if (lt && state.screen === 'loading') {
    lt.textContent = open
      ? 'Checking your team link…'
      : state.connStatus === 'connecting' ? 'Connecting to the game server…' : 'Waiting for the game server…';
  }
  const banner = qs('#net-banner');
  if (!banner) return;
  let msg = '';
  if (!state.fatal && state.screen !== 'error') {
    if (state.view) {
      if (open && state.view.paused) msg = 'Game paused by the host.';
      if (!open) msg = 'Connection lost — reconnecting… Your team seat is saved and this page will catch up automatically.';
    } else if (state.screen === 'loading' && state.connSlow) {
      msg = 'Still trying to reach the game server…';
    }
  }
  banner.hidden = !msg;
  if (msg) banner.textContent = msg;
}

function renderTop(v, mode) {
  const top = qs('#app-top');
  const you = v.you;
  const inv = INVESTIGATOR_BY_ID[you.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  const key = `${you.name}|${you.investigatorId}|${mode}`;
  if (state.topKey === key && top.dataset.mode === mode) { paintConn(); return; }
  state.topKey = key;
  top.dataset.mode = mode;
  top.innerHTML = `
    <span class="c-top-token">${investigatorTokenSVG(inv, { size: 40 })}</span>
    <div class="c-top-id">
      <p class="c-top-name">${esc(you.name)}</p>
      <p class="c-top-sub"><span class="c-conn-dot" data-conn-dot aria-hidden="true"></span><span data-conn-text>${esc(connText())}</span><span aria-hidden="true">·</span><span>${esc(mode)}</span></p>
    </div>
    <button type="button" class="icon-btn" data-action="open-rules" aria-label="How to play">${icon('book', 22)}</button>
    <button type="button" class="icon-btn" data-action="open-settings" aria-label="Display settings">${icon('gear', 22)}</button>`;
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function renderLobby() {
  const v = state.view;
  const you = v.you;
  renderTop(v, 'Lobby');
  const inv = INVESTIGATOR_BY_ID[you.investigatorId] || INVESTIGATOR_BY_ID.hartley;
  const cases = v.disappearancesTotal;
  const el = screenMain('lobby');
  el.innerHTML = `
    <section class="card lobby-hero" aria-labelledby="lobby-title">
      <span class="lobby-token">${investigatorTokenSVG(inv, { size: 86 })}</span>
      <p class="eyebrow">You're in</p>
      <h1 id="lobby-title" tabindex="-1">${esc(you.name)}</h1>
      <p class="lobby-sub">${esc(investigatorFullName(inv))} · Seat ${you.index + 1} of ${v.config.teamCount}</p>
      <p>Waiting for the host to start the investigation. Keep this page open — your evidence cards will appear here as soon as the game begins.</p>
      <div class="pill-row" aria-label="Game settings">
        <span class="pill">Game ${esc(v.gameId || '')}</span>
        <span class="pill">${v.config.teamCount} teams</span>
        <span class="pill">${cases} ${cases === 1 ? 'mystery' : 'mysteries'}</span>
        <span class="pill">${v.config.diceCount === 1 ? '1 die' : '2 dice'}</span>
        <span class="pill">${v.config.redistribution ? 'Cards shared on elimination' : 'Cards withdrawn on elimination'}</span>
      </div>
    </section>
    <section class="card" aria-labelledby="lobby-tips-h">
      <h2 id="lobby-tips-h">While you wait</h2>
      <ul class="tips">${QUICK_TIPS.map((t) => `<li>${icon('check', 18)}<span>${esc(t)}</span></li>`).join('')}</ul>
    </section>
    <section class="card" aria-labelledby="lobby-private-h">
      <h2 id="lobby-private-h">Your phone is private</h2>
      <p class="card-sub mb0">Only this phone shows your evidence cards, your notes and what you find when searching a room. The big screen shows public information only. Reload this page in the same browser to reconnect. If needed, ask the host for a new QR code.</p>
    </section>`;
}

// ---------------------------------------------------------------------------
// Game screen: tabs + panels
// ---------------------------------------------------------------------------
function turnPanelKey(v) {
  const you = v.you;
  const t = v.turn;
  return JSON.stringify([
    v.gameId, v.status, v.paused, v.disappearancesRemaining, v.aiThinking,
    you.name, you.canAct, you.eliminated, you.cardsWithdrawn, you.lives, you.rescueCount,
    t ? [t.number, t.phase, t.activeTeamIndex, t.total, t.dice, t.questionUsed, t.rescueUsed, (t.reachable || []).map((r) => `${r.roomId}:${r.cost}`)] : null,
    t ? (v.teams[t.activeTeamIndex] || {}).name : null,
    (you.notifications || []).map((n) => n.id).join(','),
    state.results.map((r) => r.id).join(','),
    v.result ? v.result.reason : null,
    v.teams.filter((x) => !x.eliminated).length,
  ]);
}

function cardsPanelKey(v) {
  const you = v.you;
  return JSON.stringify([
    v.gameId, you.eliminated, you.cardsWithdrawn, (you.cards || []).map((c) => c.id),
    v.config.redistribution, v.teams.filter((x) => !x.eliminated).length,
  ]);
}

function notesPanelKey(v) {
  const you = v.you;
  return JSON.stringify([
    v.gameId, (you.cards || []).map((c) => c.id), (you.notebook || []).length,
    (you.observations || []).length, (you.accusations || []).length, (v.solvedCases || []).length,
    you.canAct, you.eliminated, v.turn ? [v.turn.rescueUsed, v.turn.number] : null,
  ]);
}

function renderGame() {
  const v = state.view;
  const you = v.you;
  renderTop(v, v.status === 'finished' ? 'Finished' : 'Playing');
  const h1 = qs('#game-h1');
  if (h1) h1.textContent = `Playing as ${you.name}`;

  const tabs = qsa('.tabbar [role="tab"]');
  for (const t of tabs) {
    const on = t.dataset.tab === state.tab;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
  }
  qs('#panel-turn').hidden = state.tab !== 'turn';
  qs('#panel-cards').hidden = state.tab !== 'cards';
  qs('#panel-notes').hidden = state.tab !== 'notes';

  const cardCount = (you.cards || []).length;
  // The visible count is part of the tab's accessible name ("Cards 5"), so the
  // name always matches the visible label (WCAG 2.5.3 / axe label-content-name-mismatch).
  const countEl = qs('#tab-cards-count');
  if (countEl) countEl.textContent = String(cardCount);

  const tk = turnPanelKey(v);
  if (state.renderKeys.turn !== tk) {
    state.renderKeys.turn = tk;
    qs('#panel-turn').innerHTML = turnPanelHtml(v);
  }
  const ck = state.tab === "cards" ? cardsPanelKey(v) : null;
  if (state.renderKeys.cards !== ck) {
    state.renderKeys.cards = ck;
    qs('#panel-cards').innerHTML = ck ? cardsPanelHtml(v) : '';
  }
  const nk = notesPanelKey(v);
  if (state.renderKeys.notes !== nk) {
    state.renderKeys.notes = nk;
    qs('#panel-notes').innerHTML = notesPanelHtml(v);
  }
}

function focusTurnHeading() {
  if (state.screen !== 'game') return;
  const el = qs('#panel-turn [data-turn-heading]');
  if (el) { try { el.focus({ preventScroll: false }); } catch { /* ignore */ } }
}

function selectTab(name, { focusTab = false } = {}) {
  if (!['turn', 'cards', 'notes'].includes(name)) return;
  if (name === 'cards' && state.connStatus !== 'open') {
    announce('Reconnect to view your cards.');
    return;
  }
  state.tab = name;
  if (state.view && state.screen === 'game') renderGame();
  for (const t of qsa('.tabbar [role="tab"]')) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    if (on && focusTab) { try { t.focus(); } catch { /* ignore */ } }
  }
  qs('#panel-turn').hidden = name !== 'turn';
  qs('#panel-cards').hidden = name !== 'cards';
  qs('#panel-notes').hidden = name !== 'notes';
}

// ---------------------------------------------------------------------------
// Turn panel
// ---------------------------------------------------------------------------
function turnPanelHtml(v) {
  if (v.paused) return '<h2 data-turn-heading tabindex="-1">Game paused</h2><p>Wait for the host to resume play.</p>';
  const you = v.you;
  const turn = v.turn;
  const out = [];
  if (v.status === 'finished') out.push(finishedFoldCard(v));

  if (v.status === 'playing' && you.eliminated) {
    out.push(eliminatedCard(v));
  } else if (v.status === 'playing' && turn) {
    out.push(you.canAct ? yourTurnCard(v) : waitingCard(v));
  } else if (v.status === 'lobby') {
    out.push('<section class="turn-card"><h2 class="turn-title" data-turn-heading tabindex="-1">Waiting for the host</h2><p class="turn-desc">The game has not started yet.</p></section>');
  }

  if (state.results.length) {
    out.push(`<div role="group" aria-label="Your latest results">${state.results.map((r) => resultCardHtml(r, v)).join('')}</div>`);
  }
  if ((you.notifications || []).length) out.push(notificationsHtml(you.notifications));
  return out.join('');
}

function yourTurnCard(v) {
  const t = v.turn;
  const awaitingRoll = t.phase === 'awaiting-roll';
  const canAsk = !t.questionUsed;
  const canAccuse = !t.rescueUsed;
  const askBtn = canAsk
    ? `<button type="button" class="btn btn-outline btn-lg btn-block" data-action="ask">${icon('search', 22)}<span>Ask a witness</span></button>` : '';
  const accuseBtn = canAccuse
    ? `<button type="button" class="btn btn-outline btn-lg btn-block" data-action="accuse">${icon('mask', 22)}<span>Make a rescue accusation</span></button>` : '';
  const secondary = (canAsk || canAccuse)
    ? `<div class="secondary-actions"><p class="action-hint">Before you move, you can still:</p>${askBtn}${accuseBtn}</div>` : '';

  let body;
  if (awaitingRoll) {
    body = `
      <p class="turn-desc">Roll the dice and move to a room to search. You can also ask one witness and make one rescue accusation this turn — before or after rolling.</p>
      <div class="action-stack">
        <button type="button" class="btn btn-primary btn-xl btn-block" data-action="roll">${icon('die', 24)}<span>Roll ${v.config.diceCount === 1 ? 'the die' : 'the dice'}</span></button>
        ${askBtn}${accuseBtn}
      </div>`;
  } else {
    const order = new Map(ROOMS.map((r, i) => [r.id, i]));
    const reachable = (t.reachable || []).slice().sort((a, b) => a.cost - b.cost || (order.get(a.roomId) ?? 99) - (order.get(b.roomId) ?? 99));
    const diceHtml = (t.dice || []).map((d) => diceSVG(d, { size: 52, label: `Die showing ${d}` })).join('');
    body = `
      <div class="dice-row" role="group" aria-label="Your dice roll">${diceHtml}<span class="dice-total" aria-hidden="true">= ${t.total}</span><span class="sr-only">Total ${t.total}.</span></div>
      <h3 class="action-title">Choose a room to search</h3>
      <p class="action-hint">Move to any room within ${t.total} ${t.total === 1 ? 'step' : 'steps'}. Only you will see what you find there.</p>
      <div class="room-btns">${reachable.map((r) => {
        const room = ROOM_BY_ID[r.roomId];
        if (!room) return '';
        return `<button type="button" class="room-btn" data-action="move" data-room="${esc(r.roomId)}"><span class="room-btn-text"><strong>${esc(room.name)}</strong><small>${esc(WING_BY_ID[room.wing].name)}</small></span><span class="room-btn-cost">${icon('die', 16)}<span>${r.cost} ${r.cost === 1 ? 'step' : 'steps'}</span></span></button>`;
      }).join('')}</div>
      ${secondary}`;
  }
  return `<section class="turn-card is-yours" aria-labelledby="turn-heading">
      <p class="turn-kicker">${icon('spark', 16)}<span>Your turn · Turn ${t.number}</span></p>
      <h2 id="turn-heading" class="turn-title" data-turn-heading tabindex="-1">Your move, ${esc(v.you.name)}</h2>
      ${body}
    </section>`;
}

function waitingCard(v) {
  const t = v.turn;
  const active = v.teams[t.activeTeamIndex] || { name: 'Another team', isAI: false };
  let desc;
  if (active.isAI) {
    const thought = t.phase === 'awaiting-move'
      ? `The AI investigator rolled ${t.total} and is choosing a room to search.`
      : 'The AI investigator is deciding whether to question a witness or make an accusation, then rolling the dice.';
    desc = `<span class="thinking">${icon('spark', 18)}<span class="dots">Thinking…</span></span> ${esc(thought)}`;
  } else {
    desc = esc(t.phase === 'awaiting-move'
      ? `${active.name} rolled ${t.total} and is choosing a room to search.`
      : `${active.name} is deciding what to do on their phone.`);
  }
  return `<section class="turn-card wait-card" aria-labelledby="turn-heading">
      <p class="turn-kicker">${icon('clock', 16)}<span>Turn ${t.number}</span></p>
      <h2 id="turn-heading" class="turn-title" data-turn-heading tabindex="-1">Waiting for ${esc(active.name)}</h2>
      <p class="turn-desc">${desc} Watch the big screen for updates.</p>
    </section>`;
}

function eliminatedCard(v) {
  const you = v.you;
  const activeLeft = v.teams.some((t) => !t.eliminated);
  let cardsLine;
  if (!v.config.redistribution) cardsLine = 'Your evidence cards were withdrawn from play.';
  else if (!activeLeft) cardsLine = 'No active teams remain, so your evidence cards have left play.';
  else cardsLine = 'Your evidence cards were shared with the remaining teams.';
  return `<section class="notice notice-elim" aria-labelledby="turn-heading">
      <span class="notice-ic" aria-hidden="true">${icon('heart', 24)}</span>
      <div class="notice-body">
        <h2 id="turn-heading" data-turn-heading tabindex="-1">You've been eliminated</h2>
        <p>Your team has lost both lives and can no longer ask questions, search rooms or make accusations. ${esc(cardsLine)}</p>
        <p>The investigation continues without you — follow the rest on the big screen, or read your notes below.</p>
      </div>
    </section>`;
}

function finishedFoldCard(v) {
  const res = v.result || {};
  const solvedAll = res.reason === 'all-solved';
  return `<section class="notice ${solvedAll ? 'notice-ok' : ''}" aria-labelledby="turn-heading">
      <span class="notice-ic" aria-hidden="true">${icon(solvedAll ? 'trophy' : 'flag', 24)}</span>
      <div class="notice-body">
        <h2 id="turn-heading" data-turn-heading tabindex="-1">${solvedAll ? 'The case is closed' : 'The mystery remains unsolved'}</h2>
        <p>${solvedAll ? 'Every missing resident was found. The final results show the winners and standings.' : 'Every team was eliminated before the mystery could be solved. The final results show the standings.'}</p>
        <button type="button" class="btn btn-primary btn-lg" data-action="show-results">${icon('trophy', 20)}<span>Back to final results</span></button>
      </div>
    </section>`;
}

function notificationsHtml(notifications) {
  const list = notifications.slice(-4).reverse();
  return `<section class="card" aria-labelledby="priv-notes-h">
      <h2 id="priv-notes-h">Private notes</h2>
      <ul class="notes-list">${list.map((n) => `<li>${icon('info', 18)}<div><span>${esc(n.text)}</span><time>${esc(timeAgo(n.at))}</time></div></li>`).join('')}</ul>
    </section>`;
}

function resultCardHtml(r, v) {
  if (r.kind === 'roll') {
    const stillChoosing = v.you.canAct && v.turn && v.turn.phase === 'awaiting-move' && v.turn.number !== undefined;
    return `<div class="res">
        <div class="res-head">${icon('die', 20)}<h3>You rolled ${esc((r.dice || []).join(' + '))} = ${esc(r.total)}</h3></div>
        <p>${stillChoosing ? 'The rooms you can reach are listed above. Choose one to search.' : 'The dice have been rolled.'}</p>
      </div>`;
  }
  if (r.kind === 'question') {
    const w = WITNESS_BY_ID[r.witnessId];
    const qLabel = questionText(r.questionId, r.target);
    return `<div class="res${r.infoKind === 'none' ? '' : ' res-ok'}">
        <div class="res-head">${icon('search', 20)}<h3>${esc(w ? w.name : 'The witness')} answers</h3>${r.infoKind === 'none' ? '<span class="pill">Nothing new</span>' : ''}</div>
        <p class="res-quote">“${esc(r.text)}”</p>
        <p class="res-sub">You asked: ${esc(qLabel)}</p>
      </div>`;
  }
  if (r.kind === 'move') {
    const room = ROOM_BY_ID[r.roomId];
    const name = room ? room.name : 'the room';
    if (r.found) {
      return `<div class="res res-ok">
          <div class="res-head">${icon('search', 20)}<h3>Signs of someone hidden!</h3></div>
          <p>Your search of <strong>${esc(name)}</strong> found signs that one of the unsolved cases is hidden here. It does not tell you who is hidden or who is responsible.</p>
          <p class="res-sub">Your turn is over — this clue is private to your team.</p>
        </div>`;
    }
    return `<div class="res">
        <div class="res-head">${icon('check', 20)}<h3>All calm in ${esc(name)}</h3></div>
        <p>Nobody is hidden in this room — your notes now rule it out.</p>
        <p class="res-sub">Your turn is over and play passes on. This clue is private to your team.</p>
      </div>`;
  }
  if (r.kind === 'rescue-ok') {
    const t = r.triple || {};
    return `<div class="res res-ok">
        <div class="res-head">${icon('trophy', 20)}<h3>Rescue successful!</h3></div>
        <p><strong>${esc(nameOf(t.missing))}</strong> was found hidden in <strong>${esc(roomNameOf(t.room))}</strong>, and <strong>${esc(nameOf(t.culprit))}</strong> was responsible.</p>
        <p class="res-sub">${r.gameOver ? 'That was the last open case.' : `${r.remaining} ${r.remaining === 1 ? 'case' : 'cases'} still open — your turn continues.`}</p>
      </div>`;
  }
  if (r.kind === 'rescue-fail') {
    return `<div class="res res-bad">
        <div class="res-head">${icon('close', 20)}<h3>Accusation incorrect</h3></div>
        <p>${r.eliminated ? 'You lost your last life and your team has been eliminated.' : `You lost a life. ${r.livesRemaining} ${r.livesRemaining === 1 ? 'life' : 'lives'} left.`}</p>
        <p class="res-sub">${r.eliminated ? esc(redistributionLine(r)) : 'The solution was not revealed. You can still finish your turn.'}</p>
      </div>`;
  }
  return '';
}

// ---------------------------------------------------------------------------
// Cards panel
// ---------------------------------------------------------------------------
function goneCardsText(v) {
  const you = v.you;
  if (!you.eliminated) return 'You have no evidence cards yet.';
  const activeLeft = v.teams.some((t) => !t.eliminated);
  if (!v.config.redistribution || you.cardsWithdrawn) return 'Your evidence cards were withdrawn from play.';
  if (!activeLeft) return 'No active teams remain, so your evidence cards have left play.';
  return 'Your evidence cards were shared with the remaining teams.';
}

function cardRowHtml(c, type) {
  let small = c.subtitle || '';
  if (c.type === 'room') {
    const room = ROOM_BY_ID[c.targetId];
    small = room ? `${WING_BY_ID[room.wing].name} · ruled out for the solution` : '';
  }
  return `<li class="card-row">
      <span class="card-ic" aria-hidden="true">${icon(type.icon, 20)}</span>
      <span class="card-text"><strong>${esc(c.title)}</strong>${small ? `<small>${esc(small)}</small>` : ''}</span>
      <span class="card-tag">${esc(type.label)}</span>
    </li>`;
}

function cardsPanelHtml(v) {
  const you = v.you;
  const cards = you.cards || [];
  const intro = cards.length
    ? 'Each card in your hand proves that this person or room is not part of any unsolved case. Keep them private to your team.'
    : goneCardsText(v);
  const groups = CARD_TYPE_LIST.map((type) => {
    const list = cards.filter((c) => c.type === type.id);
    return `<section class="cards-group" aria-labelledby="cg-${type.id}">
        <h3 id="cg-${type.id}">${icon(type.icon, 16)}<span>${esc(type.plural)}</span><span class="n">· ${list.length}</span></h3>
        ${list.length
          ? `<ul class="card-list">${list.map((c) => cardRowHtml(c, type)).join('')}</ul>`
          : '<p class="nb-empty">No cards in this category.</p>'}
      </section>`;
  }).join('');
  return `<h2 class="panel-h">Your evidence cards</h2>
    <div class="cards-note">${icon('lock', 18)}<span>${esc(intro)}</span></div>
    ${groups}`;
}

// ---------------------------------------------------------------------------
// Notebook panel (deductions come only from this team's own information)
// ---------------------------------------------------------------------------
function candBlock(title, ids, kind, ruledIds) {
  const label = (id) => (kind === 'room' ? (ROOM_BY_ID[id] ? ROOM_BY_ID[id].shortName : id) : nameOf(id));
  return `<div class="cand-block">
      <h3>${esc(title)}</h3>
      ${ids.length
        ? `<ul class="cand-chips">${ids.map((id) => `<li class="cand-chip">${esc(label(id))}</li>`).join('')}</ul>`
        : '<p class="nb-empty">None.</p>'}
      ${ruledIds.length ? `<p class="ruled"><strong>Ruled out:</strong> ${esc(ruledIds.map(label).join(', '))}</p>` : ''}
    </div>`;
}

function notesPanelHtml(v) {
  const you = v.you;
  const k = knowledgeFor(v);
  const hints = describeHints(k);
  const cast = v.castIds || [];
  const canAccuseNow = Boolean(you.canAct && v.turn && !v.turn.rescueUsed && !you.eliminated);
  const triples = k.certainTriples || [];
  const triplesHtml = triples.map((t, i) => `<article class="triple-card">
      <span class="triple-tag">${icon('check', 14)}<span>Proven answer${triples.length > 1 ? ` ${i + 1}` : ''}</span></span>
      <p><strong>${esc(nameOf(t.missing))}</strong> is hidden in <strong>${esc(roomNameOf(t.room))}</strong>, and <strong>${esc(nameOf(t.culprit))}</strong> is responsible.</p>
      ${canAccuseNow
        ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-action="accuse-triple" data-missing="${esc(t.missing)}" data-room="${esc(t.room)}" data-culprit="${esc(t.culprit)}">${icon('mask', 20)}<span>Accuse this now</span></button>`
        : `<p class="hint-small">${you.eliminated ? 'Your team can no longer make accusations.' : 'You can make this accusation during your turn.'}</p>`}
    </article>`).join('');

  const ruledMissing = cast.filter((c) => !k.missingCandidates.includes(c));
  const ruledCulprit = cast.filter((c) => !k.culpritCandidates.includes(c));
  const ruledRooms = ROOMS.map((r) => r.id).filter((id) => !k.roomCandidates.includes(id));
  const u = k.u;

  const searches = (you.observations || []).slice().reverse().map((o) => {
    const room = ROOM_BY_ID[o.roomId];
    const label = room ? room.name : o.roomId;
    return `<li class="log-item${o.found ? ' found' : ''}">
        <p class="log-meta"><span class="pill">Turn ${esc(o.turn)}</span><span>${esc(label)}</span></p>
        <p class="log-line">${icon(o.found ? 'check' : 'info', 17)}<span>${o.found ? 'Signs of someone hidden — this room holds an unsolved case.' : 'All calm — nobody is hidden here.'}</span></p>
      </li>`;
  }).join('');

  const answers = (you.notebook || []).slice().reverse().map((n) => {
    const w = WITNESS_BY_ID[n.witnessId];
    return `<li class="log-item">
        <p class="log-meta"><span class="pill">Turn ${esc(n.turn)}</span>${w ? `<span>${esc(w.name)}</span>` : ''}${n.kind === 'none' ? '<span class="pill">Nothing new</span>' : ''}</p>
        <h4>${esc(questionText(n.questionId, n.target))}</h4>
        <p class="log-answer">“${esc(n.text)}”</p>
      </li>`;
  }).join('');

  const accusations = (you.accusations || []).slice().reverse().map((a) => `<li class="log-item ${a.correct ? 'correct' : 'wrong'}">
      <p class="log-meta"><span class="pill">Turn ${esc(a.turn)}</span></p>
      <p class="log-line">${icon(a.correct ? 'check' : 'close', 17)}<span><strong>${a.correct ? 'Correct' : 'Incorrect'}:</strong> ${esc(nameOf(a.missing))} hidden in ${esc(roomNameOf(a.room))}, ${esc(nameOf(a.culprit))} responsible.</span></p>
    </li>`).join('');

  return `<h2 class="panel-h">Your notebook</h2>
    <section class="card nb-section" aria-labelledby="nb-deductions">
      <h2 id="nb-deductions">${icon('spark', 20)}<span>What you can prove</span></h2>
      ${triplesHtml || '<p class="nb-empty">No complete answer is proven yet. As you gather cards, search rooms and question witnesses, keep checking here — anything your notes prove will appear with an <strong>Accuse this now</strong> button.</p>'}
      ${hints.length ? `<h3 class="nb-sub">Clues you have gathered</h3><ul class="hint-list">${hints.map((h) => `<li>${icon('eye', 18)}<span>${esc(h.text)}</span></li>`).join('')}</ul>` : ''}
    </section>
    <section class="card nb-section" aria-labelledby="nb-possible">
      <h2 id="nb-possible">${icon('search', 20)}<span>Still possible</span></h2>
      <p class="card-sub">${k.solvedCount} of ${k.total} ${k.total === 1 ? 'case' : 'cases'} solved · ${u} still open.${u > 1 ? ' Each open case needs a different missing person, a different culprit and a different room.' : ''}</p>
      ${candBlock('Who is missing?', k.missingCandidates, 'missing', ruledMissing)}
      ${candBlock('Who is responsible?', k.culpritCandidates, 'culprit', ruledCulprit)}
      ${candBlock('Where are they hidden?', k.roomCandidates, 'room', ruledRooms)}
    </section>
    <section class="card nb-section" aria-labelledby="nb-searches">
      <h2 id="nb-searches">${icon('door', 20)}<span>Room searches</span></h2>
      ${searches ? `<ul class="log-list">${searches}</ul>` : '<p class="nb-empty">You have not searched any rooms yet. Rooms you search are recorded here privately.</p>'}
    </section>
    <section class="card nb-section" aria-labelledby="nb-answers">
      <h2 id="nb-answers">${icon('search', 20)}<span>Question answers</span></h2>
      ${answers ? `<ul class="log-list">${answers}</ul>` : '<p class="nb-empty">You have not questioned any witnesses yet. Every answer you receive is saved here.</p>'}
    </section>
    <section class="card nb-section" aria-labelledby="nb-accusations">
      <h2 id="nb-accusations">${icon('mask', 20)}<span>Your accusations</span></h2>
      ${accusations ? `<ul class="log-list">${accusations}</ul>` : '<p class="nb-empty">You have not made any accusations yet.</p>'}
    </section>`;
}

// ---------------------------------------------------------------------------
// Finished screen
// ---------------------------------------------------------------------------
function renderFinished() {
  const v = state.view;
  const you = v.you;
  const res = v.result || {};
  renderTop(v, 'Finished');
  const solvedAll = res.reason === 'all-solved';
  const winningIds = res.winningTeamIds || [];
  const counts = res.rescueCounts || [];
  const winners = counts.filter((c) => winningIds.includes(c.teamId));
  const inv = INVESTIGATOR_BY_ID[you.investigatorId] || INVESTIGATOR_BY_ID.hartley;

  const winnersHtml = winners.length
    ? `<div class="winner-box">
        <h2>${winners.length === 1 ? 'Winning team' : 'Winning teams — shared victory'}</h2>
        ${winners.map((w) => {
          const t = v.teams.find((x) => x.id === w.teamId);
          const tinv = t ? INVESTIGATOR_BY_ID[t.investigatorId] : null;
          return `<div class="winner-row">${tinv ? investigatorTokenSVG(tinv, { size: 32 }) : ''}<span>${esc(w.teamName)}</span><span class="winner-rescues">${w.rescues} ${w.rescues === 1 ? 'rescue' : 'rescues'}</span></div>`;
        }).join('')}
      </div>`
    : '<div class="winner-box"><h2>No winning team</h2><p>No rescues were completed before the game ended. Every team starts fresh next time — why not play again?</p></div>';

  const yourLine = you.eliminated
    ? `Your team was eliminated with ${you.rescueCount} ${you.rescueCount === 1 ? 'rescue' : 'rescues'}.`
    : `Your team finished with ${you.rescueCount} ${you.rescueCount === 1 ? 'rescue' : 'rescues'}.`;
  const rankFor = (c) => 1 + counts.filter((o) => o.rescues > c.rescues).length;
  const rows = counts.map((c) => {
    const isYou = c.teamId === you.teamId;
    const isWinner = winningIds.includes(c.teamId);
    const rank = rankFor(c);
    return `<li class="stand-row${isWinner ? ' is-winner' : ''}${isYou ? ' is-you' : ''}">
        <span class="stand-rank" aria-hidden="true">${rank}</span><span class="sr-only">Rank ${rank}.</span>
        <span class="stand-name">${esc(c.teamName)}</span>
        <span class="stand-tags">${isWinner ? '<span class="stand-tag">Winner</span>' : ''}${isYou ? '<span class="stand-tag you">You</span>' : ''}</span>
        <span class="stand-res">${c.rescues} ${c.rescues === 1 ? 'rescue' : 'rescues'}</span>
      </li>`;
  }).join('');

  const total = res.total || v.disappearancesTotal;
  screenMain('finished').innerHTML = `
    <section class="result-card" aria-labelledby="finished-title">
      <span class="result-emblem" aria-hidden="true">${icon(solvedAll ? 'trophy' : 'flag', 34)}</span>
      <h1 id="finished-title" tabindex="-1">${solvedAll ? 'Case closed!' : 'The mystery remains unsolved'}</h1>
      <p class="result-lede">${solvedAll
        ? (total === 1 ? 'The case was solved.' : `All ${total} cases were solved.`) + (winningIds.length > 1 ? ' The top teams share the win.' : '')
        : 'Every investigation team was eliminated before all the cases could be solved.'}</p>
      ${winnersHtml}
      <div class="result-your">
        <span class="c-top-token">${investigatorTokenSVG(inv, { size: 44 })}</span>
        <div><strong>${esc(you.name)}</strong><span>${esc(yourLine)}</span></div>
      </div>
      <p class="stand-title">Final standings</p>
      <ol class="stand-list">${rows}</ol>
      <div class="result-actions">
        <button type="button" class="btn btn-outline btn-lg btn-block" data-action="review-game">${icon('book', 20)}<span>Review your cards &amp; notebook</span></button>
        <a class="btn btn-ghost btn-lg btn-block" href="../index.html">${icon('home', 20)}<span>Back to GleeLume</span></a>
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Shared wizard helpers (question + rescue dialogs)
// ---------------------------------------------------------------------------
function closeWizard() {
  const m = state.wizardModal;
  state.wizard = null;
  state.wizardModal = null;
  if (m) { try { m.close(); } catch { /* ignore */ } }
}

function renderWizard() {
  const w = state.wizard;
  const m = state.wizardModal;
  const v = state.view;
  if (!w || !m || !v) return;
  m.setBody(w.kind === 'question' ? questionWizardHtml(w, v) : rescueWizardHtml(w, v));
  requestAnimationFrame(() => {
    if (state.wizard !== w || state.wizardModal !== m) return;
    const title = m.el.querySelector('.wiz-title');
    if (title) { try { title.focus({ preventScroll: true }); } catch { /* ignore */ } }
  });
}

function showWizError(modalEl, text) {
  const p = modalEl.querySelector('.wiz-error');
  if (!p) { announce(text, { assertive: true }); return; }
  p.textContent = text;
  p.hidden = false;
}

/** Build <optgroup> options: still-possible candidates first, ruled-out ones last. */
function groupedOptions(all, prefIds, selectedId, prefLabel) {
  const set = new Set(prefIds || []);
  const first = all.filter((o) => set.has(o.id));
  const rest = all.filter((o) => !set.has(o.id));
  const selected = all.some((o) => o.id === selectedId) ? selectedId : (first[0]?.id || rest[0]?.id || '');
  const opt = (o) => `<option value="${esc(o.id)}"${o.id === selected ? ' selected' : ''}>${esc(o.label)}</option>`;
  let html = '';
  if (first.length) html += `<optgroup label="${esc(prefLabel)}">${first.map(opt).join('')}</optgroup>`;
  if (rest.length) html += `<optgroup label="${first.length ? 'Already ruled out' : 'All options'}">${rest.map(opt).join('')}</optgroup>`;
  return html;
}

// ---------------------------------------------------------------------------
// Question wizard: witness -> question -> target -> review
// ---------------------------------------------------------------------------
function openQuestionWizard() {
  if (!state.view || state.view.status !== 'playing') return;
  if (state.wizardModal) return;
  if (!canActNow()) { announce('It is not your turn right now.'); return; }
  if (state.view.turn && state.view.turn.questionUsed) { announce('Your team has already asked a question this turn.'); return; }
  state.wizard = { kind: 'question', step: 1, witnessId: null, questionId: null, characterId: '', roomId: '' };
  const m = openModal({
    title: 'Ask a witness',
    iconHtml: icon('search', 24),
    className: 'modal wizard-modal',
    body: '',
    dismissible: true,
    onClose: () => { if (state.wizard && state.wizard.kind === 'question') { state.wizard = null; state.wizardModal = null; } },
  });
  state.wizardModal = m;
  m.el.addEventListener('click', onQuestionWizardClick);
  renderWizard();
}

function questionTotalSteps(w) {
  const q = QUESTION_BY_ID[w.questionId];
  return q && q.target === 'none' ? 3 : 4;
}

function questionTarget(w) {
  const q = QUESTION_BY_ID[w.questionId];
  if (!q || q.target === 'none') return null;
  if (q.target === 'character') return { characterId: w.characterId };
  return { roomId: w.roomId };
}

function questionWizardHtml(w, v) {
  const total = questionTotalSteps(w);
  const labels = total === 3 ? ['Witness', 'Question', 'Review'] : ['Witness', 'Question', 'Target', 'Review'];
  const progress = `<p class="wiz-progress">Step ${w.step} of ${total} · ${labels[w.step - 1]}</p>`;
  const witness = WITNESS_BY_ID[w.witnessId];
  const q = QUESTION_BY_ID[w.questionId];

  if (w.step === 1) {
    return `${progress}
      <h3 class="wiz-title" tabindex="-1">Who do you want to question?</h3>
      <p class="wiz-hint">Three members of staff saw what happened at Wrenfield Hall. Choose one to question — every answer is truthful and comes back privately to this phone.</p>
      <div class="wiz-options" role="group" aria-label="Members of staff">
        ${WITNESSES.map((x) => `<button type="button" class="wiz-option" data-wiz="witness" data-id="${esc(x.id)}">
            <span class="wiz-pic" aria-hidden="true">${portraitSVG(x.look, { size: 46 })}</span>
            <span class="wiz-opt-text"><strong>${esc(x.name)}</strong><small>${esc(x.role)} — ${esc(x.intro)}</small></span>
            <span class="wiz-chev" aria-hidden="true">${icon('arrow', 18)}</span>
          </button>`).join('')}
      </div>
      <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="close">Cancel</button></div>`;
  }

  if (w.step === 2) {
    return `${progress}
      <h3 class="wiz-title" tabindex="-1">What do you want to ask ${esc(witness.name)}?</h3>
      <p class="wiz-hint">Pick one of the five questions. Each witness can answer any of them, and you may ask one question each turn.</p>
      <div class="wiz-options" role="group" aria-label="Questions">
        ${QUESTIONS.map((x) => `<button type="button" class="wiz-option" data-wiz="question" data-id="${esc(x.id)}">
            <span class="icon" aria-hidden="true">${icon(x.icon, 22)}</span>
            <span class="wiz-opt-text"><strong>${esc(x.short)}</strong><small>${esc(x.label.replace('{character}', 'someone').replace('{room}', 'a room'))}</small></span>
            <span class="wiz-chev" aria-hidden="true">${icon('arrow', 18)}</span>
          </button>`).join('')}
      </div>
      <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="back">${icon('back', 18)}<span>Back</span></button></div>`;
  }

  if (w.step === 3 && q.target !== 'none') {
    const k = knowledgeFor(v);
    const cast = (v.castIds || []).map((id) => ({ id, label: nameOf(id) }));
    let label;
    let optionsHtml;
    if (q.target === 'room') {
      label = 'Which room do you want to ask about?';
      optionsHtml = groupedOptions(ROOMS.map((r) => ({ id: r.id, label: r.name })), k.roomCandidates || [], w.roomId, 'Still possible hiding places');
    } else if (w.questionId === 'confirm') {
      label = 'Who do you want to ask about?';
      const pref = [...new Set([...(k.culpritCandidates || []), ...(k.missingCandidates || [])])];
      optionsHtml = groupedOptions(cast, pref, w.characterId, 'Still possible as missing or responsible');
    } else {
      label = 'Who do you want to ask about?';
      optionsHtml = groupedOptions(cast, k.missingCandidates || [], w.characterId, 'Still possible as missing');
    }
    return `${progress}
      <h3 class="wiz-title" tabindex="-1">${esc(label)}</h3>
      <p class="wiz-hint">Options your notes still consider possible are listed first. You can ask about anyone in the house, even if your notes have already ruled them out.</p>
      <label class="field-label" for="q-target">${q.target === 'room' ? 'Room' : 'Resident or guest'}</label>
      <select id="q-target" class="sel">${optionsHtml}</select>
      <p class="wiz-error" role="alert" hidden></p>
      <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="back">${icon('back', 18)}<span>Back</span></button><button type="button" class="btn btn-primary" data-wiz="question-next">Review question</button></div>`;
  }

  // Step 3 (target-less question) or step 4: review
  return `${progress}
    <h3 class="wiz-title" tabindex="-1">Ready to ask?</h3>
    <div class="wiz-summary">
      <p><strong>You will ask ${esc(witness.name)} (${esc(witness.role)}):</strong></p>
      <p class="res-quote">“${esc(questionText(q.id, questionTarget(w)))}”</p>
    </div>
    <p class="wiz-hint">${esc(witness.name)} always answers truthfully. The answer will be saved in your notebook and only shown on this phone.</p>
    <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="back">${icon('back', 18)}<span>Back</span></button><button type="button" class="btn btn-primary" data-wiz="confirm-question">${icon('search', 18)}<span>Ask the question</span></button></div>`;
}

function onQuestionWizardClick(ev) {
  const w = state.wizard;
  const m = state.wizardModal;
  if (!w || !m || w.kind !== 'question') return;
  const btn = ev.target.closest('[data-wiz]');
  if (!btn) return;
  const act = btn.dataset.wiz;

  if (act === 'close') { closeWizard(); return; }
  if (act === 'back') {
    if (w.step <= 1) { closeWizard(); return; }
    if (w.step === 2) w.step = 1;
    else if (w.step === 3) w.step = 2;
    else if (w.step === 4) w.step = questionTotalSteps(w) === 4 ? 3 : 2;
    renderWizard();
    return;
  }
  if (act === 'witness') {
    w.witnessId = btn.dataset.id;
    w.step = 2;
    renderWizard();
    return;
  }
  if (act === 'question') {
    w.questionId = btn.dataset.id;
    w.characterId = '';
    w.roomId = '';
    w.step = 3;
    renderWizard();
    return;
  }
  if (act === 'question-next') {
    const q = QUESTION_BY_ID[w.questionId];
    const sel = m.el.querySelector('#q-target');
    if (sel) {
      if (q.target === 'character') w.characterId = sel.value;
      else if (q.target === 'room') w.roomId = sel.value;
    }
    if ((q.target === 'character' && !w.characterId) || (q.target === 'room' && !w.roomId)) {
      showWizError(m.el, 'Choose an option from the list before continuing.');
      return;
    }
    w.step = 4;
    renderWizard();
    return;
  }
  if (act === 'confirm-question') {
    const q = QUESTION_BY_ID[w.questionId];
    if (!w.witnessId || !q) { closeWizard(); return; }
    const action = { kind: 'question', witnessId: w.witnessId, questionId: w.questionId };
    if (q.target === 'character') action.characterId = w.characterId;
    else if (q.target === 'room') action.roomId = w.roomId;
    closeWizard();
    doAction(action);
  }
}

// ---------------------------------------------------------------------------
// Rescue accusation wizard: proven answers / three selects -> review -> send
// ---------------------------------------------------------------------------
function defaultAccusation(v) {
  const k = knowledgeFor(v);
  const cast = v.castIds || [];
  const missing = (k.missingCandidates || []).find((c) => cast.includes(c)) || cast[0] || '';
  const room = (k.roomCandidates || [])[0] || ROOMS[0].id;
  const culprit = (k.culpritCandidates || []).find((c) => c !== missing) || cast.find((c) => c !== missing) || '';
  return { missing, room, culprit };
}

function openRescueWizard() {
  if (!state.view || state.view.status !== 'playing') return;
  if (state.wizardModal) return;
  if (!canActNow()) { announce('It is not your turn right now.'); return; }
  if (state.view.turn && state.view.turn.rescueUsed) { announce('Your team has already made an accusation this turn.'); return; }
  const v = state.view;
  const triples = knowledgeFor(v).certainTriples || [];
  const base = defaultAccusation(v);
  state.wizard = {
    kind: 'rescue',
    stage: triples.length ? 'pick' : 'manual',
    cameFrom: null,
    missing: base.missing,
    room: base.room,
    culprit: base.culprit,
  };
  openRescueModal();
}

function openRescueWizardWithTriple(triple) {
  if (!state.view || state.view.status !== 'playing') return;
  if (state.wizardModal) return;
  if (!canActNow()) { announce('It is not your turn right now.'); return; }
  if (state.view.turn && state.view.turn.rescueUsed) { announce('Your team has already made an accusation this turn.'); return; }
  if (!triple || !triple.missing || !triple.room || !triple.culprit) return;
  state.wizard = {
    kind: 'rescue',
    stage: 'review',
    cameFrom: 'triple',
    missing: triple.missing,
    room: triple.room,
    culprit: triple.culprit,
  };
  openRescueModal();
}

function openRescueModal() {
  const m = openModal({
    title: 'Make a rescue accusation',
    iconHtml: icon('mask', 24),
    className: 'modal wizard-modal',
    body: '',
    dismissible: true,
    onClose: () => { if (state.wizard && state.wizard.kind === 'rescue') { state.wizard = null; state.wizardModal = null; } },
  });
  state.wizardModal = m;
  m.el.addEventListener('click', onRescueWizardClick);
  renderWizard();
}

function rescueWizardHtml(w, v) {
  if (w.stage === 'pick') {
    const triples = knowledgeFor(v).certainTriples || [];
    return `<p class="wiz-progress">Accusation · Proven by your notes</p>
      <h3 class="wiz-title" tabindex="-1">Your notes prove ${triples.length === 1 ? 'an answer' : 'these answers'}</h3>
      <p class="wiz-hint">Every card and clue your team holds points to ${triples.length === 1 ? 'this rescue' : 'one of these rescues'}. Choose one to make the accusation now.</p>
      <div class="wiz-options" role="group" aria-label="Proven accusations">
        ${triples.map((t, i) => `<button type="button" class="wiz-option" data-wiz="triple" data-idx="${i}">
            <span class="icon" aria-hidden="true">${icon('check', 22)}</span>
            <span class="wiz-opt-text"><strong>${esc(nameOf(t.missing))} in ${esc(roomNameOf(t.room))}</strong><small>${esc(nameOf(t.culprit))} is responsible · proven by your notes</small></span>
            <span class="wiz-chev" aria-hidden="true">${icon('arrow', 18)}</span>
          </button>`).join('')}
      </div>
      <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="close">Cancel</button><button type="button" class="btn btn-outline" data-wiz="manual">Enter a different answer</button></div>`;
  }

  if (w.stage === 'manual') {
    const k = knowledgeFor(v);
    const cast = (v.castIds || []).map((id) => ({ id, label: nameOf(id) }));
    const missOpts = groupedOptions(cast, k.missingCandidates || [], w.missing, 'Still possible as missing');
    const roomOpts = groupedOptions(ROOMS.map((r) => ({ id: r.id, label: r.name })), k.roomCandidates || [], w.room, 'Still possible hiding places');
    const culpOpts = groupedOptions(cast, k.culpritCandidates || [], w.culprit, 'Still possible as responsible');
    return `<p class="wiz-progress">Accusation · Details</p>
      <h3 class="wiz-title" tabindex="-1">Choose the three details</h3>
      <p class="wiz-hint">Name the missing person, the room where they are hidden and who is responsible. The missing person and the person responsible are never the same. A wrong accusation costs your team a life.</p>
      <label class="field-label" for="r-missing">Who is missing?</label>
      <select id="r-missing" class="sel">${missOpts}</select>
      <label class="field-label" for="r-room">Where are they hidden?</label>
      <select id="r-room" class="sel">${roomOpts}</select>
      <label class="field-label" for="r-culprit">Who is responsible?</label>
      <select id="r-culprit" class="sel">${culpOpts}</select>
      <p class="wiz-error" role="alert" hidden></p>
      <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="back">${icon('back', 18)}<span>${w.cameFrom === 'pick' ? 'Back' : 'Cancel'}</span></button><button type="button" class="btn btn-primary" data-wiz="manual-next">Review accusation</button></div>`;
  }

  // Review
  const lives = v.you.lives;
  return `<p class="wiz-progress">Accusation · Confirm</p>
    <h3 class="wiz-title" tabindex="-1">Confirm your accusation</h3>
    <div class="wiz-summary">
      <p><strong>${esc(nameOf(w.missing))}</strong> is hidden in <strong>${esc(roomNameOf(w.room))}</strong>, and <strong>${esc(nameOf(w.culprit))}</strong> is responsible.</p>
    </div>
    <div class="wiz-warn" role="note">${icon('warn', 18)}<span>If any of these three details is wrong, your team loses a life. You have ${lives} ${lives === 1 ? 'life' : 'lives'} left.${lives === 1 ? ' A wrong accusation now would eliminate your team.' : ''}</span></div>
    <p class="wiz-hint">You may make one accusation each turn, before or after rolling. Once sent, the accusation cannot be changed.</p>
    <div class="wiz-foot"><button type="button" class="btn btn-ghost" data-wiz="back">${icon('back', 18)}<span>Back</span></button><button type="button" class="btn btn-primary" data-wiz="confirm-rescue">${icon('mask', 18)}<span>Make the accusation</span></button></div>`;
}

function onRescueWizardClick(ev) {
  const w = state.wizard;
  const m = state.wizardModal;
  const v = state.view;
  if (!w || !m || !v || w.kind !== 'rescue') return;
  const btn = ev.target.closest('[data-wiz]');
  if (!btn) return;
  const act = btn.dataset.wiz;

  if (act === 'close') { closeWizard(); return; }
  if (act === 'triple') {
    const triples = knowledgeFor(v).certainTriples || [];
    const t = triples[Number(btn.dataset.idx)];
    if (!t) return;
    w.missing = t.missing; w.room = t.room; w.culprit = t.culprit;
    w.cameFrom = 'pick'; w.stage = 'review';
    renderWizard();
    return;
  }
  if (act === 'manual') {
    if (!w.missing || !w.room || !w.culprit) Object.assign(w, defaultAccusation(v));
    w.cameFrom = 'pick'; w.stage = 'manual';
    renderWizard();
    return;
  }
  if (act === 'back') {
    if (w.stage === 'manual') {
      if (w.cameFrom === 'pick') { w.stage = 'pick'; renderWizard(); } else closeWizard();
    } else if (w.stage === 'review') {
      w.stage = w.cameFrom === 'pick' ? 'pick' : (w.cameFrom === 'manual' ? 'manual' : (knowledgeFor(v).certainTriples || []).length ? 'pick' : 'manual');
      renderWizard();
    }
    return;
  }
  if (act === 'manual-next') {
    const missing = m.el.querySelector('#r-missing')?.value || '';
    const room = m.el.querySelector('#r-room')?.value || '';
    const culprit = m.el.querySelector('#r-culprit')?.value || '';
    if (!missing || !room || !culprit) { showWizError(m.el, 'Choose one option for each of the three details.'); return; }
    if (missing === culprit) { showWizError(m.el, 'The missing person and the person responsible must be different people. Choose someone else as responsible.'); return; }
    w.missing = missing; w.room = room; w.culprit = culprit;
    w.cameFrom = 'manual'; w.stage = 'review';
    renderWizard();
    return;
  }
  if (act === 'confirm-rescue') {
    if (!w.missing || !w.room || !w.culprit) { closeWizard(); return; }
    const action = { kind: 'rescue', missing: w.missing, room: w.room, culprit: w.culprit };
    closeWizard();
    doAction(action);
  }
}

// ---------------------------------------------------------------------------
// Rules and display-settings dialogs
// ---------------------------------------------------------------------------
function openRulesModal() {
  openModal({
    title: 'How to play',
    iconHtml: icon('book', 24),
    className: 'modal rules-modal',
    body: rulesHTML(),
    actions: [{ label: 'Close', kind: 'primary' }],
  });
}

function settingsModalHtml() {
  const s = state.settings;
  const radio = (value, label) => `<label><input type="radio" name="c-textsize" value="${value}"${s.textSize === value ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  return `<div class="settings-group">
      <fieldset>
        <legend class="settings-legend">Text size</legend>
        <div class="seg">${radio('normal', 'Normal')}${radio('large', 'Large')}${radio('xlarge', 'Extra large')}</div>
      </fieldset>
    </div>
    <div class="settings-group">
      <label class="check-row"><input type="checkbox" data-setting="highContrast"${s.highContrast ? ' checked' : ''}><span><strong>High contrast</strong><small>Black background, bright text and strong outlines on every panel.</small></span></label>
    </div>
    <div class="settings-group">
      <label class="check-row"><input type="checkbox" data-setting="reduceMotion"${s.reduceMotion ? ' checked' : ''}><span><strong>Reduce motion</strong><small>Stop pulsing and sliding animations.</small></span></label>
    </div>
    <p class="settings-hint">These display settings only change this phone and are remembered for next time.</p>`;
}

function openSettingsModal() {
  const m = openModal({
    title: 'Display settings',
    iconHtml: icon('gear', 24),
    className: 'modal',
    body: settingsModalHtml(),
    actions: [{ label: 'Done', kind: 'primary' }],
  });
  m.el.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t) return;
    if (t.name === 'c-textsize') {
      state.settings.textSize = ['normal', 'large', 'xlarge'].includes(t.value) ? t.value : 'normal';
      applySettings();
      saveSettings();
    } else if (t.dataset && t.dataset.setting) {
      state.settings[t.dataset.setting] = Boolean(t.checked);
      applySettings();
      saveSettings();
    }
  });
}

// ---------------------------------------------------------------------------
// Event wiring
// ---------------------------------------------------------------------------
function onClick(ev) {
  const target = ev.target instanceof Element ? ev.target : null;
  if (!target) return;

  const tab = target.closest('.tabbar [role="tab"]');
  if (tab) { selectTab(tab.dataset.tab); return; }

  const btn = target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  switch (action) {
    case 'open-rules': openRulesModal(); break;
    case 'open-settings': openSettingsModal(); break;
    case 'retry': try { location.reload(); } catch { /* ignore */ } break;
    case 'roll': {
      if (state.busy) return;
      doAction({ kind: 'roll' });
      break;
    }
    case 'move': {
      if (state.busy) return;
      const roomId = btn.dataset.room || '';
      if (!roomId) return;
      doAction({ kind: 'move', roomId });
      break;
    }
    case 'ask': openQuestionWizard(); break;
    case 'accuse': openRescueWizard(); break;
    case 'accuse-triple': {
      openRescueWizardWithTriple({ missing: btn.dataset.missing, room: btn.dataset.room, culprit: btn.dataset.culprit });
      break;
    }
    case 'review-game': {
      state.reviewFromFinished = true;
      state.tab = 'turn';
      renderAll();
      focusHeading('#game-h1');
      break;
    }
    case 'show-results': {
      state.reviewFromFinished = false;
      renderAll();
      focusHeading('#finished-title');
      break;
    }
    default: break;
  }
}

function onKeydown(ev) {
  const target = ev.target instanceof Element ? ev.target : null;
  if (!target) return;
  const tab = target.closest('.tabbar [role="tab"]');
  if (!tab) return;
  const tabs = qsa('.tabbar [role="tab"]');
  const idx = tabs.indexOf(tab);
  if (idx < 0) return;
  let next = -1;
  if (ev.key === 'ArrowRight') next = (idx + 1) % tabs.length;
  else if (ev.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
  else if (ev.key === 'Home') next = 0;
  else if (ev.key === 'End') next = tabs.length - 1;
  if (next < 0) return;
  ev.preventDefault();
  selectTab(tabs[next].dataset.tab, { focusTab: true });
}

function onOnline() {
  if (!state.conn || state.fatal || state.conn.isOpen()) return;
  // Skip the remaining back-off and try immediately.
  state.conn.retry = 0;
  state.conn.connect();
}

function init() {
  state.settings = loadSettings();
  applySettings();
  const logo = logoMarkSVG(36);
  const ll = qs('#loading-logo'); if (ll) ll.innerHTML = logo;
  const el = qs('#error-logo'); if (el) el.innerHTML = logo;
  const tabIcons = { turn: 'die', cards: 'hand', notes: 'book' };
  for (const [name, iconName] of Object.entries(tabIcons)) {
    const holder = qs(`[data-tab-icon="${name}"]`);
    if (holder) holder.innerHTML = icon(iconName, 18);
  }

  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('online', onOnline);
  showScreen('loading');

  const join = readJoinToken();
  if (!join) {
    setFatal('NO_TOKEN', 'Scan your team’s QR code', 'This page needs your team’s private link. On the big lobby screen, find your team’s card and scan its QR code with this phone’s camera.');
    return;
  }
  state.token = join.token;


  if (!wsUrl()) {
    setFatal('NO_SERVER', 'No game server is connected', 'This page cannot reach a live game server. Open the controller from the address where the game server is running, or scan the QR code shown on the lobby screen.');
    return;
  }

  startConnection();
  window.setTimeout(() => {
    if (!state.view && !state.fatal && state.connStatus !== 'open') {
      state.connSlow = true;
      paintConn();
    }
  }, 3500);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.tab === 'cards') selectTab('turn');
});

// Scanning a replacement code in the same tab changes only the fragment.
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#join=')) location.reload();
});
