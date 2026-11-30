# Implementation roadmap

## Milestone 0 · Foundation

TypeScript/npm workspaces, Vite/Three.js, Node.js/ws, a versioned intent protocol, loopback startup, compiled client/server, health endpoint and runtime validation.

## Milestone 1 · Networked dragon

Shared terrain, original articulated dragon, third-person ground and flight controls, authoritative combat, training effigies, local prediction, remote interpolation, basic HUD and settings. Two independent Chromium guests validated multiplayer traversal and combat.

## Milestone 2 · First complete life

Five species, three broad spawn regions, rabbits, bighorn sheep, wild cattle and grey wolves. Three freshwater lakes, finite edible carcasses, hunger/hydration, grounded feed/drink, health regeneration, five growth stages, mass ranking, defeat recap and quick rehatch. Runtime protocol is version 2. See [test results](TEST_PLAN.md), [balance evidence](BALANCING.md), and [known issues](KNOWN_ISSUES.md).

## Milestone 3 · Competitive island and clearer combat

The local island seeds 50 dragons across five ages, fills vacancies with hatchlings, and safely replaces the smallest eligible AI when a player joins. Autonomous dragons use the shared movement, needs, feeding, growth and combat systems. They use local sight, remembered sightings, terrain probes and assisted flight to patrol, hunt, flee, drink and recover. The competitive island also adds wildlife habitat near the eastern foothills and north valley.

Combat uses server-derived reach outlines, a bite windup/recovery ring and hit flashes at confirmed contact points. See [test results](TEST_PLAN.md) and [performance](PERFORMANCE.md).

## Milestone 4 · Guest continuity and controls

Protocol 4 adds browser-bound guest identity, safe logout, reconnect to a vulnerable live dragon, SQLite checkpoints, saved lives, all-time records, two cosmetic unlocks, and death recap access. Key bindings and audiovisual settings persist locally. The map shows freshwater and your current position. A bounded death-site lookout shows terrain and no live actor positions.

## Milestone 5 · Living island and traversal

Protocol 5 expands the island to six regions with seven freshwater basins, two rivers, four traversable rock shelters and elevation-dependent terrain. The authority synchronizes the day, weather, wind and thermal lift. Dragons can crouch, swim, use directional scent, roar, rest at natural nests and carry small carcasses. Wildlife uses fixed habitat budgets, local threat response and herd steering. Damaged vegetation changes collision and regrows. See [the test plan](TEST_PLAN.md) and [known limits](KNOWN_ISSUES.md).

## Milestone 6 · Combat and species

Protocol 6 adds separate reach and contact previews, visible-creature health rails, confirmed damage feedback, and optional grouped damage numbers. Bites, tail strikes, dives, wing buffets, injuries and impact damage resolve on the authority. The five species have distinct proportions, breath, and continuously maturing anatomy. Reachable lake, river and ocean water can be used from shore or while swimming.

## Review gate · Milestone 7

Milestone 7 covers reliability, sustained capacity and performance validation, and the optional 100-slot gate.

