# GleeLume

**Original shared-play games for friends, family and care homes.** One big screen,
one phone per team or one shared phone, no downloads and no accounts.

This repository contains the GleeLume hub and its games,
**Clue & Seek — A GleeLume Mystery** (working title; the cast and
rooms are provisional and easy to change — see [Renaming things](#renaming-things)).

## What is in this repository

| Path | What it is |
| --- | --- |
| `index.html`, `hub.css`, `hub.js` | The GleeLume hub page (static). |
| `walkabout/` | Walkabout map and QR paired phone controller. Walking through the map leads to the four existing games. |
| `/clue-and-seek/` and `/Rise_and_Roll/` | Public game URLs used by the hub. |
| `mystery/` | The TV host app (`index.html`), the phone controller (`controller.html`), their styles and scripts, and artwork drawn in code (SVG/CSS). |
| `rise-roll/` | Rise & Roll communal board, setup and one shared phone motion controller. |
| `market-basket/` | Market Basket, a six-round cooperative shopping game for one shared screen with host-controlled pacing. |
| `shared/` | Pure ES modules used by both the browser and the server: content (rooms, cast, witnesses, questions), rules engine, knowledge derivation, AI and view builders. No personal or hidden data is ever placed in a view sent to the TV. |
| `server/` | Authoritative Node.js WebSocket server (`server/src/server.mjs`) that hosts the static site and validates game state. Clue & Seek saves to disk; Rise & Roll uses expiring in-memory sessions. |
| `tools/` | Development tools: browser end-to-end tests, report builders and favicon generator. Not needed at runtime. |
| `docs/` | Rules, deployment guide and the issue log. |
| `assets/fonts/` | Locally bundled open-licence fonts (Atkinson Hyperlegible, Fraunces) with their OFL licence texts. |
| `GleeLume-Mystery-Game-Issue-Report.docx` | Word issue report with every issue, test summary, limitations and open decisions. |
| `GleeLume-Rise-and-Roll-Issue-Report.docx` | Rise & Roll issue report with severity, affected files, reproduction, resolution, verification and open decisions. |
| `GleeLume-Market-Basket-Issue-Report.docx` | Market Basket issue report and verification results. |

## Play locally (full multiplayer)

Requirements: **Node.js 22 or newer** (developed and tested on Node 26) and a modern
browser. Everything runs on one machine.

```powershell
cd server
npm ci            # installs ws (the only runtime dependency)
npm start         # http://localhost:8080
```

1. On the TV / shared screen open <http://localhost:8080/> and choose a game from the hub.
2. Follow that game's setup. Clue & Seek has one private phone controller per human team;
   Rise & Roll uses one shared phone passed around between turns.
3. Start play from the communal screen when the game is ready.

Rise & Roll is available alongside Clue & Seek on the hub. Open
`/Rise_and_Roll/` on the communal screen, review the setup, scan its one shared-phone
QR code, and start the game. A gentle phone shake rolls the die. The communal
screen also has an accessible roll button. Rise & Roll sessions use the same
WebSocket endpoint and server process as Clue & Seek, with separate session IDs
and state. Sessions are currently in-memory, expire after 15 minutes without
activity, and do not resume after a server restart. Do not use resident names.

To let phones on the same Wi-Fi join when the server runs on a laptop, use the
laptop's LAN address (the server prints it on startup). For remote players or QR
codes that work anywhere, put the server behind HTTPS and set `PUBLIC_BASE_URL`
before sharing the lobby — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Walkabout

Open `/walkabout/` on the shared screen and scan its QR code with one phone. The
phone chooses a virtual direction: mansion (Clue & Seek), shop (Market Basket),
puzzle room (Slide & Solve), or games room (Rise & Roll). Walk in the same physical
room or use a treadmill; the phone does not measure physical direction or
position. Phone motion estimates steps on compatible devices over HTTPS. The
game screen and phone also offer clearly marked test-step buttons. The game
screen can pause movement at any point. Once the journey is complete, its
button opens the existing game. Walkabout sessions are held in server memory
for 15 minutes after the last activity and do not survive a server restart.

Phone step detection remains experimental and has not been checked on physical
devices. A supervised care-home pilot should test the intended phone, carrying
position, walking aids, and treadmill setup before using it for exercise.

Clue & Seek runs with **6–24 team seats**. Seats not taken by phones are played by the
built-in AI investigators, so a single person can start a six-seat game immediately.

## Tests

See [the independent audit](docs/AUDIT.md) for current results and outstanding checks.
The original tests were run locally on Windows with Node 26 and Microsoft Edge. Logs and
screenshots are written to `tools/artifacts/` (git-ignored).

| Suite | Command | Last result |
| --- | --- | --- |
| Engine unit tests | `node --test --test-reporter=tap server/test/engine.test.mjs` | 24 / 24 passed |
| Knowledge & notebook reasoning | `node --test --test-reporter=tap server/test/knowledge.test.mjs` | 11 / 11 passed |
| AI behaviour | `node --test --test-reporter=tap server/test/ai.test.mjs` | 7 / 7 passed |
| Server / WebSocket integration | `node --test --test-reporter=tap server/test/server.test.mjs` | 7 / 7 passed |
| Rise & Roll service + WebSocket | `node --test --test-reporter=tap server/test/rise-roll.test.mjs` | 9 / 9 passed |
| Browser end-to-end + accessibility | `cd tools; npm ci; node e2e.mjs` | 169 / 169 checks, 31 axe scans with 0 WCAG A/AA violations, 38 screenshots |
| Rise & Roll browser + accessibility | `cd tools; npm run rise-roll:e2e` | Setup, board, pairing, simulated shake, refresh resume and axe checks |

`server` also has `npm test` which runs all four Node suites. The end-to-end test
drives real Edge browsers through `playwright-core` against a real server on an
ephemeral port: hub, TV host, three phone controllers (390×844 touch viewports),
full three-round game to a win, elimination and card redistribution, reconnect and
TV resume, reload of an eliminated phone, the proven-answer accusation shortcut,
and axe-core scans (WCAG 2.0/2.1/2.2 A + AA tags) of every major screen. Set
`EDGE_PATH` if Edge is installed somewhere other than the default Windows location.

## Clue & Seek rules in brief

Full rules: [docs/RULES.md](docs/RULES.md). The short version:

- A cast of residents lives at Wrenfield Hall. 1–4 of them have vanished (see
  *mysteries* below). Each mystery has a **missing person**, a **hiding room** and a
  **responsible person** — three different cards kept only on the server.
- Every other card (missing / responsible / room) is dealt privately to the teams,
  as evenly as possible (hands differ by at most one card).
- On your turn you may **ask one witness one question**, **make one rescue
  accusation**, and **roll the dice and move** to search one room — question and
  accusation before or after rolling. Each team has **2 lives**; a wrong accusation
  costs one. Lose both and your team is eliminated and its cards are shared out
  among the remaining teams.
- A team that names a true missing person, hiding room and responsible person
  rescues that case. When every case is solved the game ends; the teams with the
  most rescues win (ties share the win). If every team is eliminated first, nobody
  wins and the mystery stays unsolved.

Setup options in the lobby: number of teams (6–24), number of human teams (the
rest are AI), 1 or 2 dice, one mystery or one per six teams (rounded down for
incomplete groups of six, minimum one), and whether eliminated teams' cards are
redistributed.

## Accessibility

The game aims at WCAG 2.2 AA. All text meets AA contrast in the default and
high-contrast themes; colour is never the only signal (icons, labels and shapes
always accompany it); tabs, dialogs and wizards support the keyboard with visible
focus and managed focus traps; there is a reduced-motion setting; text size can be
enlarged on the TV; live regions announce turn changes and results; the phone
controller uses large touch targets and a single-column layout. Every major screen
is scanned with axe-core in the end-to-end test.

## Architecture and privacy

- The Node server is authoritative. Phones send **intents** (`roll`, `move`,
  `question`, `rescue`) over a WebSocket at `/ws`; the server validates them against
  the real game state, updates it, saves it to disk and broadcasts role-specific
  views.
- **Hidden information never leaves the server.** The TV view contains only public
  information (positions, public turn state, public announcements, solved cases).
  Each phone receives only its own hand, notebook, observations and notifications.
  The host token and other teams' join tokens are never sent to a phone.
- **Tokens.** Host and team tokens are 24 random bytes (base64url). Opening a
  controller link exchanges a one-use invite for a separate session. The invite
  is stripped from the address bar. Only the session is kept in `localStorage` for
  reconnect. Reducing the number of human seats revokes that seat's token and
  closes any controller using it (`SEAT_CHANGED`).
- **Reconnect and resume.** Refreshing a phone rejoins the same seat and hand.
  The TV remembers recent `{gameId, hostToken}` entries locally and offers
  **Continue** after a reload. Games are saved after every action in
  `server/data/games/<gameId>.json` (atomic writes, git-ignored).
- **Duplicate protection.** Each team action carries a request id; a repeated id
  returns the original result instead of acting twice (the recent action log is
  saved with the game).
- **Limits.** WebSocket payloads over 16 KB are rejected (close code 1009) and each
  socket is limited to 100 messages per 5 seconds. Static file serving uses an
  allow-list; server source, data, tools and `.git` are never served.
- **AI.** AI investigators are pure rule-based: they reason only from knowledge
  derived from their own legitimately held cards, observations and answers, and act
  through the same intents as human teams. The server paces their turns with a
  short timer.

## Renaming things

The game title, hall, rooms, cast, witnesses and investigators are data, not code:

- `shared/content.mjs` — `GAME` (title, subtitle, house name), `ROOMS` (10 rooms),
  `CAST` (24 residents), `WITNESSES` (3 staff), `QUESTIONS` (5), `INVESTIGATORS`
  (24 AI personas).
- `mystery/index.html`, `index.html`, `hub.css`, `mystery/js/rules.js` — a few
  places where the title/tagline is written directly in static markup and rules
  copy. Search for `Clue & Seek` and its HTML-escaped form.

## Known limitations and open items

See [docs/ISSUES.md](docs/ISSUES.md) and the Word report. In short:

- **No public backend is deployed yet.** A GitHub Pages site can host the hub and
  the game's pages, but the authoritative WebSocket server needs a Node host with
  persistent disk and owner credentials. Until one is provided, multiplayer only
  runs on a local/self-hosted server (or a static Pages front end pointed at a Node
  server via `mystery/js/config.js`).
- Show each invite only to its team. The first browser to pair gets the seat.
  Use **New QR** for a lost offline phone and **Pause** to stop play. AI seats cannot be turned
  into phone seats mid-game; choose human seats in the lobby first.
- The UI is English-only (en-GB); scores are not persisted to a long-term
  leaderboard.

## Licence and credits

Original game design, rules, text and code in this repository were written for
GleeLume. Artwork is drawn in code (CSS/SVG); no third-party game assets are used.
Bundled fonts: **Atkinson Hyperlegible** and **Fraunces** under the SIL Open Font
License (licence files in `assets/fonts/`). QR code generation uses the vendored
MIT-licensed `qrcode-generator` (`mystery/vendor/`).

## Slide & Solve

Shared-screen sliding-tile puzzle: [play on GitHub Pages](https://jp1556352.github.io/GleeLume/slide-and-solve/). Select photo-style pictures, numbered tiles or original illustrated scenes; 2×2 to 5×5 grids; cooperative or sequential competitive (2–8 pairs); completion, fastest time or fewest moves. Every team receives the same legal scramble. The timer starts on the first valid move and is only displayed for timed play. No backend, phone pairing, resident data collection or persistence is needed. Existing photo-style art is GleeLume-generated and not documentary photography. Original illustrations are local raster assets.

Run `node --test tools/slide-and-solve.test.mjs` and `node tools/slide-and-solve.e2e.mjs` (Chromium via BROWSER_PATH or /usr/bin/chromium; install tools dependencies). Run `node tools/assemble-site.mjs` to build the Pages output.
