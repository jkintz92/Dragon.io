# Milestones 0–1 verification

## Automated checks

| Command | Coverage |
| --- | --- |
| `npm ci` | Install the pinned dependency tree from the lockfile |
| `npm run typecheck` | Shared, client, server and TypeScript tests |
| `npm test` | Ground and sprint, takeoff, depleted stamina glide, assisted landing, terrain and tree clearance, valid melee and breath contacts, terrain occlusion, cooldown and energy, protocol validation, two WebSocket clients, stale/oversized input and slot release |
| `npm run build` | Compile server and bundle client |
| `npm run test:browser` | Serve the built client to two isolated Chromium guests, drive the actual keyboard controls, compare same-tick snapshots, and record WebGL screenshots |

## Repeatable human playtest

1. Open the local island in two windows, choose distinct colors, and join both. Confirm both windows count two dragons and that you can steer either avatar independently.
2. Approach the center effigy. Tap or hold right mouse to bite, then hold Space from farther out to breathe fire. Check the effigy's hit reaction and the local reserves. Move out of range or behind a trunk and repeat.
3. Take off with F. Use the mouse to pitch up slightly, hold Shift for a burst, and practice steering with A/D. Hold C to glide, then press F to guide a landing. Aim for a meadow or beach and try taking off again. Land near a tree without getting stuck.
4. Explore the coast and forest. Try the scroll-wheel extremes and change field of view. Pay attention to the silhouette, wing folding, foot contact, and camera obstruction near trees. Test visual quality on the intended hardware with shadows both on and off.
5. Press Escape while moving. Confirm that the pointer releases, inputs clear, and the other guest continues playing. Change a setting, resume and confirm that the value persists after a reload.
6. Attack the other dragon and verify its health changes only on confirmed contact. Defeat it and confirm it can take another life with a fresh identity.

A browser context uses a normal WebGL game client in an isolated profile. Browser automation measures snapshot agreement and takes rendered frames. Perceived camera comfort, wing and terrain clipping over a full traversal, and growth-scale camera comfort require playtesting.


## Recorded results

- Lockfile install passed with `npm ci --offline --no-fund --no-audit --cache "$env:TEMP/dragon-npm-cache"` using previously downloaded registry packages.
- `npm run typecheck`, `npm test` (6 tests), and `npm run build` passed on Node.js 24.19.0 and npm 11.17.0. A regression case verifies that assisted descent clears a tree collider before it lands.
- `npm run test:browser` passed on Chromium 158 with Intel Iris Xe hardware rendering and shadows active. Two isolated guests exchanged matching same-tick position and attack states. The test drove takeoff, glide and landing in both contexts, hit the same effigy with breath and melee, exercised mouse aim, Escape and focus loss, and verified storage of the inversion setting. Three screenshots were reviewed for anatomy, ground contact, lighting and wing posture.
- The software-rendered run also passed the multiplayer and keyboard gameplay scenarios. See [performance](PERFORMANCE.md) for measured differences.
- `npm run dev` and `npm start` both started successfully. Local health returned protocol 1, progressing ticks and the configured 50-slot ceiling. Full normal-session hardware testing across growth sizes and 50/100-player capacity validation are outstanding.

## Milestone 2 recorded results

- `npm run typecheck`, `npm test` (11 tests) and `npm run build` passed. New tests cover five selectable species, safe broad-region hatchling placement, real prey death, concurrent feed conservation at full food reserve, drinking, regeneration, starvation and dehydration recaps, corpse expiry/replacement, stage thresholds and growth beyond elder.
- `npm run test:browser` passed both suites on Chromium 158 with Intel Iris Xe acceleration. The survival suite drove two independent browser profiles through real mouse/key intents. One guest hunted a rabbit, each ate from the same finite carcass, and both saw matching food and rank snapshots. The second guest drank at Coastwater, died to the first guest’s breath, rendered the death recap and rehatched at 12 kg with a fresh life ID. The first guest observed the one corpse and the removal of the defeated life from the leaderboard. The flight and input-release suite passed under protocol 2.
- `node tools/calibrate-growth.ts coast` ended in dehydration after 9:52. `node tools/calibrate-growth.ts valley` produced a 480.06 kg Adult after 23:21 of simulated time. See [balancing](BALANCING.md) for the workload, repeat instructions and limitations.
- `npm start` started the compiled build on loopback. The root route returned HTTP 200 and the health endpoint reported protocol 2, 41 wildlife and progressing 20 Hz ticks.

## Cloudflare deployment verification

The linked Workers Free build succeeded on GitHub commit `bb16f6a`. On the public Worker, two isolated Chromium profiles joined, shared one arena, hunted and fed from the same carcass, drank, fought and rehatched. The follow-up fix ignores stale inputs from a defeated life so the death recap stays visible until the player chooses their next action.

## Milestone 3 recorded results

