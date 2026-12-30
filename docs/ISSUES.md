# Issue log — Clue & Seek (GleeLume Mystery)

See [the independent audit](AUDIT.md) for the current issue register and test evidence.

Original build history follows. Every defect, accessibility finding and delivery blocker found while building the
game, with root cause, reproduction, fix and verification. The same content (with
the final test tallies) is published in
`GleeLume-Mystery-Game-Issue-Report.docx` at the repository root.

Severity: **Blocker** (prevents delivery), **Major** (wrong behaviour, data loss or
inaccessible core flow), **Minor** (noticeable defect with a workaround),
**Trivial** (cosmetic or tooling only). Status: **Closed** (fixed and verified) or
**Open** (needs action, usually by the repository owner).

## Summary

| ID | Title | Severity | Status |
| --- | --- | --- | --- |
| ENG-1 | Questioning could not pin a missing person to an exact room | Major | Closed |
| ENG-2 | Final elimination with redistribution on left card accounting ambiguous | Major | Closed |
| ENG-3 | Witness answers read "the The Library" | Minor | Closed |
| SRV-1 | `/health` and static methods were not uniformly rejected | Minor | Closed |
| SRV-2 | Duplicate-action cache did not include the action being committed | Major | Closed |
| UI-1 | Duplicate element IDs across controller screens | Major | Closed |
| UI-2 | Cards tab accessible name did not match its visible label (WCAG 2.5.3) | Serious / Major | Closed |
| UI-3 | Finished summary read "All 1 case was solved." | Trivial | Closed |
| TEST-1 | E2E round-transition assertion miscounted AI turns | Major (test defect) | Closed |
| TEST-2 | Full-page screenshots showed the sticky header mid-page | Trivial (tooling) | Closed |
| DEP-1 | No public Node backend for multiplayer | Blocker (public play) | Open — owner action |
| DEP-2 | GitHub Pages not configured / first build not executed by GitHub | Minor | Open — owner/GitHub action (workflow ready) |

---

## ENG-1 — Questioning could not pin a missing person to an exact room

- **Severity:** Major (gameplay / deduction quality).
- **Description:** The question set originally gave wing-level information about a
  missing person's hiding room from every person-targeted question
  (`last_seen`, `confirm`). Because each wing contains several rooms, a team (and
  the AI) could rarely link a missing person to one exact room through
  questioning, which made witness play weaker than intended and left the
  "Where might they be?" question without a distinct, stronger answer.
- **Files:** `shared/content.mjs`, `shared/engine.mjs`, `shared/knowledge.mjs`,
  `shared/ai.mjs`, `mystery/js/controller.js`, `mystery/js/rules.js`.
- **Root cause:** Only a single hint kind (`missing-wing` / `culprit-wing`) existed
  in the answer model; there was no exact-room fact for the knowledge engine and AI
  to consume.
- **Reproduction (before fix):** Start any game, ask "Do you know where {missing
  person} might be?" — the answer named only a wing, identical in strength to
  "When did you last see…?", and the notebook had no way to record an exact room
  for a missing person.
- **Fix:** `where_might_be` now returns the exact hiding room as a new `missing-room`
  fact (the other questions keep wing-level `missing-wing` / `culprit-wing` hints).
  `deriveKnowledge` links `missing-room` to a mandatory room and missing candidate,
  rules that character out as responsible, and exposes `missingRoomHints` to the AI
  (which probes `where_might_be` for missing candidates, preferring people it has a
  wing hint for). The controller text, rules copy and wording follow the new fact.
- **Testing:** `server/test/knowledge.test.mjs` (11 tests, including soundness fuzz
  and "exact clues give a certain triple"), `server/test/ai.test.mjs` (7 tests,
  including "AI never sees the solution" and "AI accusation always coincides with a
  provable certainty"), `server/test/engine.test.mjs` (24 tests, including question
  truthfulness across seeds). E2E: "question: 'where might they be?' gives an exact
  room or rules the person out" and "exact-room answer points at the true hiding room".
- **Status:** Closed.
- **Remaining actions:** None.

## ENG-2 — Final elimination with redistribution on left card accounting ambiguous

- **Severity:** Major (rules correctness).
- **Description:** When the last active team lost its second life, there were no
  remaining active teams to receive its cards even though redistribution was on.
  The outcome needed to be explicit: all cards leave play with the final team, the
  elimination is announced without naming recipients, and the game finishes as
  `all-eliminated` with no winner.
- **Files:** `shared/engine.mjs`.
- **Root cause:** Redistribution assumed at least one active recipient existed and
  the final-elimination branch needed its own termination rule.
