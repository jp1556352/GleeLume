# GleeLume Walkabout

Wrenfield Estate is a continuous first-person walk. Open **Walkabout** from the library, or open `/walkabout/` on the existing GleeLume server. The estate starts beside the fountain in clear afternoon daylight, with sound muted. There is no timer. Every game still opens directly from the library.

![The fountain, gardens and entrance to Wrenfield Hall](../walkabout/courtyard.jpg)

## For residents and care staff

- **Walk and look around.** Hold ↑ or W to go forwards and ↓ or S to reverse. A and D step sideways. Turn with ← and →. Drag the scenery with a finger or mouse to look around. Hold the on-screen arrows for touch movement. Help can show the buttons on a shared screen.
- **Visit a place.** Select a number or its named button on **Map**. The red arrow marks your position and facing direction. Doors open automatically. All furnished rooms in the manor are accessible from the ground floor. Choose **Hall gallery** on the map for a step-free route upstairs, and **Wrenfield Hall** to return to the front path.
- **Let the screen lead.** **Guided walk** starts at the fountain and visits the four attractions. Pause and resume at any point. Press **Stop walk**, move, turn or drag to take over. You can stay in the grounds afterwards.
- **Rest or leave.** **Pause** or Escape stops movement and sound. Return to the fountain if you lose your way. **Return to GleeLume** opens the library. Fullscreen is available on supported displays, including through Settings on small screens.

| From the courtyard | What you can explore |
| --- | --- |
| North to Wrenfield Hall, inspired by Clue & Seek | Entrance hall, library, dining room, kitchen, drawing room, study, conservatory, bedrooms, stairs and upper gallery |
| West to the village shop, inspired by Market Basket | Produce stands, chilled displays, baskets, aisles and checkout. The other village shopfronts are scenery. |
| South to the garden board, inspired by Rise & Roll | Walk across all 100 numbers from any edge. Snakes and ladders are decorative. The two large dice can be nudged and reset automatically when clear. |
| East to the pavilion, inspired by Slide & Solve | Mosaic panels, geometric sculptures, completed pictures and seating |

Follow the outer paths to the orchard, glasshouse, woodland, lily pond and lake bridge. No activity or interaction is required. The optional **Games QR** button opens a game selection panel. Scan the labelled code beneath the game you want to open on the phone. All four codes appear together. The shared screen stays in Walkabout. The phone may ask you to tap the browser link. Multiplayer games use their usual setup and pairing screens.

### Comfort and sound

Open **Settings** and choose a section. Changes apply when you return to the walk. Use **Reset settings** to restore the defaults.

- **Walking and comfort** adjusts speed from 0.65 to 3.5 m/s, turn sensitivity, field of view from 48° to 90°, touch buttons and reduced motion. A new visitor inherits the system motion preference. Reduced motion removes decorative movement and excess smoothing. The optional guided walk still moves and turns.
- **Picture quality** changes the preset, draw distance and shadows. Start with Low if movement stutters. Low disables shadows. The 3D view needs WebGL 2. The fallback page links back to the library.
- **Weather** offers clear, partly cloudy, overcast, light rain, heavy rain, gentle snow, morning mist and wind. Set intensity and particle density separately, choose automatic changes about every 110 seconds, or turn effects off. Selecting a sky stops automatic changes.
- **Time and light** sets the hour, advances a full day in 5–120 minutes, or holds daylight fixed at noon. Selecting a time stops progression. The time and weather controls ease between conditions.
- **Sound** controls master volume, environmental sounds, weather and footsteps. Use the speaker button to mute everything. Browser audio starts only after interaction. A hidden tab pauses the walk.

Preferences are saved in this browser under `gleelume.walkabout.preferences.v1`. If storage is blocked, they last for the visit. No account, resident details, location tracking, microphone or analytics service is needed.

### Optional phone steps

1. Open **Pause → Connect a phone**. Scan the private QR code with one phone. Use the existing HTTPS game service for motion permissions. A loopback-only preview cannot pair a separate device.
2. Select a place on the phone. Close the pairing panel on the big screen. Choose **Start step tracking** on the phone if wanted. The phone estimates movement and sends step counts along the chosen virtual route. It does not track physical position or heading.
3. For setup, use the labelled test steps on either device. **Choose or test a phone path here** on the shared screen can select a destination and queue test steps. Close the panel to see the movement. The host can pause counting, resume or disconnect. Manual movement takes over an active route.
4. The phone can finish sending steps before the view reaches the door. Let the view catch up or take over manually. The destination always remains in Walkabout.

