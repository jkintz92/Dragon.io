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
