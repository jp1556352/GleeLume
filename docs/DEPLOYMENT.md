# Deploying GleeLume and Clue & Seek

## Current free prototype deployment

The GleeLume hub remains on GitHub Pages at https://jp1556352.github.io/GleeLume/.
Its default game backend is the Render web service https://gleelume-mystery.onrender.com
(Frankfurt, single free instance, Node 22). The server also hosts the hub and phone
controllers. Render terminates TLS and clients use secure WebSockets at /ws.
GitHub Pages uses the configured public backend; local development remains same-origin.

Game state is stored separately in the GleeLume Supabase project (London).
The server-only REST adapter selects it when GLEE_STORAGE_URL, GLEE_STORAGE_KEY
(a publishable key) and GLEE_STORAGE_TOKEN (a separate 256-bit credential) are
configured. The token is held only in Render's environment; the database RLS
policies check its hash. The browser cannot read private game saves with the
publishable key alone. The startup probe verifies database access and /health
reports storage mode/readiness. No acknowledgement is sent before a committed
save; uncertain writes fail closed until the server restarts. Local development
continues to use the original atomic file store when these variables are absent.

This is a free **validation** deployment, not a production service. Cold starts,
free plan quotas, Supabase inactivity pausing and the existing 30-day session
inactivity limit apply. Keep one instance and avoid redeploying during an active
game; multi-instance coordination is not implemented. Do not store resident
names or sensitive information. Review retention, data backups and real-device
accessibility before a care-home pilot.

Earlier deployment instructions below remain relevant for local play and
alternative hosts.

The project has two parts with different hosting needs:

| Part | Files | Hosting need |
| --- | --- | --- |
| Static front end (hub, TV host app, phone controllers) | `index.html`, `hub.css`, `hub.js`, `clue-and-seek/`, `Rise_and_Roll`, `assets/`, `favicon.ico`, `mystery/`, `rise-roll/`, `shared/` | Any static host, including GitHub Pages. |
| Authoritative game server | `server/` (+ `shared/` and the static files it also serves) | **Node.js 22+ (tested on 26), WebSocket support, a public HTTPS URL and persistent disk.** |

**A static host alone cannot run a game.** The TV and phones need the WebSocket
endpoint at `/ws` for live state, private hands, reconnect and save/resume. GitHub
Pages has no server-side runtime, so a public multiplayer deployment needs a Node
host for the backend (Option A or Option B below). Everything works fully on a
local machine or LAN with no hosting at all (see the README).

Rise & Roll uses the same `/ws` endpoint, with separate game-session IDs and one
shared-phone pairing per game. Its host can reconnect after a browser refresh
while the in-memory session remains live. Rise & Roll sessions expire after 15
minutes and do not survive a server restart; persistent disk and Supabase storage
currently apply to Clue & Seek only. The Rise & Roll QR link points to
`/rise-roll/controller.html` on the configured game server.

---

## Environment variables (server)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | TCP port to listen on (most platforms set this for you). |
| `HOST` | `0.0.0.0` | Interface to bind. Use `127.0.0.1` when a local reverse proxy terminates TLS. |
| `PUBLIC_BASE_URL` | *(empty)* | The public origin players use, e.g. `https://gleelume.example.org`. Used to build controller QR links for Clue & Seek and Rise & Roll. If empty, the server guesses from the request's Host header or its LAN IP, which is fine locally but **must be set in production**. No trailing slash. |
| `DATA_DIR` | `server/data` | Where saved games are written (`<DATA_DIR>/games/<gameId>.json`). Point it at a persistent disk in production. |
| `AI_STEP_MS` | `1200` | Pause between automated AI actions, in milliseconds. Lower values make AI turns faster. |

Start commands:

```powershell
cd server
npm ci --omit=dev
npm start            # node src/server.mjs
```

or from the repository root: `node server/src/server.mjs`.

Health check: `GET /health` returns `200 {"ok":true,"service":"gleelume-wrenfield","games":<n>,"time":"…"}`.
Other methods get `405`.

---