Only this option uses the existing WebSocket service. Pairing credentials stay in the URL fragment until the controller reads and clears it. Tab storage supports reloads when permitted. Keep the QR and link private. There is no pairing token in public state. The server limits step batches to 1–10, verifies roles and allowed destinations, and expires inactive phone sessions after 15 minutes. A server restart loses the phone session. Ordinary exploration is independent of that session.

## Implementation

The estate uses metres. Positive Y is up, north is negative Z, and a building’s front faces local positive Z. Its yaw is in radians. The accessible terrain extends roughly 82 metres either side of the courtyard. All geometry is built locally in JavaScript. Interior and exterior models share the same scene and coordinate system.

| System | Sources under `walkabout/` |
| --- | --- |
| Application, menus and persistent preferences | `index.html`, `host.js`, `ui.mjs`, `estate.css`, `settings.mjs` |
| Manual movement, guided routes and map travel | `input.mjs`, `movement.mjs`, `navigation.mjs` |
| Optional controller and pairing | `phone.mjs`, `controller.html`, `controller.js`, `style.css` and `server/src/walkabout.mjs` |
| Attraction registry and construction | `world.mjs`, `estate.mjs`, `build.mjs`, `attractions/` |
| Terrain, paths and landscaping | `grounds.mjs`, `foliage.mjs` |
| Collision handling and movable dice | `physics.mjs` uses a spatial grid of oriented solid rectangles, slope surfaces and Cannon-es rigid bodies. The visitor moves in short substeps with gravity, surface-dependent damping and recovery at the fountain. |
| Rendering and performance | `render.mjs`, `batch.mjs`, `materials.mjs` manage Three.js, shared materials, instancing, culling, texture loading, shadows, reflections and adaptive resolution. |
| Time, weather and sound | `time.mjs`, `sky.mjs`, `lighting.mjs`, `weather.mjs`, `atmosphere.mjs`, `audio.mjs` |

### Checklist for every new GleeLume game

A game is fully integrated only after it has a unique, tested Walkabout attraction. Keep its library link independent. The registry contains no game-launch behaviour.

1. Choose a site with a clear approach. The two reserved meadows centred on `(-33, -57)` and `(24, 55)` are each 20 × 18 metres. Remove a used plot from `reserved`, retain space for future sites and route a real path into the existing network in `grounds.mjs`. Keep the centre and one metre on either side clear. Check door swings, sharp turns and sightlines.
2. Add a builder under `attractions/` and export it by name from `attractions/index.mjs`. Follow `shop.mjs` for a building or `board.mjs` for an outdoor site. Use the builder’s local coordinates for models, blocking boxes, surfaces, door leaves, slopes, signs, lights and any recoverable props. Keep moving pieces out of the static batch. Provide a route to every room and a step-free alternative for every level.
3. Add an `attraction({...})` to `destinations` in `world.mjs`. Use a unique ID and the hub path as `gameId`, lowercased with underscores replaced by hyphens and no trailing slash. Supply the name, description, model, centre, dimensions, rotation, scale, floor, icon, sign, direction and phone step count. The interior defaults to the exterior builder, can use a separate builder, or can be null for outdoor sites.
4. Specify `via` waypoints in world coordinates from the fountain and a `setback` for the front marker. The helper computes the entrance, exit, marker and final approach. Check the automatic map entry, stop inside the location, return route, phone controls and signposts. Add a nearby directional post for sites beyond the four courtyard signs. Keep the IDs and routes in sync on the optional server.
5. Declare `audio`, `light`, `decor`, `props` and `assets` to match the model. The builder places the actual props and decorations. Use the interior audio zone for enclosed buildings. Picture IDs refer to local WebP files. Reference new surface maps in `materials.mjs` and document their source and licence. Extend assembly checks for other required files.
6. Add route and threshold tests, including exits, furniture, map travel, reduced motion and the complete guided and phone paths. Test every quality setting, keyboard and touch, static hosting and the existing library. Check for broken assets and console errors. Record any defects and evidence in the issue register before release.

