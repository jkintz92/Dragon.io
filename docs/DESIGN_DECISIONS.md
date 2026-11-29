# Design decision log

| Decision | Reason and implications |
| --- | --- |
| Follow §19 milestone gates | M1 demonstrates traversal and combat. The approved survival loop arrives at M2. |
| Use Node.js 24, npm workspaces, Vite, Three.js and ws | The local toolchain supports erasable TypeScript directly during development. Compiled JavaScript and the Vite build can be served by the same local HTTP process. |
| Share a 20 Hz movement integrator and deterministic terrain | Prediction and authority use the same terrain triangles, tree/rock proxies, shoreline and flight modes. The client renders seeded geometry with native WebGL 2. |
| Use 10 Hz snapshots and a 128 ms remote interpolation buffer | Remote motion gets a short interpolation window. Local movement predicts recent inputs and replays unacknowledged input from the authoritative pose. Combat outcomes remain server-owned. |
| Bind guest life ownership to the socket | Server assigns a unique life identifier; input has no target actor or transform fields. Close frees the slot immediately during this milestone. Persistent identity and combat disconnect grace belong to M4. |
| Integrate movement, then resolve combat, then finalize defeats | A single fixed-step loop defines damage order. Invalid, stale and oversized input is bounded at the transport and arena layers. |
| Start from a compact island, one shared spawn meadow and static effigies | Early players can try both attacks quickly and travel to forest, mountains and coast. Effigies exercise the same range and line-of-sight code as dragons and sit at three scales. |
| Use one mesh-based dragon silhouette with four pigment profiles | Lofts form the torso, neck, jaw, articulated limbs and flexible tail. Linked spars and deforming membranes fold and flap. Palettes leave gameplay stats equal. |
| Keep core bindings fixed for M1 | Mouse sensitivity, inversion, FOV, shadow and render resolution preferences persist in the browser. Full rebinding is planned at M4. |
| Keep simple prototype tuning in one place | Shared tuning declares distances in meters, rates in seconds, and max reserves. The values are draft parameters for iteration. |


## Milestone 2

| Decision | Reason and implications |
| --- | --- |
| Author three broad hatch regions and water basins | South Coast, Great Valley and Wildwood give players different starting terrain and wildlife. Spawn selection checks slope, dry land, body clearance, recent combat, active attack intent and wolves. The server returns the actual region if a fallback is needed. |
| Use reactive wildlife with fixed habitat budgets | Forty-one initial animals move with terrain checks and local sight. Prey flee, wolves pursue vulnerable dragons and injured cattle defend themselves. Replacement is delayed and takes place away from active players. Dragon AI is a separate review gate. |
| Resolve combat before feed/drink | The authority finalizes wildlife deaths once, publishes one carcass per death and debits each feeding step before processing the next player. Food restores reserves and grants nutrition even at a full reserve. A grown dragon leaves at most 34% of its lifetime nutrition. A hatchling with zero nutrition leaves a visible corpse with no food budget. |
| Grow continuously from assimilated food | Mass follows a concave curve, linear size follows cube-root scaling, and health preserves its fraction as the maximum increases. Time and kills alone provide no growth. Initial species differ in color, damage, durability, movement, endurance and metabolism using the same movement and combat systems. |
| Keep short-lived ranks and death recaps server-side | Rank sorts live dragons by mass with stable ties. Recaps store cause, killer when known, time, mass, stage, kills and peak rank. A new life receives a new ID and full starting resources. |
| Measure an intent-driven reference hunt | Run the same authority offline faster than wall time so a deterministic full growth route can be repeated locally. The pilot avoids predators early, navigates to water and uses ordinary action intents. Playtest timing and competing-player balance remain separate. |
