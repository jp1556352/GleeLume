# Clue & Seek | Independent audit

GleeLume • Base 8447806 • Branch audit/clue-and-seek

The local suites pass. Public play remains blocked by hosting. This section supersedes the original release notes, especially their reusable links, deployment instructions and earlier test counts.

## Before and after

Linux, Node 24.22.3, Chromium 156.0.8078.79 via Playwright and axe-core 4.14.1. Locked packages installed with npm ci. The baseline ran before source edits. Counts are from this checkout, independent of the earlier Windows and Edge report.

Engine 24/24 → 24/24. Knowledge 11/11 → 11/11. AI 7/7 → 7/7. Server integration 7/7 → 10/10. Combined Node 49/49 → 52/52.

Browser 161/161 → 169/169. Accessibility 30 → 31 scans, zero axe violations in both runs. Screenshots 38 → 38. New static Pages test 1/1. No Edge, Safari or physical-device run in this audit.

Reproduce with npm test --prefix server, EDGE_PATH=/usr/bin/chromium npm run e2e --prefix tools and node --test tools/pages.test.mjs after installing both packages. Set EDGE_PATH to the local Chromium-compatible executable.

## Rules and scope

Reviewed docs/RULES.md against the engine, knowledge, AI, views, server and both interfaces. Preserved the 6–24 seat range, fixed human and AI roles, one or two dice, single or per-six mysteries, private deal, witness and rescue limits, movement, two lives, optional redistribution, elimination, scoring and ties. No deduction or victory rule changed. Offline skipping is an explicit host decision. Wrenfield Hall remains the story location.

## Fixed and verified

A1 • Pairing and privacy. A reusable URL exposed a lasting credential in the query and host view. New QR links use a fragment. Pairing consumes the invite, saves a separate reconnect credential and removes the link from subsequent views. Tests cover replay rejection, private hands, seat revocation, refresh, restart and a replacement code in the same tab. The first migration run stalled because fragment-only navigation left the old page running. The controller now reloads on a new join fragment.

A2 • Offline turns. A presence-only update could leave the TV stale, and a missing phone could block play. The board tracks connection state. Wait, re-pair the offline seat or confirm skipping its current turn. The server guards against connected, stale and paused skips. Tests disconnect a browser between turns and exercise replacement and skip over WebSockets.

A3 • Pause. Added host-only pause and resume with controller feedback, server enforcement and AI gating. Paused saves stay paused through restart. Tests verify permission, refused rolls, resume, paused AI and an axe scan of the paused board.

A4 • Private display. Inactive tabs previously retained rendered card rows. The hand now renders on the Cards tab and clears when leaving it. Backgrounding or losing the connection switches away from Cards. Tests check inactive markup, tab changes, elimination and each of 24 hands. The authorized phone still receives private data.

A5 • Save integrity. Failed writes could leave a changed turn, token index and request cache in memory. Flushed temporary writes and rollback to the last saved snapshot protect retries. Structural validation isolates invalid records. Tests simulate failed pairing and roll saves, retries, malformed files and restart. A damaged file is retained for inspection. There is no automatic reconstruction of lost data.

A6 • Expiry. Credentials previously had no time limit. The audit chose 30 days since the last committed game change, including paused games. Expiry retires host and phone access and AI timers. Files remain on disk per the no-automatic-deletion rule. Simulated time tests cover expiry and restart. Opening the page alone does not renew access.

A7 • Multiplayer. Reused QR rendering for unchanged seats and shared presence computation during each broadcast. In the final run 24 loopback WebSocket clients paired through first deal in 92 ms. All received only their expected cards. This is one local observation, without a baseline benchmark, sustained load or real Wi-Fi.

A8 • Accessibility and layout. The TV skip link previously pointed to the hidden menu. It follows the visible main region. Browser checks cover the game target, keyboard navigation and a 320 × 568 cards viewport alongside the regular 390 × 844 phones. No horizontal overflow was observed in that cards check. Automated scans cannot establish complete WCAG compliance.

A9 • Static configuration. Corrected branch-publishing guidance and project-path QR instructions. The Pages workflow can inject a public HTTPS origin via GAME_SERVER_URL. An unconfigured github.io front end now reports the missing backend. The local assembly test checks static mode, HTTPS validation, WSS selection and exclusion of private directories.

A10 • Test reliability and naming. An intermediate run timed out on rescue confirmation. The randomized wrong-answer fixture could pick the culprit as missing, which is illegal. It now excludes both solution people and asserts a legal choice. Updated game title, split menu lettering, metadata, docs, tests and report.

## Outstanding hosting requirements

DEP-1 • Provide one persistent Node 22+ host with HTTPS, WebSocket upgrades at /ws, private persistent DATA_DIR and backups. Configure PUBLIC_BASE_URL for the controller origin, including /GleeLume if served on Pages. Set the public GAME_SERVER_URL repository variable for a separate Pages front end. No paid infrastructure was created.

DEP-2 • GitHub reported workflow mode and Pages status errored. Run 52834632041 was queued. The public hub, mystery/ and mystery/controller.html all returned HTTP 404. Cause unconfirmed. Check Actions availability and repository notices, then verify a successful main deployment, each route and an actual remote WSS game.

## Outstanding physical-device checks

Scan real QR codes from a TV with iOS Safari and Android Chrome. Check first pairing, replacement, background and wake, Wi-Fi loss, a server restart, and 24 simultaneous devices. Check text enlargement, narrow landscape screens, TV viewing distance, touch targets, keyboard focus and announcements with VoiceOver and TalkBack.

## Residual limits and decisions

The first scanner can claim an unpaired seat. Protect visible invites and dedicated browser profiles. Session and host credentials remain browser-stored bearer secrets. A copied session can still be reused. Lost access may require a host replacement. No device identity or additional login was introduced.

Confirm the 30-day policy before rollout. Retained expired files require operator handling. Plan backup restoration, disk capacity and retention. The server still uses synchronous file writes and full views. Measure long games, slow networks and concurrent rooms before setting production capacity. No deployment success, complete device coverage or security certification is claimed.