## Option A — one Node host serves everything (recommended)

Deploy the whole repository to a Node host that gives you a public HTTPS URL and a
persistent disk (Render, Railway, Fly.io, a VPS with Caddy/Nginx, etc.).

1. Create a **Web Service** (not a static site) from the GitHub repo.
2. Root directory: `server` (or repository root) — build command `npm ci --omit=dev` in
   `server`, start command `node src/server.mjs` or `npm start`. The server locates
   the site files two levels above `server/src`, so the repository root must be
   present in the checkout (it always is).
3. Environment:
   - `PUBLIC_BASE_URL=https://<your-public-host>` (no trailing slash)
   - `DATA_DIR=/data` (or whatever path your persistent disk is mounted at; create
     a persistent disk/volume and mount it there)
   - `AI_STEP_MS=1200` (optional)
   - leave `PORT` to the platform if it sets one.
4. Health check path: `/health`. Make sure WebSocket upgrades on `/ws` are allowed
   (the major Node platforms do this automatically).
5. Open `https://<your-public-host>/` on the TV. Invite links and QR codes will
   point at the same host.

### Behind your own reverse proxy (Caddy / Nginx)

Run the server on `HOST=127.0.0.1 PORT=8080`, then terminate TLS at the proxy.

Caddy (WebSocket proxying is automatic):

```caddyfile
gleelume.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Nginx (WebSocket needs the upgrade headers; long timeouts help long games):

```nginx
server {
    listen 443 ssl;
    server_name gleelume.example.org;
    # ssl_certificate ...; ssl_certificate_key ...;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
    }
}
```

The browser blocks insecure `ws://` from an `https://` page, so **TLS is required**
for public multiplayer: the apps automatically use `wss://` when the page is served
over HTTPS. The server's CSP (`connect-src 'self' ws: wss:`) allows this.

### Persistence, scaling and operations

- Games are stored as one JSON file per game in `${DATA_DIR}/games/<gameId>.json`,
  written atomically (temp file + rename) after every committed action. The recent
  action-id log used for duplicate protection is stored in the same file.
- **Run a single instance.** Live sockets and timers are in process memory and the
  store is file-based; there is no shared session layer for horizontal scaling.
- **Back up** `DATA_DIR` if games matter. **Clean up**: saved games never expire
  automatically, so prune old files (with the server stopped) when disk use matters.
- No accounts, cookies or personal data are stored; team names and game state are
  the only content. Treat invite tokens in saved files as secrets.
- The server sends `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Permissions-Policy` on every response and a strict `Content-Security-Policy` on
  HTML. Static serving is restricted to an allow-list (`index.html`, `hub.css`,
  `hub.js`, `assets/`, `mystery/`, `shared/`, `favicon.ico`); `server/`, `tools/`,
  `docs/`, `.git/`, dot-files and data are never served.

---

## Option B — GitHub Pages (static) + separate Node backend

GitHub Pages can host the hub and the game pages, but it cannot host `/ws`. To make
the Pages copy playable you need a backend from Option A as well, and the static
copy must be told where it is.

1. Deploy the Node server somewhere public with `PUBLIC_BASE_URL=https://<backend-host>`
   (Option A). It keeps serving the game files too, including the controller pages
   that QR codes open.
2. Set the public Actions repository variable `GAME_SERVER_URL` to the HTTPS
   backend origin. The assembly step writes it only into the published copy.
   Never put credentials in this setting. Alternatively edit `mystery/js/config.js`:

   ```js
   window.GLEELUME_CONFIG = {
     gameServerUrl: 'https://<backend-host>',
   };
   ```

   With an empty setting, github.io shows a missing-server notice. Other hosts use their own origin (same-origin `/ws`
   and `/mystery/controller.html`). When it is set, the TV and controllers open the
   WebSocket at `${gameServerUrl}/ws` and invite links use the server's
   `PUBLIC_BASE_URL`.
3. Select **Settings → Pages → GitHub Actions**. Run the Pages workflow on
   main after configuring the variable. Verify the artifact locally with
   `node --test tools/pages.test.mjs`.
