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

## Milestone 3

| Decision | Reason and implications |
| --- | --- |
| Populate the local authority by default | The 50-slot local island includes human and AI lives. Cloudflare retains an eight-slot cap for its Free deployment configuration. Standalone test fixtures can still request an empty arena. |
| Stagger AI decisions and query a spatial grid | Dragons make utility decisions using bounded line of sight, short sight memory and static water locations. Action intents use the human authority path. |
| Reserve safe admission before removing an AI | Recent combatants, feeding dragons and dragons visible or close to humans are protected from administrative removal. Replacement produces no carcass. |
| Give players separate server-derived attack guides | Breath and bite show their own range, projected centerlines and valid targets. Damage totals combine confirmed contacts by attack type, and the latest contact identifies the most recent target. |
| Cull offscreen rigs and simplify distant dragons | Nearby dragons retain the full articulated rig. Distant dragons use a lightweight silhouette with animation and hysteresis when switching detail. |

## Milestone 4

| Decision | Reason and implications |
| --- | --- |
| Replace combat text with geometry and hit flashes | Separate three-dimensional outlines show the bite and breath envelopes. The bite ring shows its server-confirmed recovery. Impact marks use the coordinates of the last confirmed contact. |
| Issue opaque browser credentials and store hashes | Same-origin HttpOnly cookies identify guests, with Secure on HTTPS. A bound socket is the only controller for a guest's active life. |
| Save the island and guest data as an atomic SQLite checkpoint | Node stores the checkpoint in a local database. The Worker adapter uses the existing Durable Object SQLite binding. A restart makes restored connected players eligible to reconnect. Offline time does not advance the simulation. |
| Preserve safe and vulnerable lifecycle states separately | Safe logout parks the life without a carcass. A disconnect clears intent and leaves the dragon in the arena. The server only parks it after grace and when safe. |
| Keep the lookout terrain-only | It shows the surroundings of the user's last death. No live actor snapshots are sent to the defeated browser. |

## Milestone 5

| Decision | Reason and implications |
| --- | --- |
| Preserve the original starting terrain in the expanded heightmap | New ridges, slopes, riverbeds and sheltered interiors extend the existing island. The server and renderer use the same terrain samples, freshwater definitions and collision dimensions. |
| Advance weather and ecology on the arena tick | A 35-minute day, deterministic weather, atmospheric wind and local thermal lift give clients the same gameplay conditions. Weather ramps its intensity and affects visibility, wind, thermal lift and wildlife movement. |
| Use local signals and natural nests | Scent gives coarse bearings by category. Nearby footprints and quantized roars expire. Rest and crouch reduce the body profile. Natural nests improve recovery and stay open to attack. |
| Preserve carcass identity while carried | The authority keeps the same food amount and expiry, slows the carrier, closes its attack guides, and drops the item on a strong hit, safe logout or death. |
| Delimit replenishment with habitat slots and forage patches | Dead animals respawn after a cooldown away from active players. Forage regrows at fixed patch sites. Health telemetry exposes species counts, carcasses, available nutrition and replenishment activity. |
| Store changed plants and regrow them when clear | Damaged cover progresses from scorched to fallen to sprout, and collision returns only when its footprint is clear. Save the changes and regrowth timers in SQLite. |
| Make body size raise water demand less sharply than food demand | A fully hydrated Adult Verdant can land after the calibrated 2.74 km crossing with water left. Species, wind, route and player choices change the result. |

## Milestone 6

| Decision | Reason and implications |
| --- | --- |
| Render the attack axis and likely contact separately | The server samples terrain-clipped reach and resolves contacts against the same cone and hit zones. The preview stays distinct from a confirmed impact and has a separate cooldown cue. |
| Show one health rail per visible actor | The authority sends a normalized fraction in range and with line of sight. The client also checks camera occlusion. A trailing amber fill shows recent damage. The optional number display groups repeated hits on one target and defaults off. |
| Use committed close attacks with shared recovery | Bite, rear tail strike, fast dive strike and wing buffet have distinct windups, geometry, costs and follow-through. Buffet applies a short velocity impulse to smaller targets. Speed-sensitive impacts are capped and have a cooldown. |
| Keep injuries bounded and recoverable | Attacks can hit either airborne wing. Injury reduces flight performance proportionally. Heat and corrosion share one lingering wound slot, physical strikes can bleed, and frost and storm have short effects. Saved dragons retain wounds and recovery time. |
| Allow drinking anywhere water is physically accessible | Lake, river and open ocean all grant the same hydration. An authority-selected blue ripple marks a valid shore or swim spot. This changes the handoff's freshwater-only rule per the owner's request. |
| Use a distinct procedural anatomy profile for each species | Body, neck, head, horn, wing and tail proportions differentiate the five rigs. Anatomical maturity blends continuously with size. The five breath styles share one hit solver. |

## Compact dragons and feeding

- Dragon rigs, collisions, and melee reach use 39% of their former world scale. Hatchling height is close to that of a goat. Mass, growth thresholds, health and movement tuning by age retain their previous values. Active and saved bodies derive the new scale from their stored nutrition.
- Walk into vegetation below the dragon’s standing height to flatten it. Movement checks actual overlap and still respects terrain and rock collisions. Plants reuse the saved regrowth cycle.
- Feeding checks bite distance to the nearby surface of forage or a carcass. A large carcass can be eaten from its edge. Consumption is 1.5× faster at the same growth stage, and the meter tracks the shared remaining food budget.

## Combat escape and telegraphs

| Decision | Reason |
| --- | --- |
| Reuse X for a directional dodge and make grounded rest automatic | The same input gives a ground dash or an air jink. It uses stamina, has a cooldown, and reduces direct breath damage during the dash. Shared prediction and the authority use the same collision rules. |
| Give Shift priority over breath | Sprint and flight boost let a defender open distance. Charging and firing slow the attacker. The tail sweep can interrupt a close pursuer before breath damage resolves that tick. |
| Use a mouth glow and directional chevron for windup | Warnings use the same cone and terrain checks as damage. Amber signals windup and red signals active breath. The chevron indicates direction even for an off-screen pursuer. |
| Render the breath volume procedurally | A turbulent plume and moving embers use the authority's mouth position, direction, and visible reach. Existing species retain different breath colors and particle shapes. |

## HUD, controls, and hatch spacing

- Keep the HUD minimap north-up and centered on the local dragon. Draw the terrain, freshwater, and heading in the small map. The full map stays on M.
- Use palette-colored names and a mass column in Island rank. Weather appears as an icon on the minimap.
- Use Space for takeoff and landing, left mouse for breath, and Left Ctrl for dodge. Migrate saved defaults to the new layout and preserve custom bindings.
- Give new hatches 36 m of horizontal room from nearby grounded players and 18 m from AI dragons under ordinary conditions. Keep the larger clearance around recent combat and fall back to other regions or a wider search when the normal hatch areas are crowded.
