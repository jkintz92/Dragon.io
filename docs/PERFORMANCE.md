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
