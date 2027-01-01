// Full-stack browser end-to-end test for GleeLume — Clue & Seek.
//
// Runs the real Node server in-process (ephemeral port, temporary data folder,
// fast AI steps) and drives the real TV host app and several phone controllers
// in Microsoft Edge through playwright-core. Accessibility is checked with
// axe-core (WCAG 2.0, 2.1 and 2.2 level A + AA rules) and screenshots of every
// major screen are saved to tools/artifacts/screenshots/.
//
//   node tools/e2e.mjs
//
// Exit code 0 means every check passed. A JSON summary is written to
// tools/artifacts/e2e-summary.json.
//
// Note: this script can see the server's private game state because it runs the
// server in-process. It uses that only to verify behaviour and to look up the
// secret solution when a test must make a deliberately wrong or a deliberately
// correct accusation; nothing here is available to the browser apps.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createApp } from '../server/src/server.mjs';
import { CAST_BY_ID, ROOM_BY_ID, ROOMS, QUESTIONS } from '../shared/content.mjs';
import { deriveKnowledge } from '../shared/knowledge.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(TOOLS, 'artifacts', 'screenshots');
const SUMMARY_PATH = path.join(TOOLS, 'artifacts', 'e2e-summary.json');
const AXE_SRC = fs.readFileSync(path.join(TOOLS, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
const EDGE = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean).find((p) => fs.existsSync(p));
if (!EDGE) { console.error('Microsoft Edge was not found. Set EDGE_PATH to msedge.exe and retry.'); process.exit(1); }
fs.mkdirSync(SHOTS, { recursive: true });

const checks = [];
const axeRuns = [];
const shots = [];
const consoleErrors = [];
const pageErrors = [];
let failed = 0;

function log(s = '') { console.log(s); }
function short(s, n = 190) { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}...` : s; }
function section(title) { log(`\n=== ${title} ===`); }
function info(msg) { log(`  .. ${msg}`); }
function check(name, cond, detail = '') {
  const ok = Boolean(cond);
  checks.push({ name, ok, detail: String(detail) });
  if (!ok) { failed += 1; log(`  [FAIL] ${name}${detail ? ` -- ${short(detail, 300)}` : ''}`); }
  else log(`  [ok] ${name}${detail ? ` -- ${short(detail)}` : ''}`);
  return ok;
}

function watch(page, name) {
  page.on('pageerror', (e) => { pageErrors.push(`[${name}] ${e.message}`); log(`  [PAGEERROR ${name}] ${e.message}`); });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    consoleErrors.push({ name, text });
    log(`  [console.error ${name}] ${short(text, 200)}`);
  });
}

async function waitUntil(fn, { timeout = 15000, interval = 50, label = 'condition' } = {}) {
  const start = Date.now();
  let lastErr = null;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
      lastErr = null;
    } catch (err) { lastErr = err; }
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}${lastErr ? ` (${lastErr.message})` : ''}`);
    await new Promise((r) => setTimeout(r, interval));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name, opts = {}) {
  const file = path.join(SHOTS, name);
  // fullPage screenshots paint sticky headers at the current scroll offset, so
  // return to the top first to capture the page as a player first sees it.
  if (opts.fullPage) await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  await page.screenshot({ path: file, ...opts });
  shots.push(name);
  return file;
}