4. The hub is then at `https://<owner>.github.io/GleeLume/` and the game at
   `https://<owner>.github.io/GleeLume/Rise_and_Roll/`. Clue & Seek is at
   `https://<owner>.github.io/GleeLume/clue-and-seek/`. Rise & Roll's URL omits
   `index.html`; GitHub Pages normalizes its directory URL to a trailing slash.
   The entry page points at the existing game assets.
   Because game assets remain in their original folders, paths still work under
   both the domain root and the `/GleeLume/` project sub-path.

Notes:

- A Pages-only deployment with `gameServerUrl: ''` shows the hub and pages but
  **cannot start multiplayer**: creating a game needs the WebSocket server.
- If you would rather open controller pages from the Pages site than from the
  backend, the Pages copy of `mystery/js/config.js` must still contain the
  `gameServerUrl` value (it is the same file), and `PUBLIC_BASE_URL` on the backend
  should then be set to `https://<owner>.github.io/GleeLume`, including the project path.
- GitHub Pages does not let you set response headers, so the CSP and other security
  headers described above apply only to pages served by the Node server. The Pages
  copy is still fully static (no inline event handlers, scripts only from self).

---

## Local / LAN play (no hosting)

- `npm start`, then open `http://localhost:8080/` on the shared screen.
- Phones on the same Wi-Fi use the laptop's LAN address (printed at startup, e.g.
  `http://192.168.1.20:8080/`). If the TV was opened at `localhost`, the server guesses the LAN address,
  which may select the wrong interface — open the TV page on the LAN
  address (or set `PUBLIC_BASE_URL=http://192.168.1.20:8080`) before sharing QR codes.
  The lobby also shows each seat's full link so it can be typed manually.
- Windows Firewall may ask to allow Node.js on private networks the first time.
- Browsers treat `http://192.168.x.x` as a non-secure context but `ws://` to a LAN
  address from an `http://` page is allowed; only public sites must use HTTPS/WSS.

---

## Original deployment history (see [audit](AUDIT.md) for current checks)

- **GitHub Pages is enabled** for `https://jp1556352.github.io/GleeLume/`
  (source `main` / root initially, then switched to the **GitHub Actions**
  build type with `.github/workflows/pages.yml`, which assembles `_site/` via
  `tools/assemble-site.mjs` and runs the official configure/upload/deploy
  Pages actions).
- **First deployment was not executed by GitHub during the build session.**
  The legacy Pages builds stayed in `building` (the first README-only build
  was marked errored only when a newer push superseded it), and every Actions
  run stayed `queued` with no runner assignment. A temporary repository
  self-hosted runner was registered on the build machine, came online with
  matching labels (`self-hosted`, `windows`, `x64`, `ubuntu-latest`,
  `wrenfield`), but GitHub never delivered a job message to it; it was
  unregistered and removed afterwards. GitHub's status page reported all
  systems operational, the repository is public, Actions permissions are
  enabled and the token had `repo` + `workflow` scopes. This pattern indicates
  an account/repository-side provisioning hold (for example new-repository
  abuse review or an unverified account email) rather than a problem with the
  site or workflow. **Owner action:** check the GitHub account email
  verification and any Actions/Pages notices, open the **Actions** tab and
  re-run the “Deploy GleeLume static site to GitHub Pages” workflow (or push
  an empty commit); it will publish automatically. The target URL is
  <https://jp1556352.github.io/GleeLume/>.
- **The full multiplayer game is verified locally and on the LAN:**
  `cd server; npm ci; npm start` then open `http://localhost:8080/` (or the
  printed LAN URL). The complete Playwright E2E suite drives the real server
  over WebSockets (161/161 checks; see the report).
- **The public multiplayer backend is not deployed** (DEP-1): Pages is
  static-only, and no Node host credentials were available. Deploy the
  `server/` app to any Node host with persistent disk and set
  `PUBLIC_BASE_URL`; then either serve everything from that host (Option A)
  or point `mystery/js/config.js` at it for the Pages copy (Option B).