- **Reproduction (before fix):** Play with two or more human teams and keep making
  wrong accusations until every team is eliminated; the last elimination could
  leave the final hand unclear.
- **Fix:** The redistribution helper handles zero recipients by clearing the final
  hand; the final elimination announces "… has been eliminated. No investigation
  teams remain.", ends the game immediately with reason `all-eliminated`, an empty
  `winningTeamIds` and no pending turn. The eliminated team's turn always ends
  immediately (`turnContinues: false`) and play passes to the next active team.
- **Testing:** `engine.test.mjs`: "if every team is eliminated the game ends with the
  mystery unsolved", "card redistribution enabled…", "card redistribution disabled…",
  "incorrect rescue: life lost, solution not revealed, elimination after second
  miss". E2E: elimination in round 3 checks that cards are conserved across active
  hands, active hand sizes differ by at most one, recipients are told privately how
  many cards they gained, and the turn passes on automatically.
- **Status:** Closed.
- **Remaining actions:** None.

## ENG-3 — Witness answers read "the The Library"

- **Severity:** Minor (wording / polish).
- **Description:** Several witness answer templates include the article, e.g.
  "Was anyone recently in the {room}?" filled with the room's full name
  ("The Library") produced "…in the The Library?".
- **Files:** `shared/engine.mjs`, `shared/knowledge.mjs`, `mystery/js/controller.js`
  (wording templates; `shortName` already existed in `shared/content.mjs`).
- **Root cause:** Templates were written with "the {room}" but the engine passed
  `ROOM_BY_ID[id].name` (which starts with "The") instead of `shortName`.
- **Reproduction (before fix):** Ask a witness "Was anyone recently in the Library?"
  and read the answer quote beginning "The Library? Yes — …".
- **Fix:** All templates that place an article before the room now use
  `ROOM_BY_ID[id].shortName` ("Library", "Entrance Hall", …): `missingRoom`,
  `roomCulprit`, `roomClear`, `roomVictim`-style templates and `voucherRoom` in
  `engine.mjs`; hint text in `knowledge.mjs`; the question wording helper in
  `controller.js`. Full names ("The Library") remain where no article precedes them.
- **Testing:** E2E check "witness wording reads naturally ('the Library', not 'the
  The Library')" on a real answer, plus the full engine/knowledge/AI suites.
- **Status:** Closed.
- **Remaining actions:** None.

## SRV-1 — `/health` and static methods were not uniformly rejected

- **Severity:** Minor (HTTP hygiene).
- **Description:** The HTTP handler needed to answer `GET`/`HEAD` only and return
  `405 Method not allowed` with an `Allow` header for every other method, including
  `/health`. Non-GET requests to `/health` previously fell through to the static
  handler path.
- **Files:** `server/src/server.mjs`.
- **Root cause:** Method validation was applied after the `/health` special case.
- **Reproduction (before fix):** `curl -X POST http://localhost:8080/health`
  returned 404 (static handler) instead of 405.
- **Fix:** One method guard at the top of the request handler rejects anything other
  than `GET`/`HEAD` with 405 and `Allow: GET, HEAD` before routing to `/health` or
  static files.
- **Testing:** `server.test.mjs` "HTTP: health, static allow-list, traversal
  protection, headers and methods" (checks `/health` 200 JSON, HEAD, 405 + Allow for
  POST, allow-list 404s for `/server/…`, `/tools/…`, dot-files, traversal).
- **Status:** Closed.
- **Remaining actions:** None.

## SRV-2 — Duplicate-action cache did not include the action being committed

- **Severity:** Major (duplicate actions after a crash/reconnect).
- **Description:** To protect against retries and duplicate taps, `applyTeamAction`
  caches each result by `${teamIndex}:${reqId}` and returns the cached result with
  `duplicate: true` on a repeat. The cache entry was written after the game was
  persisted, so the action just applied was not part of the saved `actionLog`. If
  the process stopped between committing and caching, a client retry of the same
  request id after restart could apply the action a second time.
- **Files:** `server/src/game-service.mjs`.
- **Root cause:** Ordering: commit/save happened before the cache was updated and
  the action log was capped at 200 entries.
- **Reproduction (before fix):** Simulate a crash immediately after an action
  commits, reload the game, and resend the same `reqId` — the action was applied
  again because the saved action log did not contain it.
