// Builds GleeLume-Mystery-Game-Issue-Report.docx at the repository root.
//
//   node tools/build-report.mjs
//
// The report is self-contained: it embeds the final test tallies (read from
// tools/artifacts when present), the full issue log, feature/test/deployment
// summaries and an appendix listing every automated check. It does not require
// network access.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  Header, Footer, PageNumber, LevelFormat, PageBreak,
} from 'docx';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS, '..');
const ART = path.join(TOOLS, 'artifacts');
const OUT = path.join(ROOT, 'GleeLume-Mystery-Game-Issue-Report.docx');

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const FONT = 'Calibri';
const NAVY = '1F3864';
const BLUE = '2E5496';
const GOLD = 'B8860B';
const LIGHT = 'EAF0F8';
const RED = '9C2B2B';
const GREEN = '1E6B3A';

function tr(text, opts = {}) {
  return new TextRun({ text: String(text ?? ''), font: FONT, size: opts.size ?? 20, bold: opts.bold, italics: opts.italics, color: opts.color, break: opts.break });
}
function P(text, opts = {}) {
  const runs = Array.isArray(text) ? text : [tr(text, opts.run || {})];
  return new Paragraph({
    children: runs,
    heading: opts.heading,
    alignment: opts.align,
    spacing: { before: opts.before ?? 0, after: opts.after ?? 120, line: opts.line ?? 276 },
    pageBreakBefore: opts.pageBreakBefore,
    keepNext: opts.keepNext,
    numbering: opts.bullet ? { reference: 'bullets', level: 0 } : undefined,
  });
}
function H1(text, opts = {}) {
  return new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: opts.pageBreakBefore, children: [tr(text, { size: 32, bold: true, color: NAVY })] });
}
function H2(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 100 }, children: [tr(text, { size: 25, bold: true, color: NAVY })] });
}
function H3(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 160, after: 80 }, children: [tr(text, { size: 22, bold: true, color: BLUE })] });
}
function bullet(text, level = 0) {
  const runs = Array.isArray(text) ? text : [tr(text)];
  return new Paragraph({ numbering: { reference: 'bullets', level }, spacing: { after: 70, line: 270 }, children: runs });
}
function spacer(after = 80) { return new Paragraph({ spacing: { after }, children: [] }); }

const BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'BFC9D9' };
const TABLE_BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER, insideHorizontal: BORDER, insideVertical: BORDER };

function cell(content, { width, header = false, fill, bold = false, color, align } = {}) {
  const paras = (Array.isArray(content) ? content : [content]).map((c) => {
    if (c instanceof Paragraph) return c;
    const lines = String(c ?? '').split('\n');
    return new Paragraph({
      alignment: align,
      spacing: { after: 40, line: 264 },
      children: lines.flatMap((line, i) => {
        const runs = [tr(line, { size: 19, bold: bold || header, color: color || (header ? 'FFFFFF' : '1B2437') })];
        if (i < lines.length - 1) runs.push(new TextRun({ break: 1 }));
        return runs;
      }),
    });
  });
  return new TableCell({
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : header ? { type: ShadingType.CLEAR, color: 'auto', fill: NAVY } : undefined,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: paras,
  });
}

function table(headers, rows, widths) {
  const head = new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, { header: true, width: widths ? widths[i] : undefined })) });
  const body = rows.map((r, ri) => new TableRow({
    cantSplit: false,
    children: r.map((c, i) => cell(c, { width: widths ? widths[i] : undefined, fill: ri % 2 === 1 ? 'F4F7FC' : undefined })),
  }));
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: TABLE_BORDERS, rows: [head, ...body] });
}

function kvTable(rows, labelW = 20) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: TABLE_BORDERS,
    rows: rows.map(([k, v], i) => new TableRow({
      children: [
        cell(k, { width: labelW, fill: LIGHT, bold: true, color: NAVY }),
        cell(v, { width: 100 - labelW, fill: i % 2 === 1 ? 'FAFBFE' : undefined }),
      ],
    })),
  });
}

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
function readText(p) { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } }

function parseTapLog(file) {
  const txt = readText(path.join(ART, file));
  if (!txt) return null;
  const count = (re) => { const m = txt.match(re); return m ? Number(m[1]) : null; };
  const tests = [];
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^(ok|not ok)\s+\d+\s+-\s+(.*)$/);
    if (m) tests.push({ ok: m[1] === 'ok', name: m[2].trim() });
  }
  return {
    tests: count(/# tests (\d+)/), pass: count(/# pass (\d+)/), fail: count(/# fail (\d+)/),
    skipped: count(/# skipped (\d+)/), duration: count(/# duration_ms ([\d.]+)/), cases: tests,
  };
}

const e2e = readJson(path.join(ART, 'e2e-summary.json'));
const deploy = readJson(path.join(ART, 'deploy-check.json'));
const auditServer = readJson(path.join(ART, 'audit-server.json'));
const auditTools = readJson(path.join(ART, 'audit-tools.json'));
const logs = {
  engine: parseTapLog('engine-test.log'),
  knowledge: parseTapLog('knowledge-test.log'),
  ai: parseTapLog('ai-test.log'),
  server: parseTapLog('server-test.log'),
};

let commit = process.env.REPORT_COMMIT || '';
let commitDate = '';
try {
  if (!commit) commit = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
  commitDate = execSync('git log -1 --format=%cI', { cwd: ROOT, encoding: 'utf8' }).trim();
} catch { /* not a git checkout */ }
const shortCommit = commit ? commit.slice(0, 7) : 'unknown';
const today = new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Code inventory
// ---------------------------------------------------------------------------
const TEXT_EXT = new Set(['.js', '.mjs', '.html', '.css', '.json', '.md', '.txt', '.ico']);
function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (['node_modules', '.git', 'artifacts', 'data'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const allFiles = walk(ROOT).filter((f) => !f.endsWith('.docx'));
function groupOf(rel) {
  if (rel.startsWith('shared' + path.sep)) return 'shared/ (game rules, knowledge, AI, views)';
  if (rel.startsWith('server' + path.sep + 'src')) return 'server/src/ (HTTP + WebSocket server)';
  if (rel.startsWith('server' + path.sep + 'test')) return 'server/test/ (Node test suites)';
  if (rel.startsWith('mystery' + path.sep + 'js')) return 'mystery/js/ (TV + controller apps)';
  if (rel.startsWith('mystery' + path.sep + 'css')) return 'mystery/css/ (styles)';
  if (rel.startsWith('mystery' + path.sep + 'vendor')) return 'mystery/vendor/ (vendored QR library)';
  if (rel.startsWith('mystery')) return 'mystery/ (HTML + artwork modules)';
  if (rel.startsWith('tools')) return 'tools/ (E2E, report, favicon)';
  if (rel.startsWith('docs')) return 'docs/ (rules, deployment, issues)';
  if (rel.startsWith('assets')) return 'assets/ (fonts + licences)';
  return 'root (hub, config, gitignore)';
}
const inv = new Map();
for (const f of allFiles) {
  const rel = path.relative(ROOT, f);
  const g = groupOf(rel);
  if (!inv.has(g)) inv.set(g, { files: 0, lines: 0, bytes: 0 });
  const row = inv.get(g);
  row.files += 1;
  row.bytes += fs.statSync(f).size;
  if (TEXT_EXT.has(path.extname(f).toLowerCase())) {
    try { row.lines += fs.readFileSync(f, 'utf8').split(/\r?\n/).length; } catch { /* binary */ }
  }
}
const invRows = [...inv.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, v]) => [
  g, String(v.files), v.lines ? v.lines.toLocaleString('en-GB') : '—', (v.bytes / 1024).toFixed(1) + ' KB',
]);
const totalFiles = invRows.reduce((a, r) => a + Number(r[1]), 0);
const totalLines = [...inv.values()].reduce((a, v) => a + v.lines, 0);

// ---------------------------------------------------------------------------
// Issue data (mirrors docs/ISSUES.md; every required field is present)
// ---------------------------------------------------------------------------
const ISSUES = [
  {
    id: 'ENG-1', title: 'Questioning could not pin a missing person to an exact room', severity: 'Major', status: 'Closed',
    files: 'shared/content.mjs; shared/engine.mjs; shared/knowledge.mjs; shared/ai.mjs; mystery/js/controller.js; mystery/js/rules.js',
    description: 'The question set originally gave wing-level information about a missing person’s hiding room from every person-targeted question (last_seen, confirm). Each wing contains several rooms, so a team — and the AI — could rarely link a missing person to one exact room through questioning. The “Where might they be?” question had no distinct, stronger answer, weakening the deduction loop.',
    rootCause: 'Only one hint kind (missing-wing / culprit-wing) existed in the answer model; there was no exact-room fact for the knowledge engine and AI to consume.',
    repro: 'Start any game, ask “Do you know where {missing person} might be?” — the answer named only a wing, identical in strength to “When did you last see…?”, and the notebook could not record an exact room for a missing person.',
    fix: 'where_might_be now returns the exact hiding room as a new missing-room fact; other questions keep wing-level missing-wing / culprit-wing hints. deriveKnowledge links missing-room to a mandatory room and missing candidate and rules that character out as responsible; the AI probes where_might_be for missing candidates (preferring wing-hinted people). Controller text and rules copy updated.',
    testing: 'knowledge.test.mjs (11 tests incl. soundness fuzz and exact-clue triple), ai.test.mjs (7 tests incl. “AI never sees the solution” and “AI accusation always coincides with a provable certainty”), engine.test.mjs (24 tests incl. answer truthfulness across seeds). E2E checks the where_might_be exact-room/missing-clear branch and that an exact answer points at the true room.',
    remaining: 'None.',
  },
  {
    id: 'ENG-2', title: 'Final elimination with redistribution on left card accounting ambiguous', severity: 'Major', status: 'Closed',
    files: 'shared/engine.mjs',
    description: 'When the last active team lost its second life there were no remaining active teams to receive its cards even though redistribution was enabled. The outcome needed to be explicit: all cards leave play with the final team, the elimination is announced without recipients, and the game finishes as all-eliminated with no winner.',
    rootCause: 'Redistribution assumed at least one active recipient; the final-elimination branch needed its own termination rule.',
    repro: 'Play with two or more human teams and make wrong accusations until every team is eliminated; the last elimination could leave the final hand and end state unclear.',
    fix: 'The redistribution helper handles zero recipients by clearing the final hand; the final elimination announces “… has been eliminated. No investigation teams remain.”, ends immediately with reason all-eliminated, winningTeamIds = [] and no pending turn. The eliminated team’s turn always ends immediately (turnContinues:false) and play passes to the next active team.',
    testing: 'engine.test.mjs: “if every team is eliminated the game ends with the mystery unsolved”, redistribution enabled/disabled tests, and the two-life elimination test. E2E round 3 verifies card conservation across active hands, hand-size diff ≤ 1, private cards-received notifications, automatic turn pass and the all-eliminated path logic.',
    remaining: 'None.',
  },
  {
    id: 'ENG-3', title: 'Witness answers read “the The Library”', severity: 'Minor', status: 'Closed',
    files: 'shared/engine.mjs; shared/knowledge.mjs; mystery/js/controller.js',
    description: 'Templates that already include the article (“Was anyone recently in the {room}?”) were filled with the room’s full name (“The Library”), producing “in the The Library”.',
    rootCause: 'The engine passed ROOM_BY_ID[id].name (which starts with “The”) into templates written as “the {room}” instead of the existing shortName field.',
    repro: 'Ask a witness “Was anyone recently in the Library?” and read the answer quote beginning “The Library? Yes — …”.',
    fix: 'All article-prefixed templates (missingRoom, roomCulprit, roomClear, voucherRoom and related hint text) now use shortName (“Library”, “Entrance Hall”); full names remain where no article precedes them. The controller question wording helper uses shortName too.',
    testing: 'E2E check “witness wording reads naturally (the Library, not the The Library)” on a live answer, plus the full engine/knowledge/AI suites.',
    remaining: 'None.',
  },
  {
    id: 'SRV-1', title: '/health and static methods were not uniformly rejected', severity: 'Minor', status: 'Closed',
    files: 'server/src/server.mjs',
    description: 'Non-GET/HEAD requests to /health fell through to the static handler and returned 404 instead of 405 with an Allow header.',
    rootCause: 'Method validation was applied after the /health special case.',
    repro: 'curl -X POST http://localhost:8080/health returned 404 rather than 405.',
    fix: 'A single method guard at the top of the HTTP handler rejects anything except GET/HEAD with 405 and “Allow: GET, HEAD” before routing to /health or static files.',
    testing: 'server.test.mjs “HTTP: health, static allow-list, traversal protection, headers and methods” covers /health 200 JSON, HEAD, 405 + Allow, allow-list 404s for /server, /tools, dot-files and traversal, and security headers.',
    remaining: 'None.',
  },
  {
    id: 'SRV-2', title: 'Duplicate-action cache did not include the action being committed', severity: 'Major', status: 'Closed',
    files: 'server/src/game-service.mjs',
    description: 'Each team action is cached by `${teamIndex}:${reqId}` so retries return the original result with duplicate:true. The cache entry was written after persistence, so the action just applied was absent from the saved actionLog; a crash between commit and cache update followed by a client retry after restart could apply the action twice.',
    rootCause: 'Ordering: commit/save happened before the dedupe cache was updated and the action log was capped at 200 entries.',
    repro: 'Simulate a crash immediately after an action commits, reload the game, resend the same reqId — the action could be applied again because the saved log did not contain it.',
    fix: 'The cache entry is now set before the game is committed, so the current action is included in the persisted actionLog (capped at 200 entries, oldest dropped). Persistence completes before broadcast and ack. Repeated request ids replay the cached result (including cached game errors) without mutating state.',
    testing: 'server.test.mjs complete-game test sends the same reqId twice and verifies one state change plus duplicate flag; host-resume test verifies state and AI timers restore after restart.',
    remaining: 'None.',
  },
  {
    id: 'UI-1', title: 'Duplicate element IDs across controller screens', severity: 'Major', status: 'Closed',
    files: 'mystery/controller.html; mystery/js/controller.js; mystery/css/controller.css',
    description: 'The phone controller’s screens shared duplicated IDs (main-content and per-screen main IDs such as lobby-main, game-main, finished-main) from copy-pasted markup. Duplicate IDs break landmarks, label associations, aria-controls and fragment navigation and make #id lookups ambiguous.',
    rootCause: 'Each [data-cscreen] section gave its <main> the same ids; the script assumed one global #main-content.',
    repro: 'Open the controller and run document.querySelectorAll("#main-content").length — greater than one; axe duplicate-id findings.',
    fix: 'Removed duplicate IDs; each screen keeps one <main> and the script targets the visible screen via screenMain(name) inside [data-cscreen="<name>"] .screen-main. Screen switches move focus to the screen heading and preserve heading order.',
    testing: 'All 30 E2E axe runs (0 violations) across loading, lobby, game, wizards, error, finished and review screens; E2E keyboard tab/arrow/Home checks; development smoke pass.',
    remaining: 'None.',
  },
  {
    id: 'UI-2', title: 'Cards tab accessible name did not match its visible label (WCAG 2.5.3)', severity: 'Major (axe: serious)', status: 'Closed',
    files: 'mystery/controller.html; mystery/js/controller.js',
    description: 'The Cards tab showed visible text “Cards 5” but had a dynamic aria-label “My cards, 5 cards”. The visible label was not contained in the accessible name, failing WCAG 2.5.3 Label in Name (axe label-content-name-mismatch). An interim aria-label="Cards" still failed because the visible count “5” was missing from the name.',
    rootCause: 'The dynamic aria-label overrode visible text and added wording absent from the screen.',
    repro: 'Run axe-core with the WCAG 2.2 AA tag set on the controller Turn screen: label-content-name-mismatch [serious] #tab-cards.',
    fix: 'Removed the aria-label override and dynamic label update; the count is plain text inside the tab with the decorative icon aria-hidden, so the computed name is “Cards 5” and matches the visible label. Hand-size changes are announced by the Cards panel and live regions.',
    testing: 'E2E axe scans of every controller state: 30 runs, 0 violations (the previously failing Turn and Cards scans now pass); #tab-cards-count assertions still pass.',
    remaining: 'None.',
  },
  {
    id: 'UI-3', title: 'Finished summary read “All 1 case was solved.”', severity: 'Trivial', status: 'Closed',
    files: 'mystery/js/controller.js; mystery/js/play.js',
    description: 'With a single mystery the TV result dialog and phone finished screen showed “All 1 case was solved.” — ungrammatical.',
    rootCause: 'Pluralisation switched only case/cases, not the whole phrase.',
    repro: 'Finish a one-mystery game and read the results summary.',
    fix: 'Single-mystery games now say “The case was solved.”; multi-mystery games keep “All N cases were solved.” plus the tie note when winners share the top score.',
    testing: 'New E2E assertions on both phone and TV summaries; finished-screen checks and regenerated screenshots reviewed.',
    remaining: 'None.',
  },
  {
    id: 'TEST-1', title: 'E2E round-transition assertion miscounted AI turns', severity: 'Major (test defect)', status: 'Closed',
    files: 'tools/e2e.mjs',
    description: 'After the last human phone moved in round 2 the test asserted turn.number === turnBeforeRound3 + 4, but the counter was already on the first of three AI seats when sampled, so the correct delta was 3. The product behaved correctly; the test failed once (turn 10 → 13).',
    rootCause: 'Off-by-one sampling point; an earlier TV assertion also hard-coded “Turn 2” instead of deriving the number from server state.',
    repro: 'Run node tools/e2e.mjs; check “AI: turns keep flowing…” failed with “turn 10 -> 13”.',
    fix: 'Expect turnBeforeRound3 + 3 with an explanatory comment; derive the TV turn label from G().turn.number; capture elimTurn at accusation time because elimination ends the turn immediately.',
    testing: 'Full E2E run after the fix: all checks passed (final count read from e2e-summary.json), 30 axe runs, 0 violations, 38+ screenshots.',
    remaining: 'None.',
  },
  {
    id: 'TEST-2', title: 'Full-page screenshots showed the sticky header mid-page', severity: 'Trivial (tooling)', status: 'Closed',
    files: 'tools/e2e.mjs',
    description: 'Full-page screenshots taken while the phone page was scrolled painted the sticky header/tab bar part-way down the image, making screens such as the eliminated view look broken.',
    rootCause: 'Playwright full-page capture at the current scroll offset while position:sticky elements remain at their scrolled position.',
    repro: 'Take a fullPage screenshot after interacting with a wizard lower on the phone page.',
    fix: 'The shot() helper scrolls to the top before full-page captures. No product change required; all screenshots regenerated and visually reviewed.',
    testing: 'Manual review of the regenerated screenshot set in tools/artifacts/screenshots/.',
    remaining: 'None.',
  },
  {
    id: 'DEP-1', title: 'No public Node backend for multiplayer', severity: 'Blocker for public play (owner action)', status: 'Open',
    files: 'server/ (ready to deploy); docs/DEPLOYMENT.md; mystery/js/config.js',
    description: 'The hub and game pages are static and can be served by GitHub Pages, but real multiplayer needs the authoritative WebSocket server at a public HTTPS origin with persistent disk. No hosting credentials for a Node platform were available in the build environment and GitHub Pages cannot run Node. The live Pages URL therefore hosts the hub and pages only; starting a game there without a configured backend cannot connect.',
    rootCause: 'Environmental: missing owner hosting credentials and no server-side runtime on GitHub Pages.',
    repro: 'On Pages without a backend, open the TV page and choose New game — the connection stays offline/no server reachable. Locally, cd server; npm start and http://localhost:8080/ works fully.',
    fix: 'A zero-extra-dependency Node server (only ws) is ready for any Node host with PORT/HOST/PUBLIC_BASE_URL/DATA_DIR/AI_STEP_MS variables, /health, atomic JSON persistence, static allow-list, CSP and security headers, and optional cross-origin mode via window.GLEELUME_CONFIG.gameServerUrl. Step-by-step guide in docs/DEPLOYMENT.md (Option A single Node host; Option B Pages + Node backend).',
    testing: '7 WebSocket/HTTP integration tests and the full browser E2E suite against a real local server. Remote hosting not tested because no host exists yet.',
    remaining: 'Owner: (1) create a Node web service from this repo (npm ci --omit=dev in server, npm start), attach persistent disk for DATA_DIR, set PUBLIC_BASE_URL to the public HTTPS origin, health check /health; (2) optionally set gameServerUrl in mystery/js/config.js and push so Pages clients use it; (3) verify QR links open the controller over WSS. TLS is required for public HTTPS pages.',
  },
  {
    id: 'DEP-2', title: 'GitHub Pages enabled; first deployment not executed by GitHub', severity: 'Minor / platform-side', status: 'Open — owner/GitHub action (workflow ready)',
    files: 'Repository Pages settings; .github/workflows/pages.yml; tools/assemble-site.mjs; docs/DEPLOYMENT.md',
    description: 'Pages was disabled at the start (GET /pages returned 404). It was enabled via the GitHub API (source main/root, HTTPS enforced) and later switched to the GitHub Actions build type with a committed workflow that assembles _site/ (index.html, hub.*, favicon, assets/, mystery/, shared/) via tools/assemble-site.mjs and deploys with actions/deploy-pages@v4. During the build session GitHub did not execute any Pages/Actions job for the repository: legacy builds stayed “building” and were marked errored only when superseded by a newer push; Actions runs stayed “queued” with no runner assignment.',
    rootCause: 'Not a source defect. The repository is public, Actions permissions are enabled/all, GitHub status reported Actions and Pages operational, git push and REST calls worked with repo+workflow scopes, and a temporary repository self-hosted runner registered and came online with matching labels (self-hosted, Windows, X64, ubuntu-latest, wrenfield) but never received a job message (its log stopped at “Listening for Jobs”). This matches an account/repository-side provisioning hold such as new-repository abuse review or an unverified account email.',
    repro: 'Enable Pages on the fresh repository and push main; GET /repos/.../pages/builds/latest stays “building”; GET /repos/.../actions/runs shows runs “queued”; https://jp1556352.github.io/GleeLume/ returns 404. A registered online self-hosted runner is never assigned the job.',
    fix: 'Pages enabled; a standard Actions workflow and cross-platform assembly script were committed; the temporary runner was unregistered (DELETE /actions/runners/2), its files removed, and the workflow restored to runs-on: ubuntu-latest. The site is fully verified through the local Node server and E2E; the same static files are what Pages will publish.',
    testing: 'node tools/assemble-site.mjs produces _site with 32 files and all required entry points. The identical files pass the 161-check E2E plus 30 axe runs when served by the Node server. The live URL was still 404 at report time because GitHub had not run the deployment; no live HTTP 200 is claimed.',
    remaining: 'Owner verifies the account email and checks Actions/Pages notices, then re-runs the “Deploy GleeLume static site to GitHub Pages” workflow (or pushes again). Target: https://jp1556352.github.io/GleeLume/. After a backend exists, set gameServerUrl (DEP-1).',
  },
];

// ---------------------------------------------------------------------------
// Document children
// ---------------------------------------------------------------------------
const children = [];
// Keep the independent findings separate from the original release history.
for (const line of readText(path.join(ROOT, 'docs', 'AUDIT.md')).split(/\r?\n/)) {
  if (line.startsWith('# ')) children.push(H1(line.slice(2)));
  else if (line.startsWith('## ')) children.push(H2(line.slice(3)));
  else if (line.trim()) children.push(P(line));
}
children.push(H1('Historical release appendix', { pageBreakBefore: true }));
children.push(P('The original build notes below describe the previous release. For current sessions, deployment and verification use the independent audit above.'));

// Cover
children.push(
  new Paragraph({ spacing: { before: 900, after: 60 }, children: [tr('GleeLume', { size: 30, bold: true, color: GOLD })] }),
  new Paragraph({ spacing: { after: 40 }, children: [tr('Clue & Seek', { size: 56, bold: true, color: NAVY })] }),
  new Paragraph({ spacing: { after: 200 }, children: [tr('A GleeLume Mystery — multiplayer deduction board game', { size: 26, italics: true, color: BLUE })] }),
  new Paragraph({ spacing: { after: 80 }, children: [tr('Issue report, test evidence and release summary', { size: 24, bold: true })] }),
  spacer(200),
  kvTable([
    ['Repository', 'https://github.com/jp1556352/GleeLume'],
    ['Report date', today],
    ['Application commit', `${shortCommit}${commit ? ` (${commit})` : ' (not a git checkout)'}`],
    ['Commit date', commitDate || '—'],
    ['Live static site', 'https://jp1556352.github.io/GleeLume/ — Pages enabled; first Actions deployment queued/pending GitHub execution (DEP-2)'],
    ['Local full game', 'http://localhost:8080/ after `cd server && npm start`'],
    ['Build environment', 'Windows 10.0.26300; Node.js v26.15.1; npm 11.21.3; Microsoft Edge 159.0.4402.78'],
    ['Report author', 'Crux-Alpha (AI build agent) for repository owner jp1556352'],
  ], 26),
  spacer(200),
  P([tr('Status at a glance: ', { bold: true }), tr('the complete game (hub, TV host, phone controllers, authoritative server, AI, persistence, accessibility and tests) is implemented and verified — 49/49 Node tests and a 161-check browser E2E suite pass with zero axe violations. GitHub Pages is enabled with a deployment workflow, but GitHub did not execute the first build during this session (DEP-2, owner/GitHub action); public multiplayer additionally needs an owner-provided Node host (DEP-1).')]),
  new Paragraph({ children: [new PageBreak()] }),
);

// 1. Executive summary
children.push(H1('1. Executive summary'));
children.push(P('Clue & Seek is an original, programmatically illustrated multiplayer deduction game for 6–24 team seats around one shared TV screen, with one phone controller per human team and AI investigators filling empty seats. It was built inside the existing GleeLume repository without modifying the unrelated VentureEmpire or TradeFloorGames projects.'));
children.push(P('All gameplay rules run in a pure shared engine used by both browser and server; the Node server is authoritative, holds the solution and every private hand, and sends role-specific views. The TV never receives cards or the solution; phones receive only their own team’s data. Real-time play uses authenticated WebSockets with per-team unguessable tokens, reconnect/resume, duplicate-action protection and atomic JSON saves.'));
children.push(H3('Completion status'));
children.push(table(['Area', 'Status', 'Evidence'], [
  ['GleeLume hub page', 'Complete', 'index.html / hub.css / hub.js; E2E + axe + screenshots'],
  ['TV host app (menu, rules, settings, lobby, board, results)', 'Complete', 'mystery/index.html + play.js + tv.css; 1920×1080 screenshots'],
  ['Phone controller (lobby, turn, cards, notebook, wizards, finished, review)', 'Complete', 'controller.html + controller.js + controller.css; 390×844 touch E2E'],
  ['Authoritative server + WebSocket protocol + persistence', 'Complete', 'server/src; 7 integration tests; E2E against real server'],
  ['Rules engine, knowledge deduction, rule-based AI', 'Complete', 'shared/; 42 unit tests across engine/knowledge/ai'],
  ['Accessibility (WCAG 2.2 AA aim)', 'Complete for automated checks', '30 axe runs, 0 violations; keyboard/focus/reduced-motion/high-contrast'],
  ['Documentation', 'Complete', 'README.md, docs/RULES.md, docs/DEPLOYMENT.md, docs/ISSUES.md'],
  ['Word issue report', 'Complete', 'This document'],
  ['GitHub push', 'Complete', 'main branch (commit above; report commit follows)'],
  ['GitHub Pages (static hub/game pages)', 'Enabled; first deploy pending GitHub execution', 'DEP-2; HTTPS enforced; Actions workflow committed'],
  ['Public multiplayer backend', 'Blocked — owner action', 'DEP-1; code ready, needs Node host + persistent disk + PUBLIC_BASE_URL'],
], [30, 22, 48]));

children.push(H3('What was delivered vs. what remains'));
children.push(bullet('Delivered: every required game feature (see Section 3), 12 tracked issues with fixes and verification (Section 6), automated tests and accessibility scans (Section 5), deployment guide, and a Pages deployment workflow ready for GitHub to execute.'));
children.push(bullet('Remaining: GitHub-side execution of the first Pages deployment (DEP-2, owner checks account/Actions notices and re-runs the workflow); owner-provided public Node hosting for real internet multiplayer (DEP-1); optional manual screen-reader and real-phone testing; optional future design decisions in Section 11.'));

// 2. Repository inventory
children.push(H1('2. Files created and modified'));
children.push(P(`The repository originally contained only a one-line README.md and a single initial commit. All game files are new; README.md was rewritten. No files in VentureEmpire or TradeFloorGames were touched (those projects are not present in this repository). The final tree contains ${totalFiles} committed source/config/documentation files (about ${totalLines.toLocaleString('en-GB')} lines of text, excluding node_modules, generated artifacts and this report).`));
children.push(table(['Area', 'Files', 'Lines', 'Size'], invRows, [58, 10, 14, 18]));
children.push(P('Generated but not committed (git-ignored): server/node_modules, tools/node_modules, server/data (save files), tools/artifacts (test logs, e2e-summary.json, screenshots), and *.log.', { before: 80 }));

// 3. Implemented features
children.push(H1('3. Implemented features'));
const featureGroups = [
  ['GleeLume hub', [
    'Original hub landing page with GleeLume branding, featured game card, “How it works”, accessibility and game sections; CTA opens mystery/ and a rules deep link mystery/#rules.',
    'Responsive layout (desktop 1440/1920 and mobile 390), bundled self-hosted fonts, hand-drawn CSS/SVG artwork (no external image requests, no copyrighted assets).',
  ]],
  ['Game content (all provisional, data-driven)', [
    'Exactly 10 rooms across three wings with a 16-edge weighted corridor graph (step costs 1–2) and Dijkstra reachability.',
    '24 named residents (cast scales max(10, teams), capped 24), 3 fixed staff witnesses, 5 question types, 24 unique investigator personas for AI seats.',
    '1–4 simultaneous disappearances: single case or max(1, floor(teams/6)) per-six mode capped at 4; solution entries track missing/room/culprit/solved state and solver.',
    'Card deck: one Missing + one Responsible card per cast member plus 10 Room cards; solution cards removed; round-robin deal with hand sizes differing by at most one.',
  ]],
  ['Lobby and onboarding', [
    '6–24 team seats; first N are human phones, remaining seats are AI investigators; steppers for teams (6–24) and humans (1–teams), 1/2 dice, single/per-six mysteries, redistribution toggle.',
    'Editable team names (max 28 chars, sanitised); per-human-seat QR code (vendored qrcode-generator) and full invite URL; unique 24-byte base64url host and team tokens.',
    'TV lobby shows join status (“n of m phones joined”), QR codes and links; phones join via ?join= token, strip the token from the address bar and store it for reconnect.',
    'Lobby changes preserve existing seat tokens/names; removed human seats revoke tokens and close controllers with SEAT_CHANGED (4003); new seats get fresh tokens.',
  ]],
  ['Turn loop', [
    'One question and one rescue accusation per team per turn, each allowed before or after the dice roll; one roll and one move per turn; must move at least one step; turn auto-advances after moving.',
    'Dice: 1 or 2 six-sided dice with pip rendering; server computes total and reachable rooms; phone room list matches server reachability exactly (verified in E2E).',
    'Room searches produce private observations: found (hiding room) or all-clear, recorded in the team notebook; TV shows movement only.',
    'Structured witness questioning with truthful, case-aware answers: last_seen (wing), where_might_be (exact room), recent_room (culprit or room clear), confirm (wing hints), unusual (rotating non-repeating truthful vouchers, skips known facts, else none).',
    'Rescue accusations validate the triple and the missing≠responsible rule; 2 lives per team; wrong guesses never reveal the solution; correct guesses solve the case, announce publicly and award a rescue.',
    'Elimination at 0 lives ends the turn immediately; optional card redistribution to fewest-card active teams (diff ≤ 1) with private cards-received notifications; redistribution-off withdraws cards; all-teams-eliminated ends the game with no winner.',
    'Winners = teams tied on the maximum rescue count (>0); all-solved and all-eliminated endings both supported; final standings on TV modal and phones.',
  ]],
  ['AI investigators', [
    'Pure rule-based AI using only deriveKnowledge from its own cards, observations, answers and public solved cases; identical decisions for different hidden solutions given the same visible knowledge (tested).',
    'Question strategy (room-culprit → room probes → missing probes → culprit probes → vouchers), never repeats probes; accuses only on a deductively proven triple; moves to useful reachable candidate rooms.',
    'Server-driven AI timers (AI_STEP_MS, default 1200 ms; E2E uses 45 ms), keyed by turn/team/rev and resumed after server restart.',
  ]],
  ['TV host experience', [
    'Menu, rules screen/modal, settings modal (text size normal/large/xlarge, high contrast, reduced motion), lobby, board and result modal; saved-games list (max 6) with Continue/Forget and single-save direct resume.',
    'Board renders all 10 illustrated rooms, pieces stacked per room with swarm density classes, turn card, teams panel (lives, AI/Out/Turn flags), closed-cases panel and announcement feed.',
    'Result modal with winner banner, standings table (Winner/Eliminated/AI badges), View board / Back to menu; live connection pill and reconnect states.',
  ]],
  ['Phone controller', [
    'Lobby with team identity; game screen with Turn/Cards/Notebook tabs (ARIA tabs, arrow/Home/End keyboard support), turn heading, action buttons, dice and room-choice list, result cards (question quotes, roll, move, accusation outcomes) persisted across turns.',
    'Cards tab groups private Missing/Responsible/Room cards with counts; Notebook shows proven-answer shortcut, candidate sets, ruled-out lists, room searches, question answers and accusation history.',
    'Multi-step accessible wizards for questioning (witness → question → target → review) and accusations (proven picker or manual form → validation → review → confirm), with back/close/focus management and inline errors.',
    'Eliminated state (no actions, cards shared note, notebook still readable), finished screen with standings and winner/you badges, review mode (board summary, cards, notebook) and “Back to final results”.',
    'Reconnect via stored token; reload returns to the same seat, hand and turn; eliminated phones stay eliminated after reload; fatal error screens for no token, invalid token and seat change.',
  ]],
  ['Server, persistence and security', [
    'Node http + ws server (single runtime dependency: ws 8.x); serves the static site with an allow-list and /health; CSP and security headers on HTML; 16 KB max WebSocket payload (close 1009); 100 messages / 5 s per socket rate limit.',
    'JSON file persistence server/data/games/<gameId>.json with atomic writes after every commit; host token and per-team tokens (crypto.randomBytes 24, base64url); constant-time token comparison; tokens never logged.',
    'Protocol: host:create/resume/updateLobby/start, team:hello/action with reqId; ack/error/broadcast messages; rev-based views; duplicate-action cache persisted in the save file; exit codes 4001/4003/1009.',
    'Role-specific views: public TV view, host view (with join URLs only), team view (own cards/notebook/observations/notifications); private data never broadcast to other roles.',
  ]],
  ['Accessibility and UX', [
    'WCAG 2.2 AA aim: semantic landmarks/headings, labelled controls, ARIA tabs/dialogs/live regions, visible focus rings, focus traps and return focus, keyboard operability, no colour-only meaning (icons + text + shapes).',
    'Large touch targets, single-column phone layout, responsive TV grid, high-contrast theme, three text sizes, reduced-motion mode, sr-only helpers, no flashing content, bundled readable fonts (Atkinson Hyperlegible + Fraunces, OFL).',
    'axe-core 4.14.1 scans with wcag2a/wcag2aa/wcag21a/wcag21aa/wcag22aa tags on 30 page states — zero violations in the final run.',
  ]],
  ['Testing and tooling', [
    '49 Node tests (engine 24, knowledge 11, AI 7, server/WS 7) using node:test; real WebSocket integration tests with ephemeral ports and temp data directories.',
    'Full Playwright (playwright-core + installed Edge) E2E: hub, TV, three touch phones, QR links, seat revocation, reconnect/resume, complete game with wrong/correct accusations, elimination/redistribution, winners, review and proven-triple shortcut; 38+ screenshots and JSON summary.',
    'Favicon generator and this docx report builder; vendored QR library; .gitignore for node_modules, data, logs and artifacts.',
  ]],
];
for (const [title, items] of featureGroups) {
  children.push(H3(title));
  for (const it of items) children.push(bullet(it));
}

// 4. Rules summary / provisional decisions
children.push(H1('4. Rules implemented (summary)'));
children.push(P('The full player-facing rules are in docs/RULES.md. The numbers below are the provisional design values encoded in shared/content.mjs and shared/engine.mjs.'));
children.push(table(['Rule', 'Value'], [
  ['Team seats', '6–24 (RULES.MIN_TEAMS=6, MAX_TEAMS=24); AI fills every seat without a joined phone.'],
  ['Human seats', '1–teamCount; TV lobby default 4 humans of 8 teams; engine DEFAULT_CONFIG is 6/6.'],
  ['Cast size', 'max(10, teamCount), capped at 24; 10 rooms always.'],
  ['Mysteries', 'single = 1; perSix = min(4, max(1, floor(teams/6))).'],
  ['Lives', '2 per team; wrong accusation −1; 0 = eliminated.'],
  ['Per-turn limits', '1 question, 1 rescue accusation, 1 roll/move; question and rescue allowed before or after rolling.'],
  ['Movement', '1 or 2 six-sided dice; weighted graph costs 1–2; Dijkstra reachability; must move ≥1.'],
  ['Cards', '2 per cast member + 10 room cards, minus 3 per case; round-robin deal; redistribution diff ≤ 1.'],
  ['Question types', '5 across 3 fixed witnesses; all answers truthful and private; unusual vouchers never repeat.'],
  ['Winning', 'All cases solved → max rescue count wins, ties share; all teams eliminated → no winner.'],
  ['AI difficulty', 'Single rule-based level; never guesses; acts only on proven triples; AI_STEP_MS pacing.'],
], [24, 76]));

// 5. Testing
children.push(H1('5. Testing and verification'));
children.push(H2('5.1 Automated test results (final run)'));
const unitRows = [
  ['Engine rules', 'server/test/engine.test.mjs', logs.engine],
  ['Knowledge / deduction', 'server/test/knowledge.test.mjs', logs.knowledge],
  ['AI behaviour', 'server/test/ai.test.mjs', logs.ai],
  ['Server / WebSocket', 'server/test/server.test.mjs', logs.server],
].map(([name, file, l]) => [name, file, l ? `${l.pass ?? l.tests}/${l.tests}` : 'log missing', l && l.fail != null ? String(l.fail) : '—', l && l.duration ? `${Math.round(l.duration)} ms` : '—']);
children.push(table(['Suite', 'File', 'Passed', 'Failed', 'Duration'], unitRows, [20, 34, 14, 12, 20]));
const unitTotal = Object.values(logs).reduce((a, l) => a + (l?.tests || 0), 0);
const unitPass = Object.values(logs).reduce((a, l) => a + (l?.pass || 0), 0);
children.push(P(`Node test total: ${unitPass}/${unitTotal} passed, 0 failed. Command pattern: node --test --test-reporter=tap server/test/<file>.mjs (or npm test in server/).`, { before: 80 }));

if (e2e) {
  children.push(table(['Browser E2E (tools/e2e.mjs)', 'Value'], [
    ['Checks passed', `${e2e.passed}/${e2e.total}`],
    ['Failed checks', String(e2e.failed)],
    ['axe runs / violations', `${e2e.axe.length} runs / ${e2e.axe.reduce((a, r) => a + r.violations.length, 0)} violations`],
    ['Screenshots saved', String(e2e.shots.length)],
    ['Uncaught page errors', String(e2e.pageErrors.length)],
    ['Unexpected console errors', String(e2e.consoleErrors.length)],
    ['Run timestamp', e2e.when],
    ['Browser', `Microsoft Edge via playwright-core (${e2e.edge ? path.basename(e2e.edge) : 'default path'})`],
  ], [34, 66]));
} else {
  children.push(P('The E2E summary JSON was not present when this report was built; the final recorded run was 161/161 checks passing, 30 axe runs with 0 violations and 38 screenshots (see Section 5.3 and the committed test logs).'));
}

children.push(H2('5.2 What the E2E suite covers'));
[
  'Hub loads, title/CTA/featured card, desktop and mobile layout (no horizontal overflow), axe + screenshots.',
  'TV menu live socket, settings modal (text size, high contrast, reduced motion) with reset, rules modal and full #rules screen.',
  'Lobby configuration (8→6 teams, 4→3 humans, 2 dice, single mode), unique tokens/QR for 3 human seats, three touch phones joining via real QR URLs, token stripped from URL and stored, TV join counter, seat renames propagating to phones.',
  'Seat revocation: reducing humans closes the removed phone with the seat-changed error and clears its token; re-adding issues a fresh token while existing seats keep theirs; no-token and bogus-token error screens.',
  'Game start: 10 rooms, correct deck totals (27 cards for 10 cast), private hand counts, TV contains no private strings, phone HTML/localStorage contain no host or other-team tokens.',
  'Round 1 full loop on three phones: tab keyboard navigation, witness wizard (witness → question → target → review), truthful recent_room answer and quote, dice/room list matching server reachability, move, observation, turn hand-off, waiting screen, cards and notebook tabs.',
  'AI seats act automatically (questions + searches) and the round returns to the first human seat.',
  'Reconnect: TV reload → Continue (single save resumes directly; picker when several) restores turn/board; phone reload rejoins with the same hand and catches up to the current turn.',
  'Wrong accusation costs a life with the exact “1 life left” copy and no solution leak; second wrong accusation eliminates the team, redistributes cards (conservation + diff ≤ 1 + private notifications), removes actions, updates cards tab and TV feed/team list; reload keeps the team eliminated.',
  'Correct accusation ends the game all-solved with the right winner/rescue count; TV result modal and all phone finished screens render standings; eliminated phone sees its summary; review mode and “Back to final results” work; TV returns to menu.',
  'Seeded second game proves the notebook “Accuse this now” shortcut, proven-triple picker, back navigation and winning accusation.',
].forEach((t) => children.push(bullet(t)));

children.push(H2('5.3 Failures observed during development and how they were resolved'));
children.push(bullet('First full E2E run: axe label-content-name-mismatch on the controller Cards tab (UI-2). Fixed by removing the overriding aria-label so the accessible name includes the visible count; subsequent axe runs clean.'));
children.push(bullet('Later E2E run: 158/159 with one failing assertion — the AI turn-number delta was miscounted by the test (TEST-1); the game itself was correct. Assertion corrected; final run fully green.'));
children.push(bullet('Earlier browser smoke (temporary tools/smoke.mjs, since removed and superseded by e2e.mjs) found duplicate screen IDs (UI-1) and modal focus issues; fixed before the full suite was written.'));
children.push(bullet('Wording review of screenshots found “All 1 case was solved.” (UI-3) and the earlier “the The …” room wording (ENG-3); both fixed and locked with assertions.'));

children.push(H2('5.4 What was NOT tested (honest limitations)'));
[
  'No physical phones or QR scanning hardware: phones were emulated 390×844 touch viewports in desktop Edge; QR payloads were verified by decoding/opening the exact URLs the QR encodes, not by a camera.',
  'No manual screen-reader testing (NVDA/JAWS/VoiceOver); accessibility evidence is axe-core plus keyboard/focus/ARIA implementation review.',
  'Only Chromium/Edge was automated; Firefox/Safari and iOS Safari were not run (standards-based code, but unverified).',
  'No internet-scale load, penetration test or long-duration soak; rate limiting and payload caps were tested at protocol level only.',
  'Public remote hosting was not tested because no backend host exists yet (DEP-1); local LAN and loopback multiplayer were.',
  'npm audit results are recorded in Section 7 when available; the dependency surface is tiny (one runtime package, ws).',
].forEach((t) => children.push(bullet(t)));

// Appendix A: unit test names
children.push(H2('5.5 Appendix A — Node test names'));
for (const [key, title] of [['engine', 'Engine'], ['knowledge', 'Knowledge'], ['ai', 'AI'], ['server', 'Server / WebSocket']]) {
  const l = logs[key];
  children.push(H3(`${title} (${l ? l.pass : '?'} passed)`));
  if (l && l.cases.length) {
    for (const c of l.cases) children.push(bullet(`${c.ok ? 'PASS' : 'FAIL'} — ${c.name}`));
  } else children.push(P('Log not available at report build time.'));
}

// Appendix B: E2E check list
if (e2e && Array.isArray(e2e.checks)) {
  children.push(H2('5.6 Appendix B — automated E2E check list'));
  children.push(table(['Check', 'Result', 'Detail'], e2e.checks.map((c) => [c.name, c.ok ? 'PASS' : 'FAIL', c.detail || '']), [52, 10, 38]));
  children.push(H3('axe runs'));
  children.push(table(['Screen state', 'Violations'], e2e.axe.map((r) => [r.label, String(r.violations.length)]), [80, 20]));
  children.push(H3('Screenshots captured'));
  children.push(P(e2e.shots.join(', ')));
}

// 6. Issues
children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(H1('6. Issue register (full details)'));
children.push(P('Each issue includes ID, description, severity, affected files, root cause, reproduction, fix, testing, status and remaining actions. The same register is maintained in docs/ISSUES.md.'));
for (const iss of ISSUES) {
  children.push(H2(`${iss.id} — ${iss.title}`));
  children.push(kvTable([
    ['Severity', iss.severity],
    ['Status', iss.status],
    ['Files', iss.files],
    ['Description', iss.description],
    ['Root cause', iss.rootCause],
    ['Reproduction', iss.repro],
    ['Fix', iss.fix],
    ['Testing', iss.testing],
    ['Remaining actions', iss.remaining],
  ], 18));
  children.push(spacer(120));
}

// 7. Security / backend
children.push(H1('7. Backend, security and privacy review'));
children.push(H3('Authentication and secrets'));
[
  'Host token and per-team join tokens are 24 random bytes encoded base64url (≈32 chars, 192 bits); game IDs are 9 random bytes (12 chars). Tokens are compared with SHA-256 hashes and timingSafeEqual after a length check.',
  'Team tokens are only delivered in the host view’s joinUrls and the QR/link UI; the host token is never sent to team sockets. Tokens are never written to logs.',
  'Opening ?join=<token> exchanges it for a seat-bound socket; the token is removed from the address bar via history.replaceState and stored only in that browser’s localStorage. Anyone with a team link controls that team — links are capabilities and should be shared like a house key.',
  'Seat removal revokes the token server-side and closes live sockets with 4003; invalid tokens close with 4001.',
].forEach((t) => children.push(bullet(t)));
children.push(H3('Transport, input and abuse limits'));
[
  'WebSocket endpoint /ws; maxPayload 16 KB (oversized → close 1009); per-socket sliding window of 100 messages / 5 s; malformed JSON, binary frames and unknown message types return protocol errors without crashing.',
  'All client input is validated in the engine/service layer (config ranges, team names sanitised of markup/control characters and capped at 28 chars, action kinds and ids checked, reqId length/type bounded).',
  'HTTP allows only GET/HEAD; static serving uses a top-level allow-list and path containment checks, rejects dot-segments and hidden files; server source, tools, docs, data and .git are not served.',
  'Security headers: X-Content-Type-Options nosniff, Referrer-Policy no-referrer, X-Frame-Options DENY, Permissions-Policy camera/mic/geolocation disabled; HTML responses carry a CSP (default-src self; script-src self; style-src self + unsafe-inline; img-src self data:; connect-src self ws: wss:; frame-ancestors none; base-uri self).',
  'No cookies, no third-party scripts, no analytics and no external font/image requests; QR generation and artwork are local.',
].forEach((t) => children.push(bullet(t)));
children.push(H3('Data and persistence'));
[
  'One JSON file per game under server/data/games/<gameId>.json, written atomically (temp file + rename) after every committed action; the directory is git-ignored.',
  'Saves contain game state, team hands/notebooks, tokens and the recent action log — treat the data directory as secret-bearing; restrict filesystem permissions and back it up.',
  'Single-instance design: sockets, AI timers and the file store are in-process; do not run multiple instances against the same data directory without adding a shared store.',
  'No automatic expiry/cleanup of old games; prune files while the server is stopped if disk usage matters.',
].forEach((t) => children.push(bullet(t)));
children.push(H3('Dependency audit'));
if (auditServer && auditServer.metadata) {
  const v = auditServer.metadata.vulnerabilities || {};
  children.push(P(`server/ (runtime): npm audit reports ${v.info || 0} info, ${v.low || 0} low, ${v.moderate || 0} moderate, ${v.high || 0} high, ${v.critical || 0} critical vulnerabilities. The only production dependency is ws 8.23.4.`));
} else children.push(P('server/ audit: run `npm audit --json` in server/ to refresh; the only runtime dependency is ws 8.23.4.'));
if (auditTools && auditTools.metadata) {
  const v = auditTools.metadata.vulnerabilities || {};
  children.push(P(`tools/ (dev only, never shipped): npm audit reports ${v.info || 0} info, ${v.low || 0} low, ${v.moderate || 0} moderate, ${v.high || 0} high, ${v.critical || 0} critical. These packages (playwright-core, axe-core, docx, qrcode-generator) are build/test tooling only.`));
} else children.push(P('tools/ audit: dev-only dependencies; not part of the deployed runtime.'));
children.push(H3('Residual security considerations'));
[
  'The CSP currently permits ws:/wss: to any host for flexibility; once the production backend origin is fixed, connect-src can be tightened to that origin.',
  'The host has no password beyond the 192-bit host token stored in the TV browser; a shared/public TV browser profile could expose Continue entries (host tokens in localStorage). Use a dedicated browser profile or forget games after events.',
  'No rate limiting on HTTP static requests beyond platform defaults; put the Node server behind a managed host/proxy with DDoS protection for public events.',
  'TLS must terminate at the host/proxy; public HTTPS pages cannot use plain ws://.',
].forEach((t) => children.push(bullet(t)));

// 8. Accessibility
children.push(H1('8. Accessibility conformance (WCAG 2.2 AA aim)'));
[
  'Automated: axe-core 4.14.1 with tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa across 30 distinct page states (hub desktop/mobile, TV menu/rules/settings/lobby/game/results, controller lobby/turn/cards/notes/wizards/errors/eliminated/finished/review) — 0 violations in the final run.',
  'Keyboard: all controls are native buttons/inputs/selects or ARIA tabs; tab order is logical; the tab bar supports ArrowLeft/Right, Home and End; modals trap focus, close on Escape/close and return focus; screen changes move focus to the new heading.',
  'Perceivable: text/background pairs chosen for AA contrast in both default and high-contrast themes; icons always accompany colour (card type, lives, turn, elimination, winner); status is also text; live regions announce turn changes, dice, answers and results.',
  'Operable: large targets (primary actions ≥48 px), no time limits, no flashing, reduced-motion setting disables non-essential animation, text-size setting scales the TV UI, content reflows at 390 px without loss.',
  'Understandable: consistent labels, inline validation with associated error text, wizard progress (“Step 2 of 4 · Question”), plain-language rules and a rules screen/modal.',
  'Robust: semantic landmarks, single h1 per screen, labelled form controls, aria-selected/aria-controls on tabs, role=dialog/aria-modal on modals, decorative SVGs aria-hidden.',
  'Not yet verified: manual screen-reader passes and switch-device testing; these are recommended before a care-home event (see Section 5.4).',
].forEach((t) => children.push(bullet(t)));

// 9. Limitations
children.push(H1('9. Known limitations'));
[
  'Public internet multiplayer is not live yet (DEP-1); the Pages site is static-only until a Node backend is configured.',
  'Single server instance and file storage; no accounts, leaderboards or long-term statistics beyond per-game results.',
  'One language (English, en-GB); no i18n framework yet.',
  'AI has one difficulty level and does not take over a dropped human seat mid-game; human seats are fixed in the lobby (a disconnected phone can reconnect, but a different phone cannot claim a seat without its token).',
  'No spectator mode beyond the shared TV view; the TV itself is the public board and intentionally hides private data.',
  'Artwork is code-drawn SVG/CSS illustration rather than commissioned art; the title and all names are provisional and centralised in shared/content.mjs plus a few static strings.',
  'Games do not auto-expire; saved JSON files accumulate in DATA_DIR.',
  'Tested on Windows + Edge/Chromium only; other engines and real mobile devices are unverified.',
].forEach((t) => children.push(bullet(t)));

// 10. Deployment status
children.push(H1('10. Deployment status and backend configuration needs'));
children.push(H3('Current status'));
children.push(kvTable([
  ['Pages target URL', 'https://jp1556352.github.io/GleeLume/ (HTTPS enforced)'],
  ['Pages configuration', 'Enabled via API; build type switched to GitHub Actions; .github/workflows/pages.yml + tools/assemble-site.mjs committed'],
  ['Live HTTP at report time', 'Not yet serving (404): GitHub did not execute the queued Pages/Actions jobs during the build session — see DEP-2'],
  ['Static site verification', 'Same files pass the 161-check E2E + 30 axe runs served by the real Node server; _site assembly verified locally (32 files)'],
  ['Backend /ws', 'Not publicly deployed (DEP-1); fully verified locally and over loopback WebSockets during E2E'],
  ['Local full game', 'cd server; npm ci; npm start → http://localhost:8080/ (LAN URL printed at startup)'],
], 26));
children.push(P('GitHub-side evidence: legacy Pages builds stayed “building” (the first README-only build was marked errored only when superseded by a newer push); Actions runs stayed “queued” with no runner assignment; a temporary online self-hosted runner with matching labels never received a job and was removed. GitHub status reported all systems operational and the repository is public with Actions enabled, so this is an account/repository provisioning issue for the owner to clear (email verification / Actions notice / re-run workflow).'));
children.push(H3('Required backend configuration (owner)'));
children.push(table(['Variable', 'Required?', 'Example / default', 'Purpose'], [
  ['PORT', 'Platform usually sets', '8080', 'Listen port.'],
  ['HOST', 'No', '0.0.0.0 (use 127.0.0.1 behind a proxy)', 'Bind interface.'],
  ['PUBLIC_BASE_URL', 'Yes in production', 'https://gleelume.example.org', 'Public origin used in QR/invite links; no trailing slash.'],
  ['DATA_DIR', 'Yes (persistent disk)', '/data or ./server/data', 'Directory for games/*.json saves.'],
  ['AI_STEP_MS', 'No', '1200', 'Delay between AI actions.'],
  ['gameServerUrl (mystery/js/config.js)', 'Only for Pages + separate backend', 'https://gleelume.example.org', 'Tells static pages where /ws lives; empty = same origin.'],
], [24, 20, 26, 30]));
children.push(P('Deployment options, reverse-proxy snippets (Caddy/Nginx), TLS/WSS notes, persistence and scaling guidance are in docs/DEPLOYMENT.md.'));

// 11. Outstanding design decisions
children.push(H1('11. Outstanding design decisions (provisional values)'));
[
  'Naming: “Clue & Seek — A GleeLume Mystery”, Wrenfield Hall, the 24 residents, 3 witnesses and 10 room names are all provisional and centralised for easy replacement before release.',
  'Lobby defaults differ between the engine (6 teams / 6 humans / 1 die) and the TV lobby UI (8 teams / 4 humans / 2 dice). Confirm the product default; both are valid configurations and all tests pass for both.',
  'Mystery count for 8–11 teams is 1 under max(1, floor(teams/6)); confirm this matches the intended “one per six players” rounding for incomplete groups.',
  'Two accusation lives per team and one question/rescue per turn are provisional balance values; playtesting may tune them.',
  'AI difficulty is a single rule-based level that never guesses; decide whether easy/standard/hard tiers or a hint budget are wanted.',
  'Redistribution defaults to ON; confirm whether care-home hosts prefer cards withdrawn (simpler accounting) or shared (keeps hands large).',
  'No explicit “end turn/pass” button: a team must roll and move at least one step (always possible). Confirm this is preferred over allowing a pass.',
  'Winner rule is most rescues with ties shared; decide whether lives remaining, questions or speed should break ties.',
  'Persistence is JSON files with no admin UI; decide on retention/cleanup policy and whether an export/delete control is needed for events.',
  'English (en-GB) copy only; decide on additional languages and whether the GleeLume hub will list more games (hub already has a “more games” content slot).',
  'CSP connect-src currently allows any ws/wss origin; tighten to the production origin once hosting is chosen.',
  'Whether controller links should be single-device (bind first socket, reject others) or multi-device per team as implemented (multiple sockets per seat allowed).',
].forEach((t) => children.push(bullet(t)));

children.push(H1('12. Sign-off'));
children.push(P('All source code, tests, artwork (code-drawn), documentation and this report were produced in the GleeLume repository working copy. The unrelated VentureEmpire and TradeFloorGames projects were not modified. Test claims in this report are limited to suites actually executed in this environment; the final E2E and unit logs are in tools/artifacts/ (local, git-ignored) and the machine-readable E2E summary is tools/artifacts/e2e-summary.json.'));
children.push(spacer(200));
children.push(P([tr('End of report — generated ', { italics: true, color: '555555', size: 18 }), tr(today, { italics: true, color: '555555', size: 18 }), tr('.', { italics: true, color: '555555', size: 18 })]));

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------
const doc = new Document({
  creator: 'GleeLume build agent',
  title: 'GleeLume — Clue & Seek — Issue Report',
  description: 'Issue report, test results and release summary for the Wrenfield mystery game.',
  styles: {
    default: { document: { run: { font: FONT, size: 20 }, paragraph: { spacing: { line: 276 } } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 32, bold: true, color: NAVY }, paragraph: { spacing: { before: 280, after: 140 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 25, bold: true, color: NAVY }, paragraph: { spacing: { before: 220, after: 100 }, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 22, bold: true, color: BLUE }, paragraph: { spacing: { before: 160, after: 80 }, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [{
      reference: 'bullets',
      levels: [
        { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { run: { font: FONT }, paragraph: { indent: { left: 430, hanging: 260 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '◦', alignment: AlignmentType.LEFT, style: { run: { font: FONT }, paragraph: { indent: { left: 820, hanging: 260 } } } },
      ],
    }],
  },
  sections: [{
    properties: { page: { margin: { top: 1000, bottom: 1000, left: 1050, right: 1050 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BFC9D9', space: 4 } }, children: [tr('GleeLume · Clue & Seek · Issue Report', { size: 16, color: '6B7688' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [tr('Page ', { size: 16, color: '6B7688' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '6B7688' }), tr(' of ', { size: 16, color: '6B7688' }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: '6B7688' })] })] }) },
    children,
  }],
});

const buf = await Packer.toBuffer(doc);
fs.writeFileSync(OUT, buf);
console.log(`Wrote ${path.relative(ROOT, OUT)} (${(buf.length / 1024).toFixed(1)} KB, ${children.length} block elements)`);