async function runAxe(page, label) {
  try { await page.evaluate(() => document.fonts && document.fonts.ready); } catch { /* ignore */ }
  const ready = await page.evaluate(() => Boolean(window.axe && typeof window.axe.run === 'function'));
  if (!ready) await page.evaluate(AXE_SRC);
  const violations = await page.evaluate(async () => {
    const res = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return res.violations.map((v) => ({
      id: v.id, impact: v.impact, help: v.help,
      nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: (n.failureSummary || '').replace(/\s+/g, ' ').slice(0, 300) })),
    }));
  });
  axeRuns.push({ label, violations });
  const nodes = violations.reduce((a, v) => a + v.nodes.length, 0);
  check(`axe: ${label}`, violations.length === 0, violations.length ? `${violations.length} rule(s), ${nodes} element(s): ${violations.map((v) => `${v.id}(${v.impact})x${v.nodes.length}`).join(', ')}` : 'no WCAG A/AA violations');
  for (const v of violations) {
    for (const n of v.nodes.slice(0, 3)) info(`  ${v.id} [${v.impact}] ${n.target} -> ${n.summary}`);
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Page/context helpers
// ---------------------------------------------------------------------------
async function openPage(browser, { name, viewport, mobile = false, dsf = 1 }) {
  const ctx = await browser.newContext({
    viewport, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: mobile, locale: 'en-GB',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  watch(page, name);
  return { name, ctx, page };
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrenfield-e2e-'));
  const app = createApp({ dataDir, aiStepMs: 45 });
  const addr = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${addr.port}`;
  app.service.publicBaseUrl = base;
  info(`server ${base} (data ${dataDir})`);
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const open = [];
  const opened = async (opts) => { const p = await openPage(browser, opts); open.push(p); return p; };

  // Cached record access for the game driven through the UI.
  let gameId = null;
  const rec = () => app.service.records.get(gameId);
  const G = () => rec().game;
  const T = (i) => G().teams[i];

  // Browser interaction helpers bound to the UI-driven game.
  async function phoneHasTurn(page) {
    return page.evaluate(() => {
      const panel = document.querySelector('#panel-turn');
      if (!panel || panel.closest('[hidden]')) return false;
      return Boolean(panel.querySelector('[data-action="roll"], .room-btn'));
    });
  }

  async function waitPhoneTurn(page, seat, label, timeout = 45000) {
    await waitUntil(async () => {
      const g = G();
      if (g.status !== 'playing') return false;
      if (g.turn.activeTeamIndex !== seat || g.turn.phase !== 'awaiting-roll') return false;
      return phoneHasTurn(page);
    }, { timeout, label });
  }

  async function askViaWizard(page, { witnessId, questionId, target }) {
    await page.click('#panel-turn [data-action="ask"]');
    await page.waitForSelector('.wizard-modal [data-wiz="witness"]');
    await page.click(`.wizard-modal [data-wiz="witness"][data-id="${witnessId}"]`);
    await page.waitForSelector(`.wizard-modal [data-wiz="question"][data-id="${questionId}"]`);
    await page.click(`.wizard-modal [data-wiz="question"][data-id="${questionId}"]`);
    const q = QUESTIONS.find((x) => x.id === questionId);
    if (q.target !== 'none') {
      await page.waitForSelector('.wizard-modal #q-target');
      if (target) await page.selectOption('.wizard-modal #q-target', target);
      await page.click('.wizard-modal [data-wiz="question-next"]');
    }
    await page.waitForSelector('.wizard-modal [data-wiz="confirm-question"]');
    await page.click('.wizard-modal [data-wiz="confirm-question"]');
    await page.waitForSelector('.wizard-modal', { state: 'detached' });
  }

  async function rollAndMove(page, seat, label, { shotName = null } = {}) {
    const before = G().turn.number;
    await page.click('#panel-turn [data-action="roll"]');
    await page.waitForSelector('#panel-turn .room-btn');
    const dice = G().turn.dice.slice();
    const total = G().turn.total;
    const shown = await page.$$eval('#panel-turn .room-btn', (els) => els.map((e) => e.dataset.room));
    const reachable = G().turn.reachable.map((r) => r.roomId).sort();
    check(`${label}: room buttons match the server's reachable rooms`, JSON.stringify([...shown].sort()) === JSON.stringify(reachable), `${shown.length} rooms within ${total}`);
    if (shotName) await shot(page, shotName, { fullPage: true });
    const pick = shown[shown.length - 1];
    const dest = G().turn.reachable.find((r) => r.roomId === pick);
    await page.click(`#panel-turn .room-btn[data-room="${pick}"]`);
    await waitUntil(() => {
      const g = G();
      return g.status === 'finished' || (g.turn && g.turn.number !== before) || (g.turn && g.turn.phase === 'awaiting-roll' && g.turn.activeTeamIndex !== seat);
    }, { label: `${label}: turn advances after move` });
    return { pick, cost: dest ? dest.cost : null, dice, total };
  }

  async function waitNotYourTurn(page, label) {
    await page.waitForFunction(() => {
      const panel = document.querySelector('#panel-turn');
      if (!panel) return false;
      const heading = panel.querySelector('[data-turn-heading]');
      if (!heading) return false;
      return !panel.querySelector('[data-action="roll"]') && !panel.querySelector('.room-btn');
    }, null, { timeout: 15000 });
    const heading = await page.textContent('#panel-turn [data-turn-heading]').catch(() => '');
    return heading.trim();
  }

  async function openRescueManual(page) {
    await page.click('#panel-turn [data-action="accuse"]');
    await page.waitForSelector('.wizard-modal');
    // If the wizard opens on the "proven answers" picker, switch to manual entry.
    const pickBtn = page.locator('.wizard-modal [data-wiz="manual"]');
    if (await pickBtn.count()) await pickBtn.click();
    await page.waitForSelector('.wizard-modal #r-missing');
  }

  async function confirmRescue(page, { missing, room, culprit }) {
    await page.selectOption('.wizard-modal #r-missing', missing);
    await page.selectOption('.wizard-modal #r-room', room);
    await page.selectOption('.wizard-modal #r-culprit', culprit);
    await page.click('.wizard-modal [data-wiz="manual-next"]');
    await page.waitForSelector('.wizard-modal [data-wiz="confirm-rescue"]');
    const summary = await page.textContent('.wizard-modal .wiz-summary');
    await page.click('.wizard-modal [data-wiz="confirm-rescue"]');
    await page.waitForSelector('.wizard-modal', { state: 'detached' });
    return summary;
  }

  let tv, phone, gameUrl;
  const phones = [];
  try {
    // =======================================================================
    section('1. GleeLume hub');
    // =======================================================================
    const hubP = await opened({ name: 'hub', viewport: { width: 1440, height: 900 } });
    const hub = hubP.page;
    await hub.goto(`${base}/`, { waitUntil: 'networkidle' });
    check('hub: document title', /GleeLume/.test(await hub.title()), await hub.title());
    check('hub: hero heading', /GleeLume/.test(await hub.locator('h1').first().innerText()));
    const playLink = hub.locator('#games .game-card-mystery a.btn-primary');
    check('hub: play link points at clue-and-seek/', (await playLink.count()) === 1 && (await playLink.getAttribute('href')) === 'clue-and-seek/');
    check('hub: featured game card present', (await hub.locator('#games .game-card-mystery').innerText()).includes('Clue & Seek'));
    await runAxe(hub, 'hub (desktop)');
    await shot(hub, 'hub-desktop.png');

    const hubM = await opened({ name: 'hub-mobile', viewport: { width: 390, height: 844 }, mobile: true });
    await hubM.page.goto(`${base}/`, { waitUntil: 'networkidle' });
    check('hub: mobile layout has no horizontal overflow', await hubM.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await hubM.page.evaluate(() => `${document.documentElement.scrollWidth} vs ${window.innerWidth}`));
    await shot(hubM.page, 'hub-mobile.png', { fullPage: true });
    await hubM.ctx.close();

    // =======================================================================
    section('2. TV host screen: menu, rules, settings');
    // =======================================================================
    await playLink.click();
    await hub.waitForSelector('[data-screen="menu"]:not([hidden]) #btn-new-game');
    check('hub: play link opens the TV host screen', new URL(hub.url()).pathname === '/clue-and-seek/', hub.url());
    const tvP = await opened({ name: 'tv', viewport: { width: 1920, height: 1080 } });
    tv = tvP.page;
    await tv.goto(`${base}/clue-and-seek/`, { waitUntil: 'networkidle' });
    await tv.waitForSelector('[data-screen="menu"]:not([hidden])');
    check('TV menu: title', /Clue & Seek/.test(await tv.title()), await tv.title());
    await waitUntil(async () => (await tv.locator('[data-screen="menu"] [data-conn-pill]').first().textContent()).trim() === 'Live', { label: 'TV websocket live', timeout: 8000 });
    check('TV menu: host socket is live', (await tv.locator('[data-screen="menu"] [data-conn-pill]').first().textContent()).trim() === 'Live');
    await runAxe(tv, 'TV menu');
    await shot(tv, 'tv-menu.png');

    // Old entry points redirect without losing client-side fragments.
    const legacy = await browser.newPage();
    await legacy.goto(`${base}/mystery/?source=legacy#rules`, { waitUntil: 'domcontentloaded' });
    check('legacy host route preserves rules fragment', new URL(legacy.url()).pathname === '/clue-and-seek/' && new URL(legacy.url()).search === '?source=legacy' && new URL(legacy.url()).hash === '#rules');
    await legacy.close();

    // Display settings dialog (text size, high contrast, reduced motion)
    await tv.click('[data-screen="menu"] [data-action="open-settings"]');
    await tv.waitForSelector('.modal .seg');
    check('TV settings: opens as a modal dialog', (await tv.getAttribute('.modal', 'role')) === 'dialog');
    await runAxe(tv, 'TV settings dialog');
    await tv.locator('.modal .seg label').nth(1).click();
    check('TV settings: text size large applies', (await tv.evaluate(() => document.documentElement.dataset.textsize)) === 'large');
    await tv.locator('#set-contrast').check();
    check('TV settings: high contrast applies', (await tv.evaluate(() => document.documentElement.dataset.contrast)) === 'high');
    await tv.locator('#set-motion').check();
    check('TV settings: reduced motion applies', (await tv.evaluate(() => document.documentElement.dataset.motion)) === 'reduce');
    await shot(tv, 'tv-settings-high-contrast.png');
    await tv.locator('.modal .seg label').nth(0).click();
    await tv.locator('#set-contrast').uncheck();
    await tv.locator('#set-motion').uncheck();
    check('TV settings: reset to defaults', await tv.evaluate(() => document.documentElement.dataset.textsize === 'normal' && document.documentElement.dataset.contrast === 'normal' && document.documentElement.dataset.motion === 'full'));
    await tv.click('.modal [data-modal-action="0"]');
    await tv.waitForSelector('.modal', { state: 'detached' });

    // Rules modal on the menu
    await tv.click('[data-screen="menu"] [data-action="open-rules"]');
    await tv.waitForSelector('.modal .rules-modal, .modal .modal-body');
    check('TV rules: modal explains the turn', /rescue/i.test(await tv.textContent('.modal')));
    await runAxe(tv, 'TV rules dialog');
    await shot(tv, 'tv-rules-dialog.png');
    await tv.click('.modal [data-modal-action="0"]');
    await tv.waitForSelector('.modal', { state: 'detached' });

    // Full-screen rules screen (hash route)
    const rulesP = await opened({ name: 'tv-rules', viewport: { width: 1920, height: 1080 } });
    await rulesP.page.goto(`${base}/clue-and-seek/#rules`, { waitUntil: 'networkidle' });
    await rulesP.page.waitForSelector('[data-screen="rules"]:not([hidden])');
    check('TV rules screen: six or more rule sections rendered', (await rulesP.page.locator('#rules-content section').count()) >= 6, `${await rulesP.page.locator('#rules-content section').count()} sections`);
    await runAxe(rulesP.page, 'TV rules screen');
    await shot(rulesP.page, 'tv-rules.png');
    await rulesP.ctx.close();

    // =======================================================================
    section('3. Lobby: create game, configure seats, join phones');
    // =======================================================================
    await tv.click('#btn-new-game');
    await tv.waitForSelector('[data-screen="lobby"]:not([hidden])');
    await tv.waitForSelector('#seats-grid .seat-card');
    // Find the new record (the only lobby).
    await waitUntil(() => [...app.service.records.values()].some((r) => r.game.status === 'lobby'), { label: 'lobby record on server' });
    gameId = [...app.service.records.values()].find((r) => r.game.status === 'lobby').game.id;
    info(`game ${gameId}`);
    await waitUntil(() => tv.locator('#seats-grid .join-url').count().then((n) => n >= 1), { label: 'join URLs rendered' });
    check('lobby: default configuration is 8 teams / 4 human', G().config.teamCount === 8 && G().config.humanCount === 4, JSON.stringify(G().config));

    // Total teams 8 -> 6, human teams 4 -> 3
    await tv.click('#cfg-teams-minus');
    await waitUntil(() => G().config.teamCount === 7, { label: 'teamCount 7' });
    await tv.click('#cfg-teams-minus');
    await waitUntil(() => G().config.teamCount === 6, { label: 'teamCount 6' });
    await tv.click('#cfg-humans-minus');
    await waitUntil(() => G().config.humanCount === 3, { label: 'humanCount 3' });
    await waitUntil(() => tv.locator('#seats-grid .join-url').count().then((n) => n === 3), { label: '3 QR invite links' });
    check('lobby: team steppers reconfigure the game', G().config.teamCount === 6 && G().config.humanCount === 3, JSON.stringify(G().config));
    check('lobby: three human seats with QR invites and three AI seats', (await tv.locator('#seats-grid .seat-card').count()) === 6 && (await tv.locator('#seats-grid .seat-card.ai').count()) === 3 && (await tv.locator('#seats-grid .qr-box svg').count()) === 3);
    {
      const tokens = Object.values(rec().teamTokens);
      const shownTokens = (await tv.$$eval('#seats-grid .join-url', (els) => els.map((e) => e.textContent.trim()))).map((u) => new URL(u).hash.slice(6));
      check('lobby: every human seat has its own unguessable invite token', tokens.length === 3 && new Set(tokens).size === 3 && tokens.every((t) => t.length >= 30) && shownTokens.every((t) => tokens.includes(t)) && !shownTokens.includes(rec().hostToken));
    }
    // 2 dice + single mystery + redistribution on
    await tv.locator('#cfg-dice label').nth(1).click();
    await waitUntil(() => G().config.diceCount === 2, { label: 'diceCount 2' });
    await tv.locator('#cfg-mode label').nth(0).click();
    await waitUntil(() => G().config.disappearanceMode === 'single', { label: 'single mystery' });
    check('lobby: dice and mystery options apply', G().config.diceCount === 2 && G().config.disappearanceMode === 'single' && G().config.redistribution === true, JSON.stringify(G().config));
    check('lobby: setup summary mentions the deck', /evidence cards dealt/.test(await tv.textContent('#setup-summary')), await tv.textContent('#setup-summary'));

    // Join three phones through the invite URLs shown on the TV.
    const joinUrls = await tv.$$eval('#seats-grid .join-url', (els) => els.map((e) => e.textContent.trim()));
    check('lobby: invite URLs point at the controller on this server', joinUrls.length === 3 && joinUrls.every((u) => u.startsWith(`${base}/clue-and-seek/controller.html#join=`)));
    for (let i = 0; i < 3; i += 1) {
      const p = await opened({ name: `phone${i}`, viewport: { width: 390, height: 844 }, mobile: true, dsf: 2 });
      await p.page.goto(joinUrls[i], { waitUntil: 'domcontentloaded' });
      await p.page.waitForSelector('[data-cscreen="lobby"]:not([hidden])', { timeout: 12000 });
      phones.push(p);
    }
    for (let i = 0; i < 3; i += 1) {
      check(`phone ${i + 1}: lands in the lobby as its own team`, (await phones[i].page.textContent('#lobby-title')).trim() === T(i).name, await phones[i].page.textContent('#lobby-title'));
    }
    check('phone: private token is stripped from the address bar', !new URL(phones[0].page.url()).hash && !new URL(phones[0].page.url()).search, phones[0].page.url());
    check('phone: token stored for reconnects', await phones[0].page.evaluate(() => { try { const v = JSON.parse(localStorage.getItem('gleelume.controller.v1')); return Boolean(v && typeof v.token === 'string' && v.token.length > 20); } catch { return false; } }));
    check('phone: page never contains the host token or another team token', await phones[0].page.evaluate(({ host, other }) => {
      const html = document.documentElement.innerHTML;
      return !html.includes(host) && !html.includes(other);
    }, { host: rec().hostToken, other: rec().teamTokens[T(1).id] }));
    await waitUntil(() => tv.locator('#seats-summary').innerText().then((t) => /3 of 3 phones joined/.test(t)), { label: 'TV shows 3 of 3 phones joined' });
    check('lobby: TV shows all three phones joined', /3 of 3 phones joined/.test(await tv.textContent('#seats-summary')), await tv.textContent('#seats-summary'));

    // Rename seats 1-3 on the TV; phones follow.
    const names = ['The Librarians', 'Cocoa Club', 'Night Owls'];
    for (let i = 0; i < 3; i += 1) {
      const input = tv.locator(`#seats-grid input[data-seat-name="${i}"]`);
      const field = await input.elementHandle();
      await input.fill(names[i]);
      await input.press('Enter');
      // Wait for the host to replace the old inputs when it receives the saved view.
      await tv.waitForFunction(el => !el.isConnected, field);
      // A server-side mutation precedes durable save and lobby broadcast.
      // Wait for the paired phone to acknowledge the new view before editing again.
      await waitUntil(async () => T(i).name === names[i] &&
        (await phones[i].page.textContent('#lobby-title')).trim() === names[i],
        { label: `rename seat ${i + 1}` });
    }
    check('lobby: renamed seats are stored on the server', names.every((n, i) => T(i).name === n), G().teams.slice(0, 3).map((t) => t.name).join(', '));
    await waitUntil(() => phones[1].page.textContent('#lobby-title').then((t) => t.trim() === 'Cocoa Club'), { label: 'phone 2 lobby title updates' });
    check('lobby: phone sees the new team name', (await phones[1].page.textContent('#lobby-title')).trim() === 'Cocoa Club');
    const sessions = { ...rec().teamTokens };
    check('paired QR codes disappear and sessions rotate', await tv.locator('.join-url').count() === 0 && joinUrls.every((url, i) => sessions[T(i).id] !== new URL(url).hash.slice(6)));
    await shot(tv, 'tv-lobby.png');
    await runAxe(tv, 'TV lobby (3 phones joined)');
    await shot(phones[0].page, 'controller-lobby.png', { fullPage: true });
    await runAxe(phones[0].page, 'controller lobby');

    // ---- Seat change: reducing human teams revokes the removed seat's token ----
    section('4. Lobby seat changes revoke stale controller links');
    await tv.click('#cfg-humans-minus');
    await waitUntil(() => G().config.humanCount === 2, { label: 'humanCount 2' });
    await phones[2].page.waitForSelector('[data-cscreen="error"]:not([hidden])', { timeout: 8000 });
    check('seat change: removed phone shows the "seat changed" error', /seat was changed/i.test(await phones[2].page.textContent('#error-title')), await phones[2].page.textContent('#error-title'));
    check('seat change: stale phone token was cleared locally', await phones[2].page.evaluate(() => localStorage.getItem('gleelume.controller.v1') === null));
    await shot(phones[2].page, 'controller-error-seat-changed.png', { fullPage: true });
    await runAxe(phones[2].page, 'controller error screen');
    const oldToken2 = new URL(joinUrls[2]).hash.slice(6);
    await tv.click('#cfg-humans-plus');
    await waitUntil(() => G().config.humanCount === 3, { label: 'humanCount 3 again' });
    await waitUntil(async () => (await tv.locator('#seats-grid .join-url').count()) === 1, { label: 'only the unpaired seat shows a link' });
    const joinUrls2 = await tv.$$eval('#seats-grid .join-url', (els) => els.map((e) => e.textContent.trim()));
    check('seat change: returning seat gets a fresh token (old invite no longer valid)', joinUrls2[0] !== joinUrls[2] && new URL(joinUrls2[0]).hash.slice(6) !== oldToken2);
    check('seat change: existing seats keep their sessions', sessions.t0 === rec().teamTokens.t0 && sessions.t1 === rec().teamTokens.t1);
    await phones[2].page.goto(joinUrls2[0], { waitUntil: 'domcontentloaded' });
    await phones[2].page.waitForSelector('[data-cscreen="lobby"]:not([hidden])', { timeout: 12000 });
    check('seat change: scanning the fresh QR code rejoins the seat', (await phones[2].page.textContent('#lobby-title')).trim() === 'Night Owls', await phones[2].page.textContent('#lobby-title'));

    // ---- Controller fatal states ----
    const noToken = await opened({ name: 'no-token', viewport: { width: 390, height: 844 }, mobile: true });
    await noToken.page.goto(`${base}/clue-and-seek/controller.html`, { waitUntil: 'domcontentloaded' });
    await noToken.page.waitForSelector('[data-cscreen="error"]:not([hidden])');
    check('controller: opening without a team link explains how to join', /QR code/i.test(await noToken.page.textContent('#error-title')), await noToken.page.textContent('#error-title'));
    await runAxe(noToken.page, 'controller error screen (no token)');
    await shot(noToken.page, 'controller-error-no-token.png', { fullPage: true });
    await noToken.ctx.close();
    const badToken = await opened({ name: 'bad-token', viewport: { width: 390, height: 844 }, mobile: true });
    await badToken.page.goto(`${base}/clue-and-seek/controller.html#join=this-is-not-a-real-team-token-000`, { waitUntil: 'domcontentloaded' });
    await badToken.page.waitForSelector('[data-cscreen="error"]:not([hidden])', { timeout: 10000 });
    check('controller: an unknown team link is rejected with a clear error', /isn't active/i.test(await badToken.page.textContent('#error-title')), await badToken.page.textContent('#error-title'));
    check('controller: unknown link token is not kept', await badToken.page.evaluate(() => localStorage.getItem('gleelume.controller.v1') === null));
    await badToken.ctx.close();

    // =======================================================================
    section('5. Start the investigation');
    // =======================================================================
    await shot(tv, 'tv-lobby-ready.png');
    await tv.click('#btn-start');
    await tv.waitForSelector('[data-screen="game"]:not([hidden])', { timeout: 12000 });
    await waitUntil(() => G().status === 'playing', { label: 'game playing' });
    for (const p of phones) await p.page.waitForSelector('[data-cscreen="game"]:not([hidden])', { timeout: 12000 });
    check('start: board renders all 10 rooms on the TV', (await tv.locator('#board .room').count()) === 10, `${await tv.locator('#board .room').count()} rooms`);
    check('start: one case, cast of 10, deck dealt to 6 teams (4 or 5 cards each)', G().solution.length === 1 && G().castIds.length === 10 && G().teams.reduce((a, t) => a + t.cards.length, 0) === 27 && Math.max(...G().teams.map((t) => t.cards.length)) - Math.min(...G().teams.map((t) => t.cards.length)) <= 1, G().teams.map((t) => t.cards.length).join('/'));
    check('start: phones show their private hands', await Promise.all(phones.map(async (p, i) => (await p.page.textContent('#tab-cards-count')).trim() === String(T(i).cards.length))).then((r) => r.every(Boolean)), G().teams.slice(0, 3).map((t) => `${t.name}:${t.cards.length}`).join(', '));
    await tv.click('[data-action="pause"]');
    await phones[0].page.waitForSelector('#panel-turn h2:text("Game paused")');
    check('pause disables play and keeps cards out of inactive tabs', !(await phoneHasTurn(phones[0].page)) && !await phones[0].page.locator('#panel-cards .card-row').count());
    check('TV skip link follows current screen', await tv.evaluate(() => document.querySelector('.skip-link').hash === '#main-game'));
    await runAxe(tv, 'TV paused');
    await tv.click('[data-action="unpause"]');
    await waitPhoneTurn(phones[0].page, 0, 'resume');
    check('resume restores play', await phoneHasTurn(phones[0].page));
    // TV must only know public info: the private progress is shown but no cards/solution.
    const tvText = await tv.textContent('#app');
    check('start: TV shows no private card data', !/Your evidence cards|Your notebook|Accuse this now/.test(tvText));
    await waitUntil(() => phoneHasTurn(phones[0].page), { label: 'seat 1 turn visible' });
    await shot(tv, 'tv-game-start.png');
    await runAxe(tv, 'TV game board');
    await shot(phones[0].page, 'controller-turn-start.png', { fullPage: true });
    await runAxe(phones[0].page, 'controller turn (your move)');
    await shot(phones[1].page, 'controller-waiting.png');
    await phones[1].page.click('#tab-cards');
    await phones[1].page.setViewportSize({ width: 320, height: 568 });
    check('cards fit at 320px', await phones[1].page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && !!document.querySelector('#panel-cards .card-row')));
    await phones[1].page.setViewportSize({ width: 390, height: 844 });
    await shot(phones[1].page, 'controller-cards.png', { fullPage: true });
    await runAxe(phones[1].page, 'controller cards tab');
    await phones[1].page.click('#tab-notes');
    check('leaving cards clears the private hand from markup', !await phones[1].page.locator('#panel-cards .card-row').count());
    await shot(phones[1].page, 'controller-notes.png', { fullPage: true });
    await runAxe(phones[1].page, 'controller notebook tab (start of game)');

    // =======================================================================
    section('6. Round 1: question, roll and move on three phones');
    // =======================================================================
    const sol = G().solution[0];
    const castIds = G().castIds;
    const wrongMissing = castIds.find((c) => c !== sol.missing && c !== sol.culprit);
    check('wrong accusation fixture is legal for every deal', !!wrongMissing && wrongMissing !== sol.culprit && wrongMissing !== sol.missing);
    const wrongRoom = ROOMS.map((r) => r.id).find((r) => r !== sol.room);

    // ---- Seat 0: The Librarians ----
    await waitPhoneTurn(phones[0].page, 0, 'seat 0 turn (round 1)');
    check('controller: turn heading names the team', /Your move, The Librarians/.test(await phones[0].page.textContent('#turn-heading')), await phones[0].page.textContent('#turn-heading'));

    // Keyboard tabs: ArrowRight moves Turn -> My cards, Home returns to Turn.
    await phones[0].page.focus('#tab-turn');
    await phones[0].page.keyboard.press('ArrowRight');
    check('controller: arrow keys move between tabs', (await phones[0].page.getAttribute('#tab-cards', 'aria-selected')) === 'true' && (await phones[0].page.getAttribute('#tab-turn', 'tabindex')) === '-1');
    check('controller: the selected tab receives focus', await phones[0].page.evaluate(() => Boolean(document.activeElement && document.activeElement.id === 'tab-cards')));
    await phones[0].page.keyboard.press('Home');
    check('controller: Home key returns to the first tab', (await phones[0].page.getAttribute('#tab-turn', 'aria-selected')) === 'true');
    await phones[0].page.click('#tab-turn');
    await phones[0].page.focus('#tab-turn');

    // Ask a question before rolling: wizard walk with screenshots + axe scans
    await phones[0].page.click('#panel-turn [data-action="ask"]');
    await phones[0].page.waitForSelector('.wizard-modal .wiz-option[data-wiz="witness"]');
    await shot(phones[0].page, 'controller-wizard-witness.png');
    check('wizard: question dialog is an accessible modal dialog', (await phones[0].page.getAttribute('.wizard-modal', 'role')) === 'dialog' && (await phones[0].page.getAttribute('.wizard-modal', 'aria-modal')) === 'true');
    await runAxe(phones[0].page, 'controller question wizard (witness step)');
    await phones[0].page.click('.wizard-modal [data-wiz="witness"][data-id="pemberton"]');
    await phones[0].page.waitForSelector('.wizard-modal [data-wiz="question"]');
    await phones[0].page.click('.wizard-modal [data-wiz="question"][data-id="recent_room"]');
    await phones[0].page.waitForSelector('.wizard-modal #q-target');
    await shot(phones[0].page, 'controller-wizard-target.png');
    await phones[0].page.selectOption('.wizard-modal #q-target', sol.room);
    await phones[0].page.click('.wizard-modal [data-wiz="question-next"]');
    await phones[0].page.waitForSelector('.wizard-modal [data-wiz="confirm-question"]');
    await shot(phones[0].page, 'controller-wizard-review.png');
    await runAxe(phones[0].page, 'controller question wizard (review step)');
    const q0Before = T(0).notebook.length;
    await phones[0].page.click('.wizard-modal [data-wiz="confirm-question"]');
    await phones[0].page.waitForSelector('.wizard-modal', { state: 'detached' });
    await waitUntil(() => T(0).notebook.length === q0Before + 1 && G().turn.questionUsed === true, { label: 'first question answered' });
    await phones[0].page.waitForSelector('#panel-turn .res .res-quote');
    const q0 = T(0).notebook.at(-1);
    check('question: asking about the hiding room names the responsible person', q0.kind === 'room-culprit' && q0.info.roomId === sol.room && q0.info.culpritId === sol.culprit, JSON.stringify(q0.info));
    check('question: witness wording reads naturally ("the Library", not "the The Library")', !/the The |the The$/i.test(q0.text) && q0.text.includes(ROOM_BY_ID[sol.room].shortName), q0.text);
    const quote0 = (await phones[0].page.textContent('#panel-turn .res .res-quote')).trim();
    check('question: the private answer is shown on the phone', quote0.includes(q0.text), quote0);
    check('question: the ask button disappears once the question is used', (await phones[0].page.locator('#panel-turn [data-action="ask"]').count()) === 0);
    check('question: the private answer never appears on the TV', !(await tv.textContent('#app')).includes(q0.text));
    await shot(phones[0].page, 'controller-after-question.png', { fullPage: true });

    // Roll two dice and move (choosing the last offered room to vary from the default)
    await waitUntil(() => G().turn.number === 1 && T(0).notebook.length === 1, { label: 'still round 1' });
    const r1 = await rollAndMove(phones[0].page, 0, 'seat 1 (2 dice)', { shotName: 'controller-choose-room.png' });
    check('roll: two dice were rolled', r1.dice.length === 2 && r1.dice.every((d) => d >= 1 && d <= 6) && r1.total === r1.dice[0] + r1.dice[1], `${r1.dice.join('+')}=${r1.total}`);
    await waitUntil(() => G().turn.activeTeamIndex === 1 && G().turn.phase === 'awaiting-roll', { label: 'seat 1 turn starts' });
    check('move: the piece moved to the chosen room', T(0).position === r1.pick, `at ${T(0).position}, cost ${r1.cost}`);
    check('move: the private observation is recorded for the team only', T(0).observations.length === 1 && T(0).observations[0].roomId === r1.pick, JSON.stringify(T(0).observations[0]));
    await waitUntil(async () => /Waiting for Cocoa Club/.test(await phones[0].page.textContent('#panel-turn')), { label: 'seat 0 phone shows waiting card' });
    check('move: the phone hands over to the next team', /Waiting for Cocoa Club/.test(await phones[0].page.textContent('#turn-heading')));
    check('move: the TV turn card shows the next team', /Cocoa Club/.test(await tv.textContent('#turn-card')), short(await tv.textContent('#turn-card'), 160));

    // ---- Seat 1: Cocoa Club ----
    await waitPhoneTurn(phones[1].page, 1, 'seat 1 turn (round 1)');
    check('controller: the turn arriving switches the phone back to the Turn tab', (await phones[1].page.getAttribute('#tab-turn', 'aria-selected')) === 'true');
    await shot(phones[1].page, 'controller-turn-cocoa.png', { fullPage: true });
    await runAxe(phones[1].page, 'controller turn (seat 2, round 1)');
    {
      const k1 = deriveKnowledge(G(), T(1));
      const askWho = k1.missingCandidates[0];
      const q1Before = T(1).notebook.length;
      await askViaWizard(phones[1].page, { witnessId: 'crane', questionId: 'where_might_be', target: askWho });
      await waitUntil(() => T(1).notebook.length === q1Before + 1, { label: 'second question answered' });
      const q1 = T(1).notebook.at(-1);
      const expectKind = askWho === sol.missing ? 'missing-room' : 'missing-clear';
      check('question: "where might they be?" gives an exact room or rules the person out', q1.kind === expectKind && q1.target && q1.target.characterId === askWho && q1.witnessId === 'crane', `${askWho}: ${q1.kind}`);
      if (expectKind === 'missing-room') check('question: exact-room answer points at the true hiding room', q1.info.roomId === sol.room, JSON.stringify(q1.info));
      await phones[1].page.waitForSelector('#panel-turn .res .res-quote');
      check('question: answer text is shown on the asking phone', (await phones[1].page.textContent('#panel-turn .res .res-quote')).includes(q1.text));
    }
    const r2a = await rollAndMove(phones[1].page, 1, 'seat 2 (2 dice)');
    await waitUntil(() => G().turn.activeTeamIndex === 2 && G().turn.phase === 'awaiting-roll', { label: 'seat 2 turn starts' });
    check('move: seat 2 moved and recorded its own observation', T(1).position === r2a.pick && T(1).observations.length === 1, `at ${T(1).position}`);

    // ---- Seat 2: Night Owls ----
    await waitPhoneTurn(phones[2].page, 2, 'seat 2 turn (round 1)');
    check('controller: seat 3 phone heading', /Your move, Night Owls/.test(await phones[2].page.textContent('#turn-heading')), await phones[2].page.textContent('#turn-heading'));
    const r2b = await rollAndMove(phones[2].page, 2, 'seat 3 (2 dice)');
    check('move: seat 3 moved', T(2).position === r2b.pick && T(2).observations.length === 1, `at ${T(2).position}`);
    const turnAfterRound1 = G().turn.number;
    await waitUntil(() => {
      const g = G();
      return g.turn.number > turnAfterRound1 && g.turn.activeTeamIndex === 0 && g.turn.phase === 'awaiting-roll';
    }, { timeout: 30000, label: 'AI seats play and the round returns to seat 1' });
    const aiTeams = G().teams.slice(3);
    check('AI: the three AI investigators each asked a question and searched a room', aiTeams.every((t) => t.notebook.length >= 1 && t.observations.length >= 1), aiTeams.map((t) => `${t.name}: notes ${t.notebook.length}, searches ${t.observations.length}`).join(' | '));
    check('AI: AI knowledge obeys the same rules (no impossible accusations)', aiTeams.every((t) => t.accusationLog.every((a) => a.correct === deriveKnowledge(G(), t).certainTriples.some((tr) => tr.missing === a.missing && tr.room === a.room && tr.culprit === a.culprit))));
    await waitUntil(async () => /The Librarians/.test(await tv.textContent('#turn-card')), { label: 'TV shows seat 1 turn again' });
    check('round 1: TV turn card is back on The Librarians', new RegExp(`Turn ${G().turn.number}\\b`).test(await tv.textContent('#game-top')) && /The Librarians/.test(await tv.textContent('#turn-card')), short(await tv.textContent('#turn-card'), 140));
    await shot(tv, 'tv-game-round2.png');

    // =======================================================================
    section('7. Reconnect: TV resume and phone reload');
    // =======================================================================
    const savedId = gameId;
    await tv.reload({ waitUntil: 'domcontentloaded' });
    await tv.waitForSelector('[data-screen="menu"]:not([hidden])', { timeout: 12000 });
    await tv.waitForSelector('#btn-continue:not([hidden])', { timeout: 8000 });
    check('TV resume: saved game is offered after a reload', await tv.locator('#btn-continue').isVisible());
    check('TV resume: the saved game is remembered in localStorage', await tv.evaluate(() => { try { const list = JSON.parse(localStorage.getItem('gleelume.savedGames.v1')); return Array.isArray(list) && list.length >= 1 && list[0].gameId && list[0].hostToken; } catch { return false; } }));
    await tv.click('#btn-continue');
    // With a single saved game the TV reopens it straight away; with several it shows a picker.
    await waitUntil(async () => (await tv.locator('[data-screen="game"]:not([hidden])').count()) > 0 || (await tv.locator('.modal [data-resume-index="0"]').count()) > 0, { label: 'TV starts resuming the saved game' });
    if (await tv.locator('.modal [data-resume-index="0"]').count()) {
      await runAxe(tv, 'TV saved-games dialog');
      await tv.click('.modal [data-resume-index="0"]');
    }
    await tv.waitForSelector('[data-screen="game"]:not([hidden])', { timeout: 12000 });
    await waitUntil(async () => new RegExp(`Turn ${G().turn.number}`).test(await tv.locator('#game-top').innerText()), { label: 'TV resumes the live game' });
    check('TV resume: restores the same game at the same turn', (await tv.locator('#game-top').innerText()).includes(`Turn ${G().turn.number}`) && (await tv.locator('#board .room').count()) === 10, short(await tv.locator('#game-top').innerText()));
    check('TV resume: no duplicate game was created', [...app.service.records.values()].filter((r) => r.game.status === 'playing').length === 1 && rec().game.id === savedId);
    await runAxe(tv, 'TV game board after resume');

    const cards1Before = T(1).cards.length;
    await phones[1].page.goto('about:blank');
    await waitUntil(() => tv.locator('.team-row').filter({ hasText: 'Cocoa Club' }).innerText().then(text => text.includes('offline')), { label: 'TV presence without an action' });
    check('TV shows disconnection before next move', true);
    await phones[1].page.goto(base + '/clue-and-seek/controller.html', { waitUntil: 'domcontentloaded' });
    await phones[1].page.waitForSelector('[data-cscreen="game"]:not([hidden])');
    await phones[1].page.reload({ waitUntil: 'domcontentloaded' });
    await phones[1].page.waitForSelector('[data-cscreen="game"]:not([hidden])', { timeout: 12000 });
    check('phone reconnect: reload returns to the same seat and game', (await phones[1].page.textContent('#app-top')).includes('Cocoa Club') && (await phones[1].page.textContent('#tab-cards-count')).trim() === String(cards1Before), short(await phones[1].page.textContent('#app-top')));
    check('phone reconnect: private hand is intact after reload', (await phones[1].page.textContent('#tab-cards-count')).trim() === String(cards1Before) && cards1Before >= 4);
    await waitUntil(async () => /Waiting for The Librarians/.test(await phones[1].page.textContent('#panel-turn')), { label: 'reconnected phone catches up with the turn' });
    check('phone reconnect: catches up with the current turn', /Waiting for The Librarians/.test(await phones[1].page.textContent('#turn-heading')), await phones[1].page.textContent('#turn-heading'));

    // =======================================================================
    section('8. Round 2: a wrong accusation costs one life');
    // =======================================================================
    await waitPhoneTurn(phones[0].page, 0, 'seat 0 turn (round 2)');
    await openRescueManual(phones[0].page);
    await shot(phones[0].page, 'controller-accuse-form.png');
    await runAxe(phones[0].page, 'controller accusation wizard (form)');
    // Client-side validation: missing person and responsible person must differ.
    await phones[0].page.selectOption('.wizard-modal #r-missing', wrongMissing);
    await phones[0].page.selectOption('.wizard-modal #r-culprit', wrongMissing);
    await phones[0].page.click('.wizard-modal [data-wiz="manual-next"]');
    await phones[0].page.waitForSelector('.wizard-modal .wiz-error:not([hidden])');
    check('accusation: wizard rejects the same person as missing and responsible', /must be different/i.test(await phones[0].page.textContent('.wizard-modal .wiz-error')), await phones[0].page.textContent('.wizard-modal .wiz-error'));
    const wrongSummary = await confirmRescue(phones[0].page, { missing: wrongMissing, room: sol.room, culprit: sol.culprit });
    check('accusation: review step spells out the chosen names and room', wrongSummary.includes(CAST_BY_ID[wrongMissing].name) && wrongSummary.includes(ROOM_BY_ID[sol.room].name) && wrongSummary.includes(CAST_BY_ID[sol.culprit].name), short(wrongSummary));
    await waitUntil(() => T(0).lives === 1 && T(0).accusationLog.length === 1, { label: 'wrong accusation applied' });
    await phones[0].page.waitForSelector('#panel-turn .res-bad');
    const bad1 = await phones[0].page.textContent('#panel-turn .res-bad');
    check('accusation: a wrong answer costs exactly one life', T(0).lives === 1 && !T(0).eliminated && T(0).accusationLog[0].correct === false);
    check('accusation: the phone explains the lost life', /lost a life\. 1 life left/i.test(bad1), short(bad1));
    check('accusation: a wrong answer never reveals the solution on the phone', !/Rescue successful/.test(await phones[0].page.textContent('#panel-turn')) && /The solution was not revealed/.test(bad1), short(bad1));
    await shot(phones[0].page, 'controller-wrong-accusation.png', { fullPage: true });
    await runAxe(phones[0].page, 'controller after a wrong accusation');
    const r3 = await rollAndMove(phones[0].page, 0, 'seat 1 round 2');
    check('accusation: the turn can still be finished after one wrong accusation', T(0).observations.length === 2 && T(0).position === r3.pick);
    await waitPhoneTurn(phones[1].page, 1, 'seat 1 turn (round 2)');
    check('controller: phone 2 tab is back on Turn when its turn arrives', (await phones[1].page.getAttribute('#tab-turn', 'aria-selected')) === 'true');
    await rollAndMove(phones[1].page, 1, 'seat 2 round 2');
    await waitPhoneTurn(phones[2].page, 2, 'seat 2 turn (round 2)');
    check('controller: phone 3 tab is back on Turn when its turn arrives', (await phones[2].page.getAttribute('#tab-turn', 'aria-selected')) === 'true');
    await rollAndMove(phones[2].page, 2, 'seat 3 round 2');
    const turnBeforeRound3 = G().turn.number;
    await waitUntil(() => {
      const g = G();
      return g.status === 'playing' && g.turn.number > turnBeforeRound3 && g.turn.activeTeamIndex === 0 && g.turn.phase === 'awaiting-roll';
    }, { timeout: 30000, label: 'seat 0 turn (round 3)' });
    // After seat 2 (index 2) moved, the turn number was already on the first of
    // the three AI seats; seat 0's next turn is therefore three turns later.
    check('AI: turns keep flowing automatically between human rounds', G().status === 'playing' && G().turn.number === turnBeforeRound3 + 3, `turn ${turnBeforeRound3} -> ${G().turn.number} (three AI turns)`);

    // =======================================================================
    section('9. Round 3: elimination, card redistribution, staying eliminated');
    // =======================================================================
    await waitPhoneTurn(phones[0].page, 0, 'seat 0 turn (round 3)');
    const elimTurn = G().turn.number;
    const cardsBeforeElim = T(0).cards.length;
    const dealtBefore = G().teams.reduce((a, t) => a + t.cards.length, 0);
    await openRescueManual(phones[0].page);
    // Wrong on a different detail this time: right person, right culprit, wrong room.
    const wrongSummary2 = await confirmRescue(phones[0].page, { missing: sol.missing, room: wrongRoom, culprit: sol.culprit });
    check('accusation: second review step shows the wrong room', wrongSummary2.includes(ROOM_BY_ID[wrongRoom].name), short(wrongSummary2));
    await waitUntil(() => T(0).eliminated === true, { label: 'seat 0 eliminated' });
    await phones[0].page.waitForSelector('#panel-turn .notice-elim');
    check('elimination: a second wrong accusation eliminates the team', T(0).lives === 0 && T(0).eliminated === true && T(0).eliminatedAtTurn === elimTurn, `lives ${T(0).lives}, eliminated on turn ${T(0).eliminatedAtTurn}`);
    check('elimination: the eliminated team holds no cards afterwards', T(0).cards.length === 0 && cardsBeforeElim >= 4, `had ${cardsBeforeElim}, now ${T(0).cards.length}`);
    const activeCounts = G().teams.filter((t) => !t.eliminated).map((t) => t.cards.length);
    const dealtAfter = activeCounts.reduce((a, b) => a + b, 0);
    check('elimination: every card was redistributed to active teams', dealtAfter === dealtBefore, `${dealtBefore} cards before (incl. ${cardsBeforeElim} in the eliminated hand) -> ${dealtAfter} across active teams`);
    check("elimination: active teams' card counts differ by at most one", Math.max(...activeCounts) - Math.min(...activeCounts) <= 1, activeCounts.join('/'));
    const recipients = G().teams.map((t, i) => ({ t, i })).filter(({ t }) => (t.notifications || []).some((n) => n.kind === 'cards-received'));
    const movedTotal = recipients.reduce((a, { t }) => a + t.notifications.filter((n) => n.kind === 'cards-received').reduce((x, n) => x + (n.meta ? n.meta.count : 0), 0), 0);
    check('elimination: recipients were told privately how many cards they gained', recipients.length >= 1 && movedTotal === cardsBeforeElim, `${recipients.length} recipient(s), ${movedTotal} card(s)`);
    const elimText = await phones[0].page.textContent('#panel-turn');
    check('elimination: the phone explains the team is out and where its cards went', /You've been eliminated/.test(elimText) && /shared with the remaining teams/.test(elimText), short(elimText));
    check('elimination: an eliminated phone has no action buttons', (await phones[0].page.locator('#panel-turn [data-action="roll"], #panel-turn [data-action="ask"], #panel-turn [data-action="accuse"], #panel-turn .room-btn').count()) === 0);
    check('elimination: the turn passes on automatically', G().status === 'playing' && G().turn.activeTeamIndex === 1, `active seat ${G().turn.activeTeamIndex}`);
    await shot(phones[0].page, 'controller-eliminated.png', { fullPage: true });
    await runAxe(phones[0].page, 'controller eliminated screen');
    await phones[0].page.click('#tab-cards');
    const elimCards = await phones[0].page.textContent('#panel-cards');
    check('elimination: cards tab shows no cards and explains the hand was shared', /shared with the remaining teams/.test(elimCards) && (await phones[0].page.locator('#panel-cards .card-row').count()) === 0 && (await phones[0].page.textContent('#tab-cards-count')).trim() === '0', short(elimCards));
    await shot(phones[0].page, 'controller-eliminated-cards.png', { fullPage: true });
    await runAxe(phones[0].page, 'controller eliminated cards tab');
    await waitUntil(async () => /has been eliminated/.test(await tv.textContent('#feed-panel')), { label: 'TV feed announces elimination' });
    const feed = await tv.textContent('#feed-panel');
    check('elimination: TV feed announces the elimination and card sharing', /The Librarians has been eliminated\. Their evidence cards were shared among the remaining teams\./.test(feed), short(feed, 220));
    check('elimination: TV team list marks the team as out', /Out/.test(await tv.textContent('#teams-panel')));
    await shot(tv, 'tv-after-elimination.png');
    await runAxe(tv, 'TV board after elimination');

    // Reloading the eliminated phone must not restore any power.
    await phones[0].page.reload({ waitUntil: 'domcontentloaded' });
    await phones[0].page.waitForSelector('[data-cscreen="game"]:not([hidden])', { timeout: 12000 });
    await phones[0].page.waitForSelector('#panel-turn .notice-elim', { timeout: 8000 });
    check('elimination: reloading the phone keeps the team eliminated', (await phones[0].page.textContent('#panel-turn')).includes("You've been eliminated") && (await phones[0].page.locator('#panel-turn [data-action="roll"]').count()) === 0);
    await phones[0].page.click('#tab-notes');
    check('elimination: eliminated team can still read its notebook', (await phones[0].page.textContent('#panel-notes')).includes('Your notebook') && (await phones[0].page.textContent('#panel-notes')).includes('Incorrect'));
    await phones[0].page.click('#tab-turn');

    // =======================================================================
    section('10. Round 3 continues: rescue, winner and final results');
    // =======================================================================
    await waitPhoneTurn(phones[1].page, 1, 'seat 1 turn (round 3)');
    await phones[1].page.click('#panel-turn [data-action="ask"]');
    await phones[1].page.waitForSelector('.wizard-modal [data-wiz="witness"]');
    await phones[1].page.click('.wizard-modal [data-wiz="witness"][data-id="tilly"]');
    await phones[1].page.waitForSelector('.wizard-modal [data-wiz="question"][data-id="unusual"]');
    await phones[1].page.click('.wizard-modal [data-wiz="question"][data-id="unusual"]');
    await phones[1].page.waitForSelector('.wizard-modal [data-wiz="confirm-question"]');
    check('wizard: the no-target question skips the target step', /Step 3 of 3/.test(await phones[1].page.textContent('.wizard-modal .wiz-progress')), await phones[1].page.textContent('.wizard-modal .wiz-progress'));
    const qUBefore = T(1).notebook.length;
    await phones[1].page.click('.wizard-modal [data-wiz="confirm-question"]');
    await waitUntil(() => T(1).notebook.length === qUBefore + 1, { label: 'unusual question answered' });
    const uq = T(1).notebook.at(-1);
    check('question: "anything unusual" gives a truthful voucher clue or nothing new', ['none', 'room-clear', 'clean-clear'].includes(uq.kind) && uq.witnessId === 'tilly' && uq.questionId === 'unusual', JSON.stringify(uq.info));
    await phones[1].page.waitForSelector('#panel-turn .res .res-quote');
    check('question: the answer is shown on the asking phone', (await phones[1].page.textContent('#panel-turn .res .res-quote')).includes(uq.text), short(uq.text));
    await runAxe(phones[1].page, 'controller turn with question result');

    await openRescueManual(phones[1].page);
    const winSummary = await confirmRescue(phones[1].page, { missing: sol.missing, room: sol.room, culprit: sol.culprit });
    check('rescue: review step names the true solution', winSummary.includes(CAST_BY_ID[sol.missing].name) && winSummary.includes(ROOM_BY_ID[sol.room].name) && winSummary.includes(CAST_BY_ID[sol.culprit].name), short(winSummary));
    await waitUntil(() => G().status === 'finished', { timeout: 15000, label: 'game finished after the correct accusation' });
    check('rescue: a correct accusation solves the single case and ends the game', G().result && G().result.reason === 'all-solved' && G().solution[0].solved === true && G().solution[0].solvedByTeamId === T(1).id, JSON.stringify(G().result && { reason: G().result.reason, winningTeamIds: G().result.winningTeamIds }));
    check('rescue: the rescuing team wins with one rescue', G().result.winningTeamIds.length === 1 && G().result.winningTeamIds[0] === T(1).id && T(1).rescueCount === 1, `winners ${G().result.winningTeamIds.join(',')}`);
    check('rescue: an eliminated team cannot win', !G().result.winningTeamIds.includes(T(0).id) && T(0).eliminated === true);

    await phones[1].page.waitForSelector('[data-cscreen="finished"]:not([hidden])', { timeout: 10000 });
    const fin1 = await phones[1].page.textContent('[data-cscreen="finished"]');
    check('finish: winner phone shows "Case closed!" and the winning team', /Case closed!/.test(await phones[1].page.textContent('#finished-title')) && /Winning team/.test(fin1) && /Cocoa Club/.test(fin1) && /1 rescue/.test(fin1), short(await phones[1].page.textContent('#finished-title')));
    check('finish: singular case summary reads grammatically', /The case was solved\./.test(fin1) && !/All 1 case/.test(fin1), short(fin1, 240));
    await shot(phones[1].page, 'controller-finished-winner.png', { fullPage: true });
    await runAxe(phones[1].page, 'controller finished screen (winner)');

    await phones[2].page.waitForSelector('[data-cscreen="finished"]:not([hidden])', { timeout: 10000 });
    const fin2 = await phones[2].page.textContent('[data-cscreen="finished"]');
    check('finish: other active phones see the same final standings', /Case closed!/.test(await phones[2].page.textContent('#finished-title')) && /Cocoa Club/.test(fin2) && /Night Owls/.test(fin2), short(fin2, 200));
    await shot(phones[2].page, 'controller-finished-other.png', { fullPage: true });
    await runAxe(phones[2].page, 'controller finished screen (other team)');

    await phones[0].page.waitForSelector('[data-cscreen="finished"]:not([hidden])', { timeout: 10000 });
    const fin0 = await phones[0].page.textContent('[data-cscreen="finished"]');
    check('finish: eliminated phone sees the results with its own eliminated summary', /Case closed!/.test(await phones[0].page.textContent('#finished-title')) && /eliminated with 0 rescues/.test(fin0) && /Cocoa Club/.test(fin0), short(await phones[0].page.textContent('[data-cscreen="finished"] .result-your')));
    await shot(phones[0].page, 'controller-finished-eliminated.png', { fullPage: true });

    // TV: the results dialog opens by itself on game over.
    await tv.waitForSelector('.modal .result-table', { timeout: 10000 });
    const tvResult = await tv.textContent('.modal');
    check('finish: TV opens the final results dialog automatically', /Case closed!/.test(tvResult) && /Cocoa Club/.test(tvResult) && /Winning team/.test(tvResult), short(tvResult, 200));
    check('finish: TV singular summary reads grammatically', /The case was solved\./.test(tvResult) && !/All 1 case/.test(tvResult), short(tvResult, 200));
    check('finish: TV standings mark the winner and the eliminated team', /Winner/.test(tvResult) && /Eliminated/.test(tvResult));
    await runAxe(tv, 'TV final results dialog');
    await shot(tv, 'tv-result.png');
    await tv.click('.modal [data-modal-action="0"]');
    await tv.waitForSelector('.modal', { state: 'detached' });
    check('finish: closing the dialog reveals the finished board with all 10 rooms', (await tv.locator('#board .room').count()) === 10);
    await runAxe(tv, 'TV finished board');
    await shot(tv, 'tv-finished-board.png');
    await tv.click('#game-top [data-action="open-result"]');
    await tv.waitForSelector('.modal .result-table');
    await tv.click('.modal [data-modal-action="1"]');
    await tv.waitForSelector('[data-screen="menu"]:not([hidden])', { timeout: 10000 });
    check('finish: "Back to menu" returns the TV to the menu', await tv.locator('#btn-new-game').isVisible());

    // Review mode on a phone.
    await phones[1].page.click('[data-action="review-game"]');
    await phones[1].page.waitForSelector('[data-cscreen="game"]:not([hidden])', { timeout: 8000 });
    const reviewText = await phones[1].page.textContent('#panel-turn');
    check('finish: review mode shows the closed-case notice and the rescue result', /The case is closed/.test(reviewText) && /Rescue successful!/.test(reviewText), short(reviewText, 220));
    await shot(phones[1].page, 'controller-review-turn.png', { fullPage: true });
    await phones[1].page.click('#tab-notes');
    await shot(phones[1].page, 'controller-review-notes.png', { fullPage: true });
    await runAxe(phones[1].page, 'controller review notebook (finished game)');
    await phones[1].page.click('#tab-turn');
    await phones[1].page.waitForSelector('#panel-turn [data-action="show-results"]');
    await phones[1].page.click('#panel-turn [data-action="show-results"]');
    await phones[1].page.waitForSelector('[data-cscreen="finished"]:not([hidden])');
    check('finish: "Back to final results" returns to the standings', /Case closed!/.test(await phones[1].page.textContent('#finished-title')));

    // =======================================================================
    section('11. Proven answers: notebook shortcut and triple picker');
    // =======================================================================
    const rec2 = await app.service.createGame({ teamCount: 6, humanCount: 1, diceCount: 1, disappearanceMode: 'single', redistribution: true }, { baseUrl: base });
    await app.service.hostStart(rec2.game.id, rec2.hostToken);
    const g2 = rec2.game;
    const sol2 = g2.solution[0];
    const human2 = g2.teams[0];
    // Give the only human team every non-solution card, so its own notes prove the triple.
    human2.cards = [];
    for (const c of g2.castIds) {
      if (c !== sol2.missing) human2.cards.push(`missing:${c}`);
      if (c !== sol2.culprit) human2.cards.push(`responsible:${c}`);
    }
    for (const r of ROOMS) if (r.id !== sol2.room) human2.cards.push(`room:${r.id}`);
    app.service.commit(g2.id);
    const k2 = deriveKnowledge(g2, human2);
    check('proven answers: seeded team proves exactly one triple', k2.certainTriples.length === 1 && k2.certainTriples[0].missing === sol2.missing && k2.certainTriples[0].room === sol2.room && k2.certainTriples[0].culprit === sol2.culprit, JSON.stringify(k2.certainTriples));
    const ph2 = await opened({ name: 'phone-proven', viewport: { width: 390, height: 844 }, mobile: true, dsf: 2 });
    await ph2.page.goto(`${base}/clue-and-seek/controller.html#join=${rec2.teamTokens[human2.id]}`, { waitUntil: 'domcontentloaded' });
    await ph2.page.waitForSelector('[data-cscreen="game"]:not([hidden])', { timeout: 12000 });
    await ph2.page.waitForSelector('#panel-turn [data-action="roll"]');
    await ph2.page.click('#tab-notes');
    await ph2.page.waitForSelector('#panel-notes [data-action="accuse-triple"]');
    const nb = await ph2.page.textContent('#panel-notes');
    check('notebook: proven triple is shown with an "Accuse this now" shortcut', /Proven answer/.test(nb) && nb.includes(CAST_BY_ID[sol2.missing].name) && nb.includes(ROOM_BY_ID[sol2.room].name) && nb.includes(CAST_BY_ID[sol2.culprit].name), short(nb, 220));
    await shot(ph2.page, 'controller-notes-proven.png', { fullPage: true });
    await runAxe(ph2.page, 'controller notebook with a proven answer');
    await ph2.page.click('#tab-turn');
    await ph2.page.click('#panel-turn [data-action="accuse"]');
    await ph2.page.waitForSelector('.wizard-modal [data-wiz="triple"]');
    check('accusation: with a proven answer the wizard opens on the triple picker', /Proven by your notes/.test(await ph2.page.textContent('.wizard-modal')) && (await ph2.page.locator('.wizard-modal [data-wiz="triple"]').count()) === 1);
    await shot(ph2.page, 'controller-accuse-proven.png');
    await runAxe(ph2.page, 'controller accusation wizard (proven picker)');
    await ph2.page.click('.wizard-modal [data-wiz="triple"]');
    await ph2.page.waitForSelector('.wizard-modal [data-wiz="confirm-rescue"]');
    const pickSummary = await ph2.page.textContent('.wizard-modal .wiz-summary');
    check('accusation: picking a proven triple fills the confirmation with the right answer', pickSummary.includes(CAST_BY_ID[sol2.missing].name) && pickSummary.includes(ROOM_BY_ID[sol2.room].name) && pickSummary.includes(CAST_BY_ID[sol2.culprit].name), short(pickSummary));
    await ph2.page.click('.wizard-modal [data-wiz="back"]');
    await ph2.page.waitForSelector('.wizard-modal [data-wiz="triple"]');
    check('accusation: "Back" from the confirmation returns to the proven-answers picker', (await ph2.page.locator('.wizard-modal [data-wiz="triple"]').count()) === 1);
    await ph2.page.click('.wizard-modal [data-wiz="triple"]');
    await ph2.page.waitForSelector('.wizard-modal [data-wiz="confirm-rescue"]');
    await ph2.page.click('.wizard-modal [data-wiz="confirm-rescue"]');
    await waitUntil(() => g2.status === 'finished', { timeout: 12000, label: 'proven-answer game finishes' });
    check('proven answers: the proven accusation wins the game', g2.result.reason === 'all-solved' && g2.result.winningTeamIds.length === 1 && g2.result.winningTeamIds[0] === human2.id && human2.rescueCount === 1);
    await ph2.page.waitForSelector('[data-cscreen="finished"]:not([hidden])', { timeout: 10000 });
    check('proven answers: controller shows the finished screen', /Case closed!/.test(await ph2.page.textContent('#finished-title')));
    await shot(ph2.page, 'controller-finished-proven.png', { fullPage: true });
  } catch (err) {
    failed += 1;
    checks.push({ name: 'unexpected error', ok: false, detail: err && err.stack ? err.stack : String(err) });
    log(`\n[FATAL] ${err && err.stack ? err.stack : err}`);
  } finally {
    try { await browser.close(); } catch { /* ignore */ }
    try { await app.close(); } catch { /* ignore */ }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  // ---- final tallies ----
  const realPageErrors = pageErrors.filter((e) => !/WebSocket|Failed to fetch|Load failed/i.test(e));
  check('no uncaught page errors in any browser page', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  const unexpectedConsole = consoleErrors.filter((e) => !/WebSocket|websocket|ERR_CONNECTION|Failed to load resource.*\/(ws)?\b/i.test(e.text));
  check('no unexpected console errors in any browser page', unexpectedConsole.length === 0, unexpectedConsole.slice(0, 3).map((e) => `${e.name}: ${e.text}`).join(' | '));
  if (realPageErrors.length) info(`page errors: ${realPageErrors.join(' | ')}`);

  section('Summary');
  const passed = checks.filter((c) => c.ok).length;
  const axeViolations = axeRuns.reduce((a, r) => a + r.violations.length, 0);
  log(`checks: ${passed}/${checks.length} passed · axe runs: ${axeRuns.length} (violations: ${axeViolations}) · screenshots: ${shots.length}`);
  if (failed) {
    log(`FAILED checks (${checks.filter((c) => !c.ok).length}):`);
    for (const c of checks.filter((x) => !x.ok)) log(`  - ${c.name}${c.detail ? ` -- ${short(c.detail, 300)}` : ''}`);
  }
  const summary = {
    when: new Date().toISOString(), base, edge: EDGE, checks, axe: axeRuns, shots, consoleErrors, pageErrors,
    passed, total: checks.length, failed: checks.filter((c) => !c.ok).length,
  };
  try { fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2)); } catch { /* ignore */ }
  log(failed ? `\nE2E FAILED (${failed} failing check${failed === 1 ? '' : 's'})` : '\nE2E PASSED');
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => { console.error('E2E crashed:', err); process.exitCode = 1; });