- **Fix:** The cache entry is now set before the game is committed, so the current
  action is included in the persisted `actionLog`; the log stays capped at 200
  entries (oldest dropped). Persistence happens before any broadcast and before the
  `ack` is sent. Repeated request ids return `{...cached, duplicate: true}` without
  mutating state, even when the original action had failed with a game error (the
  cached result is replayed consistently).
- **Testing:** `server.test.mjs` "WS: complete game with a human team + AI teams —
  turns, AI autonomy, privacy, dedupe, finish" (sends the same `reqId` twice and
  checks state changed once and `duplicate` was set); reload/resume tests in the
  same suite.
- **Status:** Closed.
- **Remaining actions:** None.

## UI-1 — Duplicate element IDs across controller screens

- **Severity:** Major (accessibility / fragile DOM).
- **Description:** During browser smoke testing the phone controller's screens
  shared duplicated IDs (`main-content` and per-screen main IDs such as
  `lobby-main`, `game-main`, `finished-main`) because the screen markup was
  copy-pasted. Duplicate IDs break landmarks, label associations, `aria-controls`
  and fragment navigation, and make `document.getElementById` / `querySelector('#…')`
  ambiguous.
- **Files:** `mystery/controller.html`, `mystery/js/controller.js`,
  `mystery/css/controller.css`.
- **Root cause:** Each `[data-cscreen]` section gave its `<main>` the same `id`s;
  the controller script also assumed one global `#main-content`.
- **Reproduction (before fix):** Open the controller; `document.querySelectorAll('#main-content').length`
  was greater than one and axe reported duplicate-id issues.
- **Fix:** Removed the duplicate IDs; each screen keeps a single `<main>` and the
  script targets the visible screen's main via `screenMain(name)` (querying inside
  `[data-cscreen="<name>"] .screen-main`). Visible screen switches move focus to
  the screen's heading (`#lobby-title`, etc.) and keep the heading structure in
  order.
- **Testing:** All 30 axe runs in E2E (0 violations) on every controller screen
  (loading, lobby, game, wizards, error, finished, review); E2E keyboard tab test;
  controller smoke checks during development.
- **Status:** Closed.
- **Remaining actions:** None.

## UI-2 — Cards tab accessible name did not match its visible label (WCAG 2.5.3)

- **Severity:** Serious / Major accessibility (axe rule
  `label-content-name-mismatch`).
- **Description:** The mobile tab bar's Cards tab had a visible label "Cards" with a
  count bubble ("5"), but a dynamically set `aria-label` ("My cards, 5 cards").
  Because the visible text "Cards" was not contained in the accessible name, the
  voice-control label did not match what sighted users read (WCAG 2.5.3 Label in
  Name).
- **Files:** `mystery/controller.html`, `mystery/js/controller.js`.
- **Root cause:** The dynamic `aria-label` was intended to announce the hand size,
  but it overrode the visible text and included wording ("My cards") that appears
  nowhere on screen. A first attempt to fix it by setting `aria-label="Cards"`
  still failed because the visible text included the count "5".
- **Reproduction (before fix):** Run axe-core with the WCAG 2.2 AA tag set on the
  controller Turn tab; violation:
  `label-content-name-mismatch [serious] #tab-cards — Text inside the element is not included in the accessible name`.
- **Fix:** Removed the `aria-label` override and the dynamic label update entirely;
  the count is plain text inside the tab (`<span>Cards</span><span id="tab-cards-count">5</span>`,
  decorative icon marked `aria-hidden`), so the computed accessible name is
  "Cards 5" and matches the visible label. Hand-size changes are conveyed by the
  Cards panel and live-region announcements.
- **Testing:** E2E axe scans of every controller state: 30 axe runs with 0 WCAG
  2.0/2.1/2.2 A+AA violations (the previously failing "controller turn (your
  move)" and "controller cards tab" scans now report no violations). The E2E
  `#tab-cards-count` assertions continue to pass.
- **Status:** Closed.
- **Remaining actions:** None.

## UI-3 — Finished summary read "All 1 case was solved."

- **Severity:** Trivial (copy / pluralisation).
- **Description:** With a single mystery the TV result dialog and the phone
  finished screen showed "All 1 case was solved." — ungrammatical. Found while
  reviewing the generated screenshots.
- **Files:** `mystery/js/controller.js`, `mystery/js/play.js`.
- **Root cause:** The pluralisation only switched case/cases, not the whole phrase.
- **Reproduction:** Finish a one-mystery game and read the results summary.
- **Fix:** Single-mystery games now say "The case was solved."; multi-mystery games
  keep "All N cases were solved." (with the tie note when winners share the top
  score).
