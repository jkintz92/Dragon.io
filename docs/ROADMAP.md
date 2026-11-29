# Implementation roadmap

## Milestone 0 · Foundation

TypeScript/npm workspaces, Vite/Three.js, Node.js/ws, a versioned intent protocol, loopback startup, compiled client/server, health endpoint and runtime validation.

## Milestone 1 · Networked dragon

Shared terrain, original articulated dragon, third-person ground and flight controls, authoritative combat, training effigies, local prediction, remote interpolation, basic HUD and settings. Two independent Chromium guests validated multiplayer traversal and combat.

## Milestone 2 · First complete life

Five species, three broad spawn regions, rabbits, bighorn sheep, wild cattle and grey wolves. Three freshwater lakes, finite edible carcasses, hunger/hydration, grounded feed/drink, health regeneration, five growth stages, mass ranking, defeat recap and quick rehatch. Runtime protocol is version 2. See [test results](TEST_PLAN.md), [balance evidence](BALANCING.md), and [known issues](KNOWN_ISSUES.md).

## Review gate · Milestone 3

Milestone 3 begins after review. It adds competitive dragon AI with the same survival rules, fair sensing and goal selection, mixed starting ages, safe replacement by new human players and measured 50-slot mixed-load validation.

| Later milestone | Scope |
| --- | --- |
| 4 | Guest identity and persistent lives, safe logout/reconnect, expanded settings and map |
| 5 | Island ecology and weather, thermals, tracking, additional traversal and wildlife |
| 6 | Combat depth, morphology, balance and presentation |
| 7 | Reliability and optimization, validated load and endurance, optional 100-slot gate |

