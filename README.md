# Dragon Survival

A local, third-person multiplayer 3D survival game for desktop browsers. Choose a species and hatch region, hunt living wildlife, share or contest finite carcasses, find freshwater, and grow from a 12 kg hatchling into an elder dragon. Every life starts fresh. Mass determines island rank.

## Play locally

Use Node.js 24 or newer, npm, and a desktop browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open [the local island](http://127.0.0.1:5173). Select one of five species and hatch in South Coast, Great Valley, or Wildwood. Open the same URL in a second browser window and hatch another dragon to try multiplayer. The local authority runs on port 8787. Its [health endpoint](http://127.0.0.1:8787/health) reports protocol version, ticks, players, wildlife and carcass counts.

For a local compiled build:

```sh
npm run build
npm start
```

Open [the compiled game](http://127.0.0.1:8787). The authority binds to IPv4 loopback. `DRAGON_PORT` changes the server port. `DRAGON_CAPACITY` accepts 1–100, with 50 as the default ceiling.

### First hunt

Start in South Coast and look for rabbits in and around the meadow. Aim down toward small prey, hold breath from a distance, or bite up close. Approach the remains and hold **E** when you see the feeding prompt. A kill leaves food. Each bite from the carcass grants nutrition even when your food reserve is full. Seek a freshwater bank before the Water bar empties and hold **E** when the drinking prompt appears. Wolves pursue small dragons, and injured cattle can charge.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Camera-relative motion on the ground, acceleration/brake and bank in air |
| Mouse and wheel | Aim, steer, and adjust chase camera distance |
| Shift | Sprint or boost |
| F | Take off or toggle assisted landing |
| Hold C | Glide |
| Space or left mouse | Sustained breath |
| Right mouse or V | Bite |
| Hold E | Feed from remains or drink at a freshwater bank |
| Hold Tab | Show the full mass leaderboard |
| Escape | Release the pointer and open flight settings |

If pointer lock is unavailable, hold middle mouse and drag to aim. The settings include sensitivity, field of view, inversion, shadows and render resolution. The island keeps running while the menu is open. The ringed basalt effigies on South Coast remain available for combat practice.

## Verify locally

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
node tools/calibrate-growth.ts valley
```

The browser suite uses an installed Chromium browser and isolated guest profiles. Override detection with `DRAGON_BROWSER`, or force SwiftShader with `DRAGON_SOFTWARE_RENDERER=1`. It starts temporary loopback servers and captures screenshots in `artifacts/`. The offline calibration advances the same authority with ordinary ground movement, aiming, attacks, feeding and drinking inputs. See [test results](docs/TEST_PLAN.md), [balancing](docs/BALANCING.md), and [performance](docs/PERFORMANCE.md).

## Project layout

- `apps/client` contains Three.js rendering, controls, UI and browser networking.
- `apps/server` contains the fixed-step authority, wildlife ecology, combat, survival and WebSocket transport.
- `packages/shared` contains versioned protocol, tuning, terrain and shared movement.
- The [handoff](CODEX_HANDOFF.md) defines the full design. See the [roadmap](docs/ROADMAP.md), [decision log](docs/DESIGN_DECISIONS.md), [known issues](docs/KNOWN_ISSUES.md) and [asset manifest](assets/ASSET_LICENSES.md).


## Cloudflare deployment

The Git-linked Worker is [dragon-io](https://dragon-io.james-kintzing.workers.dev). Its root Wrangler configuration builds the workspace, serves the Vite assets, and routes `/world` and `/health` to one SQLite-backed Durable Object. This class is eligible for Workers Free. The Cloudflare arena admits eight simultaneous dragons, ticks while sockets are connected, and drops idle connections after 60 seconds. Guest lives and world state remain in memory and reset if the object restarts.

Run local Cloudflare emulation and a two-browser smoke test in separate shells:

```sh
npx --yes wrangler@4.169.1 dev --ip 127.0.0.1 --port 8791
node tools/smoke-cloudflare.mjs http://127.0.0.1:8791
```

Use the production origin as the smoke test argument after a successful production build. The complete survival browser test can also target a fresh Wrangler arena through the `DRAGON_TEST_URL` environment variable.
