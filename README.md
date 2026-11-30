# Dragon Survival

A local, third-person multiplayer 3D survival game for desktop browsers. Choose a species and hatch region, hunt living wildlife, share or contest finite carcasses, find water, and grow from a 12 kg hatchling into an elder dragon. Every life starts fresh. Mass determines island rank. Unoccupied local dragon slots are filled by autonomous AI dragons.

## Play locally

Use Node.js 24 or newer, npm, and a desktop browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open [the local island](http://127.0.0.1:5173). Select one of five species and hatch in South Coast, Great Valley, Wildwood, Frostpeak, Ashlands, or Reedmarsh. Open the same URL in a second browser window and hatch another dragon to try multiplayer. The local authority runs on port 8787. Its [health endpoint](http://127.0.0.1:8787/health) reports protocol version, ticks, players, wildlife, remaining nutrition, and habitat replenishment.

For a local compiled build:

```sh
npm run build
npm start
```

Open [the compiled game](http://127.0.0.1:8787). The authority binds to IPv4 loopback. `DRAGON_PORT` changes the server port. `DRAGON_CAPACITY` accepts 1–100, with 50 as the default ceiling. Set `DRAGON_BOTS=0` and use a separate `DRAGON_DB` path for a human-only practice island.

### First hunt

Start in South Coast and look for rabbits in and around the meadow. Aim down toward small prey, hold breath from a distance, or bite up close. Hold **E** when the remains are within bite reach. The feeding meter shows the portion already eaten and the food still available. A kill leaves food. Each bite from the carcass grants nutrition even when your food reserve is full. Hold **E** at the blue ripple to drink from a lake, river, or the ocean. You can also drink while swimming. Wolves pursue small dragons, and injured cattle can charge.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Camera-relative motion on the ground, acceleration/brake and bank in air |
| Mouse and wheel | Aim, steer, and adjust chase camera distance |
| Shift | Sprint on land or boost in flight. Takes priority over breath |
| Space | Take off or toggle assisted landing |
| Hold C | Crouch on the ground or glide in the air |
| Left mouse | Charge briefly, then sustain breath |
| Right mouse or V | Bite, or strike during a fast dive |
| Z | Sweep behind you and interrupt a nearby dragon's breath |
| B | Wing buffet, with a shove against smaller targets |
| Hold E | Feed from remains or forage, or drink from reachable water |
| G | Pick up or drop a small carcass |
| Left Ctrl | Dodge on land or in flight. Use a movement key to choose a direction |
| Q | Pulse scent for a short-lived direction to nearby prey, carcasses or freshwater |
| R | Roar audibly to nearby creatures and players |
| Hold Tab | Show the full mass leaderboard |
| M | Open the terrain map. Scroll or use its buttons to zoom, and drag or use arrow keys to pan |
| Escape | Release the pointer and open flight settings or safe logout |

The amber breath guides and blue bite arc show reach. A smaller marker on a creature shows the predicted contact point. A solid impact flash and an amber chip on the creature’s health bar show confirmed damage. The full rail represents maximum health. Damage numbers are optional in Flight controls and group repeated breath hits into a single readout. The bite ring fills during recovery. If pointer lock is unavailable, hold middle mouse and drag to aim. The settings include key rebinding, sensitivity, field of view, inversion, shadows, resolution, and master and effects volume. The island keeps running while the menu is open. The ringed basalt effigies on South Coast remain available for combat practice.

A gold chevron points toward a dragon charging breath in your direction. It turns red when that breath can hit you. Dodge sideways to leave the cone, or hold Shift to open distance as the attacker slows. Dodge spends stamina and reduces direct breath damage during the burst. Its ring refills when the cooldown ends. If the attacker closes in behind you, press **Z** to deal damage and stop their breath long enough to get away.

### Explore the island

Look for rising air streams and glide through them to climb and recover stamina. Walking or landing in deep water starts swimming. Head for a gentle bank or take off with Space if you have enough stamina. Carrying prey slows you and occupies your mouth. Stop moving on dry ground after combat to rest automatically. Resting restores health faster with enough food and water, especially at natural nests. Crouch in dense brush or take a low rock passage to break line of sight.

The north-up minimap shows nearby terrain, water, and your heading. Island rank uses dragon colors and shows mass in kilograms.

The map shows permanent terrain and landmarks, freshwater, and your own position. Footprints and audible roars are local cues. The weather and 35-minute day follow the island clock. Walk into plants shorter than your dragon to flatten them. Knocked-down plants sprout again. Give the glowing cinder vents a wide berth.

## Save and continue

Use **Safe logout** from the pause menu. Land, stop moving, and wait for 15 seconds. Combat blocks saving for 25 seconds. A disconnected dragon stays in the world for at least 30 seconds and can still be attacked. Choose **Reconnect to your dragon** to take control of the same life, or **Continue dragon** after the server has safely saved it.

The local server uses `data/island.sqlite` by default. Set `DRAGON_DB` to a separate path for experiments or restored backups. Guest identity is tied to an HttpOnly cookie in this browser. Clearing site data or switching browser profiles creates a new guest. See [save and recovery details](docs/PERSISTENCE.md).

## Verify locally

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
node tools/calibrate-growth.ts valley
node tools/calibrate-traversal.ts
node tools/calibrate-combat.ts
```

The browser suite uses an installed Chromium browser and isolated guest profiles. Override detection with `DRAGON_BROWSER`, or force SwiftShader with `DRAGON_SOFTWARE_RENDERER=1`. It starts temporary loopback servers and captures screenshots in `artifacts/`. The offline calibration advances the same authority with ordinary ground movement, aiming, attacks, feeding and drinking inputs. See [test results](docs/TEST_PLAN.md), [balancing](docs/BALANCING.md), and [performance](docs/PERFORMANCE.md).

## Project layout

- `apps/client` contains Three.js rendering, controls, UI and browser networking.
- `apps/server` contains the fixed-step authority, wildlife ecology, combat, survival and WebSocket transport.
- `packages/shared` contains versioned protocol, tuning, terrain and shared movement.
- The [handoff](CODEX_HANDOFF.md) defines the full design. See the [roadmap](docs/ROADMAP.md), [decision log](docs/DESIGN_DECISIONS.md), [known issues](docs/KNOWN_ISSUES.md) and [asset manifest](assets/ASSET_LICENSES.md).


## Cloudflare deployment

The [dragon-io Worker](https://dragon-io.james-kintzing.workers.dev) deploys from the linked GitHub main branch. The Wrangler configuration builds the game, serves the Vite assets and routes `/world`, `/health`, and `/guest` to an eight-slot SQLite-backed Durable Object. It uses the same guest/save logic as the local Node server.

Run local Cloudflare emulation and a two-browser smoke test in separate shells:

```sh
npx --yes wrangler@4.169.1 dev --ip 127.0.0.1 --port 8791
node tools/smoke-cloudflare.mjs http://127.0.0.1:8791
```

Use the production origin as the smoke test argument after a successful production build. The complete survival browser test can also target a fresh Wrangler arena through the `DRAGON_TEST_URL` environment variable.