- `npm run typecheck`, `npm test` (15 tests), `npm run build`, and `npm run test:browser` (both suites) passed. The unattended arena test measured autonomous feeding, drinking, kills, deaths, takeoffs and replacement. Admission tests cover mixed stages, safe AI replacement and full-capacity rejection.
- The browser suite verified both attack readouts appear with ranges, breath and bite damage display only after confirmed hits, and same-tick replication still works. The two-guest survival regression completed through defeat and rehatching.
- `node tools/smoke-cloudflare.mjs http://127.0.0.1:8787` passed on the local 50-slot competitive build. Independent browsers joined amidst AI, saw the AI ranks, and observed matching authoritative movement.
- `node tools/benchmark-island.ts` ran 90 simulated seconds of roaming and a crowded carcass scenario. See [performance](PERFORMANCE.md) for timing and population counts. Sustained network load and 100-slot validation remain later gates.

## Milestone 4 and visual combat results

- `npm run typecheck`, `npm test` (19 tests), `npm run build`, and `npm run test:browser` (all three suites) passed.
- Two local Chromium guests confirmed the text-free aim markers and actual breath/bite impact flashes. The survival regression still completed hunting, shared feeding, drinking, combat, a terrain-only death lookout, and immediate rehatching. The defeated browser received no live world snapshots while viewing the lookout.
- The continuity browser suite used an actual SQLite database. It checked the protected guest cookie, refusal of a second controller from the same browser profile, movement cancelling a save, saved dragon identity after both browser and authority restart, a persisted keybind and reconnect to the same active life.
- Automated SQLite and simulation coverage included mass and reserve restoration, wildlife and carcass state, rejection of combat logout, damage while disconnected, both deaths committed together, and cosmetic unlocks surviving a fresh hatchling.
- `node tools/smoke-cloudflare.mjs http://127.0.0.1:8791` passed with two Chromium clients against the local Wrangler emulator and its SQLite Durable Object. This milestone was not pushed to the live Worker.

## Milestone 5 recorded results

- Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:browser`. The 24 automated tests include all six hatch regions, real shelter and shoreline collision, swim entry and exit, updraft climb and stamina, cinder hazard damage, time-limited tracks and scent, wildlife and forage replenishment, and checkpointed vegetation damage and regrowth.
- The four local Chromium suites use two independent browser contexts for multiplayer scenarios. Same-tick frames showed matching weather, roar, rest, movement and attack states. A seeded late-night checkpoint exercised rain and mountain visibility. Guests used the terrain map, hunted, picked up and dropped the same carcass, shared the remaining food, drank, rehatched, swam and returned to dry land. The continuity suite still exercised a SQLite restart.
- Reviewed rendered images of flight, the map, rain in Frostpeak and swimming at Coastwater. The adult calibration used the fixed-step Arena with ordinary flight and landing intents. It landed 2,735 m from the start after 2 minutes 12 seconds with 15.8% water. See [performance](PERFORMANCE.md) for the route and 50-slot ecology workloads.

- Two Chromium guests joined the local Wrangler 4.169.1 preview and observed identical movement on the same authoritative tick. The Windows sandbox blocked Wrangler from bundling files through its AppData cache path, so this run used the repository's esbuild executable and Wrangler's local prebundled mode with the same assets and Durable Object binding.

## Milestone 6 recorded results

- Type checking, the build, and all 29 automated tests passed. The new combat tests verify confirmed hit amounts, health concealment, directional wing injuries, safe gliding with an injured wing, the rear tail strike, buffet displacement, one committed dive hit, and collision cooldowns. They also verify hydration from lake, river, and open-ocean surfaces.
- All four Chromium browser suites passed with independent multiplayer guests. Both guests saw the same health decrease on the same tick. The attack preview appeared before the shot. The impact flash and optional damage number appeared on contact. The survival run exercised hunting, shared finite feeding, carry and drop, ground drinking, river drinking while swimming, and the observer's drinking animation.
- Reviewed rendered combat, impact and river cues at desktop test resolutions. See [balance measurements](BALANCING.md) for the growth and species matchups.

## Compact dragons and feeding

The automated suite checks old checkpoint conversion, standing-height–based plant flattening and regrowth, and the exact consumption rate at the edge of a large carcass. The Chromium multiplayer test checks that a freshly hunted carcass is replicated, the feeding meter drops from full, and two dragons can share a single finite food budget.

## Combat escape and telegraph results

- Local simulation checks cover movement and stamina for sprint, flight boost, and directional dodge. They also cover collision during a dash, reduced direct breath damage before leaving the cone, cooldown and held-input behavior, tail interruption before breath resolves on its impact tick, and threat cues blocked by rock cover.
- The local Chromium suites used separate browser profiles. One verified that a sideways dodge and its cooldown reached both clients. Another verified that a player facing away from an attacker received an amber warning while still at full health and showed the red chevron during damage. Captured the startup, attack, and hit feedback on the live WebGL canvas.

## Minimap, controls, and spawn spacing

- The two-client browser test checks the minimap redraw during movement, palette colors and mass in the rank, left-mouse breath, Space takeoff and landing, and a replicated Left Ctrl dodge.
- The continuity test loads the old default keys alongside a custom binding, checks the new defaults, then saves and restores a remapped flight key.
- The spawn test fills a 50-slot arena with stationary hatchlings and checks every pair against the 36 m minimum. Crowded hatch regions use a wider search after the normal sites are checked.