The registry validator runs when building the world and assembling Pages. The test in `tools/estate.test.mjs` compares hub cards against registered games and exercises invalid entries. Update the extraction test if the hub markup changes.

## Reproducing the checks

Use Node 22 or later. Install the repository dependencies with `npm ci --prefix server` and `npm ci --prefix tools`. The report uses Python 3 and `python-docx==1.2.0`. Install it in a development environment with `python -m pip install python-docx==1.2.0`. The site itself has no Python runtime dependency.

Run the following from the repository root. Set `BROWSER_PATH` to a Chromium or Edge executable if needed. Set `WALKABOUT_PYTHON` if the report generator needs a different interpreter. The existing Slide & Solve suite also needs `python` on PATH. For the three-engine check, install the matching Playwright Firefox and WebKit browsers using the local Playwright Core CLI. Omit `WALKABOUT_BROWSERS` for just Chromium.

```powershell
$env:BROWSER_PATH = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node tools/node_modules/playwright-core/cli.js install firefox webkit
$env:WALKABOUT_BROWSERS = 'chromium firefox webkit'
npm --prefix tools run walkabout:check -- --full
npm --prefix tools run walkabout:bench
```

The check command runs Node tests, the 3D browser walkthrough, assembly and Pages tests. The `--full` flag includes the separate Slide & Solve, Rise & Roll and Clue & Seek browser suites. The Pages test also returns to the hub, plays six Market Basket rounds and checks replay. Logs, screenshots and result JSON stay under ignored `tools/artifacts/`.

The checker rebuilds [the Word issue report](../GleeLume-Walkabout-Issue-Report.docx) when a stage fails and at completion. On a failed check, investigate the named local log, record the confirmed cause and resolution in `tools/build-walkabout-report.py`, then rerun the checks. Use `python tools/build-walkabout-report.py` to regenerate from the latest check JSON. The Pages workflow also stops on a failed estate suite and generates a separate issue report artifact. No test report belongs in the published website.

### Verification on 1 January 2027

- On Windows with Node 26, 101 Node and WebSocket tests passed. Coverage included all 100 board squares, doors and visible thresholds, stairs and step-free access, both travel speeds, guided routes and phone steps, terrain, prop recovery, weather, lighting, sound and registry validation.
- Edge completed the Walkabout browser run with six axe scans reporting no violations for the selected WCAG A/AA rules. No page, console or HTTP failures were reported. Tests included keyboard and pointer input, simulated touch, preferences, pause, fullscreen, phone reload, step handling, map markers and fallback. Viewports covered 320 × 640 through 2560 × 1080. Automated checks do not establish accessibility for every visitor.
- The latest full regression run recorded 170 Clue & Seek checks with 31 axe scans, 109 Slide & Solve browser checks and nine Rise & Roll browser checks. Static assembly was served under `/GleeLume/` on loopback. Edge 159.0.4402.78, Firefox 162.0.1 and Playwright WebKit 27.2 each rendered the estate, used the map, walked, changed weather and returned to the hub and Market Basket without requesting a WebSocket.
- Phone tests used browser contexts with local WebSockets and simulated input. WebKit ran on Windows. Physical iPhone, Android, tablet and television checks remain open.

### Measured performance

The benchmark used headless Edge 159 on Windows with Intel Graphics via ANGLE Direct3D 11, a 1280 × 720 viewport and adaptive resolution. Each preset started in a new browser context. It measured five seconds at the fountain in clear weather, then ten seconds on the guided route in heavy rain. Ready time ends at the first rendered frame. Last asset time measures resource response completion. Both use local HTTP. Heap is JavaScript memory after the moving sample and excludes graphics memory.

| Preset | Ready / last asset | Encoded resources | Clear FPS | Rain walk FPS | 95th percentile frame | Longest frame | Heap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 1.09 / 1.19 s | 9.06 MB | 60.0 | 59.7 | 16.9 ms | 66.7 ms | 36 MiB |
| Medium | 1.27 / 1.34 s | 12.94 MB | 60.0 | 58.9 | 16.9 ms | 166.7 ms | 37 MiB |
| High | 1.74 / 1.82 s | 12.94 MB | 60.0 | 59.9 | 16.9 ms | 33.3 ms | 46 MiB |

