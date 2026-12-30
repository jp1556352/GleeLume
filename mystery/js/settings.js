// Local preferences for the TV display, plus small localStorage helpers for
// remembering saved hosted games (TV) and the controller's join token (phone).

const TV_KEY = 'gleelume.tvSettings.v1';
const SAVED_KEY = 'gleelume.savedGames.v1';
const TEAM_KEY = 'gleelume.controller.v1';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const val = JSON.parse(raw);
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

// ---------------------------------------------------------------------------
// TV / display settings
// ---------------------------------------------------------------------------
export function defaultTvSettings() {
  let systemReduce = false;
  try { systemReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
  return { reduceMotion: systemReduce, highContrast: false, textSize: 'normal' };
}

export function loadTvSettings() {
  const saved = readJson(TV_KEY, null);
  const base = defaultTvSettings();
  if (!saved || typeof saved !== 'object') return base;
  return {
    reduceMotion: typeof saved.reduceMotion === 'boolean' ? saved.reduceMotion : base.reduceMotion,
    highContrast: Boolean(saved.highContrast),
    textSize: ['normal', 'large', 'xlarge'].includes(saved.textSize) ? saved.textSize : 'normal',
  };
}

export function saveTvSettings(settings) {
  writeJson(TV_KEY, settings);
}

export function applyTvSettings(settings) {
  const root = document.documentElement;
  root.dataset.motion = settings.reduceMotion ? 'reduce' : 'full';
  root.dataset.contrast = settings.highContrast ? 'high' : 'normal';
  root.dataset.textsize = settings.textSize || 'normal';
}

// ---------------------------------------------------------------------------
// Saved hosted games (TV)
// ---------------------------------------------------------------------------
export function loadSavedGames() {
  const list = readJson(SAVED_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter((g) => g && typeof g.gameId === 'string' && typeof g.hostToken === 'string')
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}

export function rememberGame(entry) {
  const list = loadSavedGames().filter((g) => g.gameId !== entry.gameId);
  list.unshift({ ...entry, savedAt: Date.now() });
  writeJson(SAVED_KEY, list.slice(0, 6));
}

export function forgetGame(gameId) {
  writeJson(SAVED_KEY, loadSavedGames().filter((g) => g.gameId !== gameId));
}

// ---------------------------------------------------------------------------
// Controller token (phone)
// ---------------------------------------------------------------------------
export function loadTeamToken() {
  const saved = readJson(TEAM_KEY, null);
  if (!saved || typeof saved.token !== 'string' || saved.token.length < 16) return null;
  return saved;
}

export function saveTeamToken(token) {
  writeJson(TEAM_KEY, { token, savedAt: Date.now() });
}

export function clearTeamToken() {
  try { localStorage.removeItem(TEAM_KEY); } catch { /* ignore */ }
}
