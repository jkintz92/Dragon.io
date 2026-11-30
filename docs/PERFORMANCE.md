# Prototype performance

The island uses a 20 Hz fixed simulation, 10 Hz snapshots, chunked terrain, instanced vegetation, bounded local shadows, and a position-based snapshot interest radius. Browser input sends at simulation cadence independently of the render loop. Lobby and unfocused rendering use a lower cadence. Automatic resolution reduces the internal pixel count on detected software renderers.

## Workload and environment

Each browser run joins two isolated Chromium contexts at an 800 × 550 viewport, drives movement, flight and combat, then samples 50 frame intervals from a foreground player. The scene contains three damageable effigies plus both players. The test used Chromium 158.0.8127.88. The machine ran Windows build 26300 with a 12th Gen Intel Core i5-1235U and Node.js 24.19.0.

| Renderer | Internal resolution | Shadows | Median frame interval | p95 frame interval | Slowest observed server tick | Skipped ticks |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Intel Iris Xe / ANGLE D3D11 | 800 × 550 | On | 16.7 ms | 16.8 ms | 2.61 ms | 0 |
| SwiftShader · before tuning | 800 × 550 | Off | 883.3 ms | 950.0 ms | 54.51 ms | 0 |
| SwiftShader · reduced resolution and lighting | 416 × 286 | Off | 533.3 ms | 566.6 ms | 18.64 ms | 0 |

Software-rendered play remains below the handoff's 30 FPS goal. The built-in reduced setting improves rendering cost for this workload. Arena measurements are two-client smoke results. The configured 50 and 100 slot values are admission limits.

Run `npm run test:browser` for hardware rendering where available. Use `DRAGON_SOFTWARE_RENDERER=1` for the forced SwiftShader configuration, which turns shadows off. For M3 and M7, add sustained mixed AI/player and dense combat workloads, per-client bandwidth, server tick percentiles and representative hardware profiles.


## Milestone 2 smoke measurement

The flight regression with the M2 arena ran two Chromium 158 browser guests at 800 × 550 with shadows and Intel Iris Xe acceleration. At sample time the arena had 40 live wildlife, two dragons and one carcass. Across 50 foreground samples, the median frame interval was 16.7 ms and p95 was 33.4 ms. The slowest server-tick observation was 12.20 ms and zero ticks were skipped. This measures a normal two-guest scene on the current hardware, with capacity and long-duration tests left to the later gates.

## Milestone 3 initial 50-slot validation

These runs used the same Windows machine and the authoritative simulation with two scripted player slots and up to 48 active AI dragons. Tick timings include AI, movement, combat, and serializing both player snapshots every other tick. The hotspot fixture placed 16 bots around a carcass at the start.

| 90 simulated seconds | Minimum live dragons | Final live dragons | Wildlife at end | Median tick | p95 tick | Maximum tick | p95 snapshot |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mixed roaming | 48 | 50 | 28 | 1.42 ms | 2.77 ms | 10.77 ms | 39.3 KB |
| Carcass hotspot | 47 | 50 | 32 | 1.65 ms | 3.01 ms | 7.04 ms | 40.7 KB |

Temporary vacancies occurred between deaths and replacement. A separate browser smoke test used two actual WebSocket clients on the 50-slot local server. The 50-dragon runs describe simulated entity load. We measured browser connectivity with two simultaneous network clients.

## Milestone 5 traversal and ecology measurements

The scripted Adult Verdant crossed 2,735 m of the main island and landed in 2 minutes 12 seconds using the standard Arena input path. It spent 75.6 seconds gliding and finished with 15.8% water and 72.7% stamina. Run `node tools/calibrate-traversal.ts` to repeat the reference route.

The 50-slot benchmark again used two scripted player slots and up to 48 AI dragons. Wildlife habitat sites, forage and terrain tracking were active. Both scenarios ran for 90 simulated seconds.

| Scenario | Minimum dragons | End wildlife / habitat slots | Wildlife deaths | End forage patches | p95 tick | p95 snapshot |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mixed roaming | 47 | 56 / 89 | 111 | 11 | 4.86 ms | 43.3 KB |
| Carcass hotspot | 48 | 49 / 89 | 121 | 8 | 5.82 ms | 47.0 KB |

Predation and scavenging depleted individual areas during these runs. Habitat caps held. The mixed roaming run finished with 31 carcasses and the hotspot with 24, including the fixture. Ecology counters on `/health` describe the current process and habitat stocks. The full-day and network load gates remain open.

## Milestone 6 two-browser smoke measurement

At 800 × 550 with Intel Iris Xe hardware rendering and shadows, 50 foreground frame samples had a median of 16.7 ms and p95 of 33.3 ms. The 20 Hz authority recorded a 7.67 ms maximum tick and zero skipped ticks during that sample. This run exercised health rails, breath and bite cues, and normal flight with two browser guests. Sustained all-human load is a later gate.