Low ended at 1154 × 649 internal pixels. Medium and High ended at 1280 × 720. The renderer checks frame rate every two seconds, reduces resolution below 29 FPS and raises it above 51 FPS within the preset budget. Pixel limits are recalculated after resizing or entering fullscreen. Low uses 256-pixel surface textures and no dynamic shadows. Medium uses 512-pixel surfaces and 1024-pixel shadows by default. High keeps the 1K maps, 2048-pixel shadows and occasional local cubemap reflections near water. All three use local compressed images, batched scenery, distance culling and bounded particle counts.

A separate Low run used Edge’s simulated fourfold CPU slowdown on the same GPU. It reached the first frame in 2.24 seconds. Clear weather averaged 53.6 FPS. The 35-second heavy-rain guided sample averaged 54.9 FPS with a 33.3 ms 95th percentile, 200.1 ms longest frame and 38 MiB JS heap. Reproduce with `WALKABOUT_CPU_RATE=4` and `WALKABOUT_WALK_SECONDS=35` set in the environment, then run `node tools/walkabout.bench.mjs low`. These are short measurements. The occasional long frames mean a sustained 30 FPS floor on lower-powered hardware remains unverified.

### Before release

1. On representative lower-powered computers and tablets, record cold and warm loads, sustained frame pacing, memory, device temperature and visual clarity over an extended route. Include transitions indoors, quality changes, rain and dusk. Review the longer frames on those machines.
2. With care staff, check readability from normal TV viewing distance, comfortable movement and turns, the pause and exit controls, step-free navigation, sound levels, touch access, reduced motion and keyboard use. Verify actual QR scanning, motion permissions, slow movement, carrying position, walking aids and any intended treadmill setup separately.
3. Run `node tools/assemble-site.mjs` to make `_site/`. Review the generated build locally under the project prefix. The static experience requires no new services. Retain the existing public HTTPS game server configuration for phone pairing. Deploy matching server code and the shared registry with the existing backend when authorised. Keep private keys and reports out of `_site/`.
4. Obtain owner approval before merging or publishing. After deployment, check the public hub, `/GleeLume/walkabout/`, direct links to all four games, browser console, asset responses, WebGL fallback and a separate phone over HTTPS. See [deployment instructions](DEPLOYMENT.md).

## Art, libraries and licences

- Three.js 0.180.0 and Cannon-es 0.20.0 are bundled as local ES modules under the [Three.js MIT licence](../walkabout/vendor/three-LICENSE.txt) and [Cannon-es MIT licence](../walkabout/vendor/cannon-es-LICENSE.txt). To rebuild the bundles from the locked tool dependencies, run `node tools/build-walkabout-vendor.mjs`. No CDN is needed.
- The 18 surface JPGs are [Poly Haven CC0 assets](https://polyhaven.com/license). Source IDs and filenames match the publisher’s asset records. Original downloads were checked against the sizes and hashes in the file records. Diffuse, packed ambient occlusion/roughness/metalness and OpenGL normal maps are used for [brick](https://polyhaven.com/a/brick_wall_001), [oak and walnut](https://polyhaven.com/a/wood_floor_deck), [cobbles](https://polyhaven.com/a/cobblestone_floor_08) and [sandstone](https://polyhaven.com/a/white_sandstone_bricks). Diffuse maps are used for [lawn](https://polyhaven.com/a/grass_ground), [slates](https://polyhaven.com/a/roof_slates_02), [gravel](https://polyhaven.com/a/gravel_floor), [tiles](https://polyhaven.com/a/floor_tiles_06), [hedge](https://polyhaven.com/a/leafy_grass) and [plaster](https://polyhaven.com/a/white_plaster_02).
- Building geometry, furniture, signs, board, planting, sky, weather, water and wildlife are authored in code. The library card shows the rendered estate. Gallery pictures reuse the existing GleeLume Slide & Solve WebP files. The existing Atkinson Hyperlegible and Fraunces fonts have SIL Open Font Licence texts under [assets/fonts](../assets/fonts/). The environmental sounds are synthesised with Web Audio. No recorded music, third-party tracking or paid asset service is used.