- **Testing:** E2E finished-screen checks pass; final screenshots regenerated
  (results dialog and controller finished screen reviewed).
- **Status:** Closed.
- **Remaining actions:** None.

## TEST-1 — E2E round-transition assertion miscounted AI turns

- **Severity:** Major for the test suite (product behaved correctly).
- **Description:** After the last human phone moved in round 2, the test waited for
  seat 1's next turn and then asserted `turn.number === turnBeforeRound3 + 4`. The
  server was already on the first of the three AI seats when `turnBeforeRound3`
  was sampled, so the correct delta was 3. The test failed once (turn 10 → 13)
  while the game logic was right.
- **Files:** `tools/e2e.mjs`.
- **Root cause:** Off-by-one sampling point in the assertion; the previous round
  assertion also hard-coded `Turn 2` rather than deriving the expected number from
  the actual turn counter.
- **Reproduction:** Run `node tools/e2e.mjs`; check "AI: turns keep flowing
  automatically between human rounds" failed with `turn 10 -> 13`.
- **Fix:** The assertion now expects `turnBeforeRound3 + 3` with an explanatory
  comment, and the round-1 TV check derives `Turn ${G().turn.number}` from the
  server state. The elimination-turn check captures `elimTurn` at the moment the
  accusation is made (the turn passes immediately on elimination).
- **Testing:** Full `node tools/e2e.mjs` run: 159/159 checks passed, 30 axe runs,
  0 violations, 38 screenshots.
- **Status:** Closed.
- **Remaining actions:** None.

## TEST-2 — Full-page screenshots showed the sticky header mid-page

- **Severity:** Trivial (test artefact only).
- **Description:** Full-page E2E screenshots taken while the phone page was scrolled
  down painted the sticky header and tab bar part-way down the image, making the
  evidence look broken (e.g. the eliminated screen).
- **Files:** `tools/e2e.mjs`.
- **Root cause:** Playwright captures full-page images at the current scroll offset
  while `position: sticky` elements stay at their scrolled position.
- **Reproduction:** Take a `fullPage: true` screenshot after interacting with a
  wizard lower on the phone page.
- **Fix:** The `shot()` helper scrolls to the top before full-page captures. No
  product change was needed. All 38 screenshots were regenerated and reviewed.
- **Testing:** Screenshot review of the regenerated set.
- **Status:** Closed.
- **Remaining actions:** None.

## DEP-1 — No public Node backend for multiplayer

- **Severity:** Blocker for public play (owner action required; not a code defect).
- **Description:** The hub and game pages are static and can be served from GitHub
  Pages, but real multiplayer needs the authoritative WebSocket server in `server/`
  at a public HTTPS address with persistent disk. No hosting account credentials for
  a Node platform (Render, Railway, Fly.io, Cloudflare, a VPS, etc.) were available
  in the build environment, and GitHub Pages cannot run Node. Therefore the live
  GitHub Pages URL hosts the hub and pages only; starting a game there will report
  that no game server is configured/reachable until `gameServerUrl` points at a
  deployed backend.
- **Files:** `server/` (ready to deploy), `docs/DEPLOYMENT.md`,
  `mystery/js/config.js` (empty `gameServerUrl` by default).
- **Root cause:** Environmental: missing owner hosting credentials and no
  server-side runtime on GitHub Pages.
- **Reproduction:** On GitHub Pages without a backend, open the TV page and try
  **New game** — the connection pill stays offline/no server is reachable.
  Locally, `cd server; npm start` and opening `http://localhost:8080/` works fully.
- **Fix (implemented in repo):** Zero-extra-dependency Node server ready for any
  Node host (only `ws`), `PORT`/`HOST`/`PUBLIC_BASE_URL`/`DATA_DIR`/`AI_STEP_MS`
  environment variables, `/health` endpoint, atomic JSON persistence, static
  file allow-list, CSP and security headers, optional separate-origin mode via
  `window.GLEELUME_CONFIG.gameServerUrl`. Step-by-step deployment in
  `docs/DEPLOYMENT.md` (Option A: single Node host; Option B: Pages + Node backend).
- **Testing:** Full server/WebSocket integration suite (7 tests) and the complete
  browser E2E suite run against a real local server. Remote hosting not tested
  because no host exists yet.
- **Status:** **Open — owner action.** Not a code blocker: local/self-hosted
  multiplayer is complete and verified; public play needs a Node host.
- **Remaining actions:** (1) Owner creates a Node web service from this repository
  (build `npm ci --omit=dev` in `server`, start `npm start` or
  `node src/server.mjs`), attaches a persistent disk for `DATA_DIR`, sets
  `PUBLIC_BASE_URL` to the public HTTPS origin, health check `/health`. (2) If the
  pages should be played from GitHub Pages, set
  `window.GLEELUME_CONFIG.gameServerUrl` in `mystery/js/config.js` to the backend
  origin and commit/push (Pages rebuilds automatically). (3) Open the live TV URL
  and verify QR invite links open the backend controller over WSS. Add TLS
  termination at the host or proxy (public HTTPS pages require `wss://`).

## DEP-2 — GitHub Pages not configured / first build not executed by GitHub

- **Severity:** Minor for configuration; the live static URL remains pending
  GitHub-side execution (the site itself is complete and verified locally).
- **Description:** The repository originally had GitHub Pages disabled
  (`GET /repos/jp1556352/GleeLume/pages` returned 404), so the hub had no live
  URL. Pages was enabled through the GitHub API
  (`POST /repos/jp1556352/GleeLume/pages` `{"source":{"branch":"main","path":"/"}}`,
  `https_enforced: true`), and a GitHub Actions deployment workflow was added
  (`.github/workflows/pages.yml` + `tools/assemble-site.mjs`, switching the
  Pages build type to `workflow`). However, during the build session GitHub
  did not execute any Pages/Actions job for the repository: legacy builds
  remained `building` and were marked errored only when superseded by a newer
  push, and Actions runs remained `queued` with no runner assignment.
- **Files:** repository settings; `.github/workflows/pages.yml`;
  `tools/assemble-site.mjs`; `docs/DEPLOYMENT.md`.
- **Root cause:** Not a source problem. Evidence: the repository is public,
  Actions permissions are `enabled / all`, GitHub status reported Actions and
  Pages operational, git push and the REST API worked with `repo`+`workflow`
  scopes, and a temporary repository self-hosted runner registered
  successfully, showed online with matching labels
  (`self-hosted, Windows, X64, ubuntu-latest, wrenfield`), but never received
  a job message (its log stopped at “Listening for Jobs”). This is consistent
  with an account/repository-side provisioning hold such as new-repository
  abuse review or an unverified account email.
- **Reproduction (observed):** enable Pages on a fresh repository and push;
  `GET .../pages/builds/latest` stays `building`;
  `GET .../actions/runs?per_page=5` shows runs `queued`; the Pages URL
  returns 404.
- **Fix (in repository):** Pages enabled; standard Actions workflow
  committed that assembles only the static files (`index.html`, `hub.*`,
  `favicon.ico`, `assets/`, `mystery/`, `shared/`) and deploys via
  `actions/deploy-pages@v4`. The temporary self-hosted runner was removed and
  its registration deleted; the workflow was restored to `runs-on:
  ubuntu-latest`.
- **Testing:** The assembled `_site/` output was built locally
  (`node tools/assemble-site.mjs`, 32 files, required entry points checked).
  The same static files are served by the Node server and covered by the full
  E2E suite at `http://127.0.0.1:<ephemeral-port>/` (hub, mystery and
  controller all pass). The live URL
  <https://jp1556352.github.io/GleeLume/> was still 404 at the end of the
  session because GitHub had not run the deployment.
- **Status:** **Open — owner/GitHub action.** Configuration and workflow are
  complete; the owner should verify the account email / check Actions or Pages
  notices and re-run the Pages workflow (or push again). Once GitHub executes
  it, the static site goes live with no further code change.
- **Remaining actions:** (1) Owner checks GitHub notifications/email
  verification and any Actions/Pages restriction banner; (2) re-run the
  “Deploy GleeLume static site to GitHub Pages” workflow; (3) verify
  <https://jp1556352.github.io/GleeLume/> and the `/GleeLume/mystery/` paths;
  (4) after a backend exists, set `gameServerUrl` (DEP-1).

---

## Test tallies (original run)

| Suite | Result |
| --- | --- |
| `server/test/engine.test.mjs` | 24 / 24 passed |
| `server/test/knowledge.test.mjs` | 11 / 11 passed |
| `server/test/ai.test.mjs` | 7 / 7 passed |
| `server/test/server.test.mjs` | 7 / 7 passed |
| `tools/e2e.mjs` (Edge + axe-core WCAG 2.0/2.1/2.2 A/AA) | 159 / 159 checks, 30 axe runs, 0 violations, 38 screenshots |

Environment: Windows, Node.js v26.15.1, npm 11.21.3, Microsoft Edge 159.0.4402.78,
axe-core 4.14.1, playwright-core 1.66.1.
