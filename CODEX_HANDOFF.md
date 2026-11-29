# Dragon Survival — Codex implementation handoff

**Version:** 1.0 — approved concept, initial implementation specification  
**Working title:** Dragon Survival (internal placeholder; not a final brand)  
**Target:** Desktop browser, third-person 3D, continuous multiplayer island  
**Delivery approach:** Incremental, playable milestones; local development first  
**Status:** Requirements established in the design workshop. Numerical tuning and implementation choices below are starting assumptions, not playtested results.

---

## 0. Instructions for the implementing agent

This document is the source of truth for the game. Read it completely before modifying the repository. Build a working game, not a mock-up, menu-only demo, or static visual representation. Preserve the approved design decisions unless a concrete technical problem requires a documented alternative.

### Non-negotiable constraints

- **No groups, parties, clans, guilds, alliances, group invites, friendly-fire exemptions, group chat, group map markers, group buffs, or AI team formation.** The game is free-for-all. Independent dragons may converge on the same prey or carcass, but there is no formal cooperative system. Do not build dormant group infrastructure or silently add it later.
- Start with one island and one desktop web client. Do not require account registration. Support guest identities and guest persistence.
- Design for real multiplayer from the beginning, with an authoritative server and client/server separation. Do not implement a purely single-player game and plan to rewrite it for networking later.
- Target 50 active playable-species dragons, including AI, in the first validated island configuration. Make 100 a configurable expansion target that must pass load testing. Wildlife and non-playable predators have separate population budgets.
- Do not introduce mandatory sleep, fixed match rounds, protected hatchling zones, pay-to-win mechanics, experience points for kills, hard growth caps, or scheduled gameplay wipes.
- Do not spend money, purchase assets, invoke paid asset-generation services (including Fal), provision paid infrastructure, subscribe to services, or use paid APIs without explicit prior owner approval. Do not transmit repository secrets or private files to external services. Use local procedural assets, original code, or appropriately licensed free assets. Record provenance and license information.
- Do not copy maps, models, UI, names, sounds, or other protected assets from the inspirational games. Implement original artwork and game systems.
- Do not treat prototype performance or the illustrative balancing values in this document as proven. Measure, tune, and report actual results.
- No irreversible repository operations, surprise dependency changes, destructive migrations, commits/pushes to remote repositories, public deployments, or production changes without appropriate authorization. Follow existing repository instructions and preserve unrelated changes.

### Working method

1. Inspect the repository, existing instructions, toolchain, and current implementation. If empty, initialize the proposed monorepo structure in §17. If already populated, adapt to it rather than replace working code unnecessarily.
2. Read the complete requirements; identify the current milestone and dependencies. Record implementation assumptions and scope in the project documentation.
3. Implement the current milestone end-to-end in small, reviewable changes. Favor a runnable vertical slice over speculative frameworks and unfinished feature stubs.
4. Run the game locally; exercise the gameplay and networking path; run automated tests and relevant load/performance checks. Fix regressions before proceeding.
5. Update the roadmap, tuning configuration, setup instructions, known limitations, and test results. Report exact commands run and which tests passed, failed, or could not be run.
6. Stop at the agreed milestone boundary for review. Do not claim later features are implemented because their types or placeholders exist. Do not attempt the entire roadmap in one unreviewed pass.

**Priority order:** fun movement and camera → real multiplayer foundation → believable world and survival loop → food-driven growth and combat → autonomous AI → balance and persistence → expanded ecosystem and polish → validated scale.

## 1. Game identity and design pillars

### Pitch

Hatch as a small dragon on a living island, hunt and scavenge, learn to fly, survive rival dragons and natural predators, and grow into an enormous apex predator. The island is a continuous arena, populated by humans and simulated dragons. Your current dragon's mass determines its island rank. Death returns you to the hatchling stage; your records and cosmetic achievements persist.

### Creative direction

- *The Isle*: creature embodiment, believable movement, environmental concealment, hunting, survival needs, the tension of encountering a much larger creature.
- *Slither.io*: simple competitive objective, ongoing growth, mass-based leaderboard, immediate respawning, risk/reward of converging on valuable remains, and the vulnerability of a conspicuous dominant player.
- Dragon survival fantasy: aerial exploration, territorial landscapes, thermal updrafts, fire breath, evolving anatomy, and the satisfaction of becoming a physically imposing creature.

These are design references, not instructions to clone any particular game.

### Pillars

| Pillar | Implication |
| --- | --- |
| Every dragon starts vulnerable | Player lives begin as hatchlings. Large opponents are earned threats, not default avatars. |
| Food is progression | Growth comes from consuming finite nutritional resources, not passive time or kill XP. |
| Size is power, not immunity | Bigger dragons have more combat capability, greater reach, and visual presence, but become less agile, harder to hide, and more expensive to feed. |
| Death changes the ecosystem | A large carcass attracts rivals and enables opportunistic growth. No life is permanent. |
| Always a living island | AI fills vacant dragon slots and follows the same survival systems as humans. |
| Agency over simulation | No mandatory waiting, excessive status micromanagement, or realism that removes player control. |
| Accessible, skillful flight | Flying should be enjoyable within minutes; mastering momentum and terrain takes practice. |
| Free-for-all competition | No formal grouping or friendly-fire exceptions. Individual ranking and individual progression. |

### Primary loop

`Choose species → choose spawn region → hatch → explore → hunt/scavenge → eat → grow → fight or evade → maintain survival needs → compete for rank → die or safely log out → return/rehatch`

An adult's loop becomes increasingly about sustaining its body, defending access to food, and choosing favorable fights. A hatchling's loop emphasizes concealment, small prey, escape routes, and opportunistic scavenging. The island should create stories through interactions rather than quests or scripted boss events.

### Success criteria for the concept

- A first-time player understands how to move, fly, feed, and grow without a lengthy tutorial.
- A successful active hunter can reach adulthood in roughly 20–30 minutes under initial balancing; fast scavengers may reach it sooner, and struggling players may take longer or die.
- A huge dragon feels physically different from a hatchling, but a small dragon still has meaningful evasive options.
- The fall of an elder dragon creates a genuine contest for food without an artificial reward event.
- AI opponents can be believable threats and can legitimately attain the #1 leaderboard position.
- A player can die, see a meaningful recap, and quickly hatch again on the same island when a dragon slot is available.

## 2. Scope and implementation phases

The full planned game includes every accepted core and expansion mechanic described here, except groups. The features are intentionally staged. A prototype is not the completed game. See §19 for milestone gates and §22 for explicitly deferred product possibilities.

| Area | First playable milestone target | Subsequent planned completion |
| --- | --- | --- |
| Rendering | One original, coherent articulated dragon rig; island with water, foliage, terrain, lighting and shadows | Species anatomy, stage-specific morphology, better animation, atmosphere, sound, LOD and richer biomes |
| Controls | Third-person ground movement, takeoff, flight, gliding, landing, melee and breath | Diving attacks, carrying, swimming, crouch/cover, refined camera and collision response |
| Progression | Food, hunger, thirst, health, stamina, breath, mass and five growth stages | Elder+ balance, visible age/growth details, records and cosmetic achievements |
| World | One island, freshwater, vegetation and several terrain types | Full biome set, caves, updrafts, destructible/regrowing vegetation, weather and ecological movement |
| Combat | Authoritative melee and sustained breath | Directional hits, wing damage, bleeding, burns, collision damage, species elemental differences |
| Wildlife | Rabbits, sheep, cattle, one predator and finite carcasses | Expanded prey, herds, defensive animals, wolves, drakes, wyverns and insect forage |
| AI | Autonomous survival and combat sufficient for playable matches | Utility priorities, memory, personalities, territoriality, realistic senses, ground and flight planning |
| Networking | Real server, at least two independent browser clients, AI population manager | Persistence, reconnect, guest security, 50-slot and 100-slot performance validation |
| Interface | Menu, species and region selection, HUD, leaderboard, death/respawn | Rebinding, full map, accessibility, spectating, records, cosmetics, settings and optional moderated global chat |

## 3. Player lifecycle and guest identity

### 3.1 Entry flow

1. Launch the site. The player may enter a display name, or receive a generated guest name.
2. If a valid safely saved dragon exists, offer **Continue dragon** or **Abandon and hatch anew**. Abandonment needs explicit confirmation; do not create a farmable corpse on abandonment.
3. For a new life, display species cards and useful comparative attributes. All five species are unlocked immediately. No account is required.
4. Select a broad island region (not precise coordinates). Show a short description of geography, prey and danger; do not display opponents' positions.
5. Request a spawn from the server. Server chooses a legal, relatively quiet hatchling location within that region, or nearby fallback with clear notification. If the server cannot safely allocate a slot or location, communicate that it is waiting; do not silently exceed population limits.
6. Spawn as a hatchling with usable starting health, hunger, thirst, stamina and breath reserves. A brief in-game control overlay is dismissible.

A short hatch animation is optional and should be skippable or complete quickly. The player should gain control promptly. Never require waiting for a real egg incubation timer.

### 3.2 Spawn safety

Evaluate candidate sites server-side using terrain, navigability, water depth, current dragon proximity, nearby large predators, recent combat, active breath/damage zones, high-speed traffic and accessible small prey. Avoid placing hatchlings in a large predator's immediate attack radius, inside another creature, on steep slopes, in water, or inside an active fight. Use sampled candidates plus a deterministic fallback search. Avoid presenting exact spawn positions to other clients before admission. No invulnerability bubble and no protected biome; a hatchling can still be found and killed naturally.

Spawn selection and movement must use collision geometry appropriate to the creature's scale. Multiple concurrent join requests must not receive the same occupied spawn point.

### 3.3 Death and respawn

At health ≤ 0, the server finalizes the life exactly once, creates one finite edible carcass if appropriate, saves lifetime results, removes the active dragon from the leaderboard, and offers:

- **Hatch again** in the current arena (same species/region can be quick defaults).
- **Change species / region** before hatching.
- **Spectate** (optional, not a required wait).
- **Return to menu**.

Show cause of death, killer/creature if known, lifetime, final mass, stage, highest rank, kills, and newly earned records or cosmetic achievements. Death resets physical size, growth, health, needs, injury state, location and current-life combat statistics. Records, achievements, unlocked cosmetics, guest identity and settings persist. Do not grant gameplay stats for past lives.

Spectator implementation comes after the core loop. Prefer a delayed, bounded follow-camera of public living dragons or a death-area view, rather than live unrestricted free camera with exact hidden information. Do not expose live locations, scent data or hidden entity state through spectating. A spectator can request a new hatch immediately; normal server capacity rules apply.

### 3.4 Logout, disconnect and resume

- Safe logout is available to a grounded, stationary dragon outside combat. A nest is helpful but not required. Proposed countdown: 15 seconds; proposed combat-lock window: 25 seconds since dealing or receiving combat damage. Cancel/restart if the dragon moves, takes damage, attacks, or enters an unsafe state. These are configuration values.
- Safe logout saves the dragon and removes it from the active arena without a carcass. The population manager fills the newly vacant slot with AI.
- Abrupt disconnect leaves the same dragon alive, vulnerable, and consuming resources. Allow reconnection to that same entity during a grace period (initial default 30 seconds). After grace, only save/despawn when safe logout conditions are actually met; if under attack, remain in-world until dead or safe. No escape via closing a tab or network disconnect.
- Rejoining after safe logout restores the recorded dragon if its identity is valid and admission succeeds. Resume in its stored safe location if valid; otherwise choose the closest viable, quiet position in the same region. Never duplicate a saved dragon by allowing simultaneous resumes.
- Combat, food, injury, time survived and rank records are resolved on the server. Paused/saved dragons do not passively grow or consume resources off-island.
- Use secure opaque guest credentials issued by the server; prefer a same-origin HttpOnly cookie with secure production settings, not a player-supplied ID that can be impersonated. Support one active life per guest credential, token rotation where appropriate, and a clear reconnect path. Store hashes/identifiers rather than logging tokens.
- Clearing the browser's site data, using a different browser/device, or losing server-side guest storage can lose access to saved dragons. Communicate this limitation. Account registration and cross-device recovery are deferred.

## 4. Dragon species and visual identity

Five playable species, all accessible from the first menu. At equal mass, differences are meaningful but modest; none is a mandatory competitive pick. Provisional names may be changed without affecting the systems.

| Species | Identity | Strengths | Trade-offs | Final breath direction |
| --- | --- | --- | --- | --- |
| Red — Inferno | Aggressive offensive hunter; warm red scales, prominent horns | Strong sustained breath and combat output | Higher energy cost; ordinary agility and durability | Fire, stronger burn pressure |
| Black — Obsidian | Heavy armored dragon; thick neck, bulky torso, substantial horns | Health, armor and melee | Slow acceleration and turning; higher food cost | Shorter, forceful flame / heat |
| Green — Verdant | Forest-adapted hunter; streamlined camouflaged scales | Metabolic efficiency, concealment, recovery, ambush | Less raw damage than combat specialists | Green toxic/corrosive-looking breath, modest temporary effect |
| Blue — Tempest | Sleek aerial specialist; broad wings, long tail | Acceleration, turning, flight control | Lower durability | Lightning-like breath with balanced short-lived effect |
| White — Frost | Endurance specialist; pale scales, weather-adapted form | Flight stamina, efficiency and cold tolerance | Moderate damage; not the fastest turner | Frost breath with brief, limited slow |

Elemental attacks are **later planned content**. Initially implement sustained fire for all five, varied by color, range, damage, consumption and presentation. Design the breath system as data-driven so later variants do not require separate combat engines. No hard stun-locks, unavoidable crowd control, indefinite slows, or elemental immunities that invalidate another species.

### 4.1 Initial attribute model

Use a common baseline with data-driven species multipliers. Start most differences within roughly ±10–20% at equivalent mass; reserve larger trade-offs for clearly measured balance needs. Provide descriptive comparative bars, not misleading precise ratings. Example tuning fields:

- `healthMultiplier`, `armorMultiplier`, `meleeDamageMultiplier`, `breathDamageMultiplier`, `breathRangeMultiplier`, `breathCostMultiplier`
- `groundSpeedMultiplier`, `accelerationMultiplier`, `turnRateMultiplier`, `flightSpeedMultiplier`, `flightStaminaMultiplier`
- `metabolismMultiplier`, `recoveryMultiplier`, `concealmentMultiplier`, `weatherTolerance`
- `visualProfile`, `breathProfile`, `audioProfile`

Same displayed mass basis across species; no arbitrary rank bonus for a species with bulkier visual anatomy. Test each species at equal growth stage against others. Avoid allowing one to dominate every attribute. Exact values live in versioned config, not scattered through rendering, controls, and AI code.

### 4.2 Model and animation requirements

Stylized realism, **not cartoon/chibi**, and not visibly disconnected cubes or primitive body pieces. Procedural placeholders must still resemble coherent four-legged western dragons with two wings. Prioritize:

- Tapered elongated body, articulated neck and head, jaws, eyes, horns, shoulder/hip anatomy, four grounded legs, tapered flexible tail, and convincing wing membranes supported by spars.
- Shared skeleton/rig, or shared articulation hierarchy, with actual moving wings and limbs. Start with one model and five differentiated materials/proportions, then deepen species-specific anatomy without requiring a new movement engine.
- Smooth blend/transition between idle, walk, sprint, crouch, bite/swipe, roar, takeoff, flapping, glide, bank, dive, landing, rest, feeding, swimming, hit, death. Avoid wings moving in a ground walk pose or feet visibly sliding whenever practical.
- Growth continuously changes scale and proportion. Hatchlings have softer features and relatively large heads; adults have developed horns, stronger necks, larger wings, heavier scale patterns and a more powerful roar. Elder dragons should feel imposing, not merely a scaled-up baby mesh.
- Visible injury/battle damage can use procedural scars, material masks and damaged-wing presentation. Keep effects non-gratuitous, readable, and tied to server state.
- Support future licensed animated glTF/GLB imports through the same model/animation interface. Maintain asset provenance; no dependency on purchased or generated assets.
- Use level-of-detail (LOD) variants and simplified distant shadows, materials and animation updates. Ensure ground contact, correct forward axes, wing/tail clearance, and a camera target anchored to the evolving body.

## 5. Food-driven growth, needs and balancing

### 5.1 Growth model

Track cumulative assimilated nutrition for the current life (`growthNutrition`, G). Only server-confirmed food consumption increases G. No passive growth based on survival time, AFK time, killing, login or achievement progress. Growth persists through safe logout. Physical mass (`massKg`) is the leaderboard score. Derive all scale-dependent stats consistently from this same mass and species config.

Example initial curve (replaceable tuning, not a validated law):

```
M = M0 * (1 + G / K)^p       // M0 > 0, K > 0, 0 < p < 1
r = M / M0
visualLinearScale = r^(1/3) // volume-aware starting point; morph anatomy separately
```

A concave function ensures each additional unit of nutrition yields a smaller mass increase without a hard cap. Physical size continues increasing. Configure the curve and adult threshold with test data rather than pretending arbitrary constants are accurate. Make calculations numerically stable for extremely large lives; no exploitable overflow, non-finite stats, or size discontinuities. If practical extreme-scale rendering requires compression, adjust scaling smoothly and preserve indefinitely increasing physical scale and mass, rather than secretly imposing a hard size limit.

Initial stage thresholds for calibration (mass relative to spawn mass):

| Stage | Illustrative mass ratio | Approximate successful-play timing | Capabilities |
| --- | ---: | --- | --- |
| Hatchling | 1× | 0–3 min | Quick ground movement and concealment; short flight bursts/glides; tiny prey |
| Juvenile | 3× | 3–8 min | More reliable hunting; sustained but limited flight |
| Subadult | 12× | 8–20 min | Capable aerial and ground predator |
| Adult | 40× | 20–30 min | Powerful flight, combat, larger prey and food demand |
| Elder | 120× | 45+ min | Enormous physical presence; extreme resource demands; diminishing advantages |
| Elder+ | Continues above elder | Unbounded | Continued mass and size growth; increasing management difficulty |

Thresholds denote entry into stages, not fixed time requirements. UI may show the next stage progress, then continuous elder mass/record progress. The visuals, collision size, health, reach, movement and flight capabilities evolve smoothly; avoid stat cliffs and instant growth-related hitbox jumps. Use server-derived normalized health handling during max-health changes; growth must not instantly heal all damage or refill every resource. Define and test a consistent policy (e.g., preserve fraction of current resource and injury severity).

### 5.2 Trade-offs and size-dependent statistics

Candidate scale functions, subject to adjustment during balancing:

| Attribute | Desired relationship |
| --- | --- |
| Maximum health | Increases sublinearly with mass (starting point proportional to r^0.55) |
| Melee/breath damage | Increases more slowly than mass (starting point r^0.35–0.45) |
| Attack reach | Increases with actual anatomy/scale (starting point r^0.25–0.33) |
| Food/water needs | Increase in absolute demand substantially with mass; tune hunger capacity and drain together |
| Food intake rate | Larger mouths and prey allow higher consumption, but not unlimited instantaneous intake |
| Ground/air acceleration | Smaller dragons react faster; larger dragons build momentum |
| Turn rate | Decreases progressively with size; no complete loss of control |
| Top flight speed | Can increase modestly with maturity and species; small dragons need not be fastest in straight lines |
| Visibility and noise | Size increases silhouette, audible range, footprint size and foliage disturbance |
| Collision | Scales with anatomy; large dragons cannot fit into tiny passages |

No raw mass-proportional one-shot damage against every smaller dragon. A hatchling should lose a fair fight against a healthy adult but may escape or opportunistically finish an already critically injured opponent. Preserve a minimum ability to maneuver even at extreme sizes. Simulate and test worst-case elder encounters, health scaling, hunger pressure and crowd combat.

### 5.3 Core survival attributes

| Resource | Drains from | Recovery | At depletion |
| --- | --- | --- | --- |
| Health | Combat, starvation, dehydration, severe collision, hazards, injuries | Slowly if adequately fed/hydrated and out of combat; faster when resting/sheltered | Death |
| Hunger reserve | Metabolism, activity; absolute demand scales with mass | Eating valid food | Starvation damage, eventually death; no shrinking of earned mass |
| Hydration | Time, activity, environmental effects if enabled | Drink at accessible freshwater | Dehydration damage, eventually death |
| Stamina | Sprinting, powered climbing/acceleration, melee, special maneuvers, swimming | Rest, low-intensity movement, efficient glide (tune separate rules) | Cannot sustain boost/powered climb; gliding and safe landing remain possible |
| Breath energy | Sustained breath use | Gradual regeneration when not actively breathing fire | Breath stops until sufficient energy returns |

Resource values are server authoritative, normalized for HUD display. Clamp values and reject invalid inputs. Hunger UI should be intuitive: high food reserve = well fed, low = hungry. Communicate status changes via bars/icons/audio rather than invisible effects. No mandatory sleep, separate fatigue grind or complex nutrition micromanagement.

### 5.4 Feeding and finite carcasses

- Eating restores hunger reserve **and** grants growth nutrition. Feeding at full hunger still grants growth. No requirement to wait until hungry again. Bound feeding speed through bite rate, anatomy, proximity and optional digestion throughput; no mandatory long digestion timer.
- Carcasses persist as world entities with finite edible nutrition, visual size/state, time of death, decay rate and authoritative remaining amount. Multiple independent dragons can feed simultaneously from accessible points on a large carcass; atomic consumption prevents overdrawing it. Smaller carcasses naturally have less accessible surface.
- Dead wildlife and genuine dragon deaths create carcasses. Do not create food from AI administrative removal, safe logout, abandoned saved lives, or duplicated death events. Do not create separate repeated XP rewards for the killer.
- Large dragon carcasses are particularly valuable and visible. Their value is related to lifetime growth/mass, not an unlimited resource. Initial conservation rule: cap recoverable growth nutrition from a dragon corpse to a configurable fraction (e.g., 25–40%) of the nutrition that produced that dragon's growth, with little or no hatchling baseline reward. Startup mature AI should have coherent synthetic growth histories. Use diminishing returns and finite external prey spawning to prevent infinite food-recycling loops.
- A corpse may be consumed in pieces over time, decay, or disappear when exhausted. Food and growth are debited/credited in one server transaction. A player cannot consume remotely, through terrain, while dead, or by repeatedly replaying an input packet.
- Reward scavenging: small dragons can slip into a contested feeding site, eat a small portion and flee. Do not reserve a carcass for the killer or automatically award the food.
- Starting food availability should allow competent hatchlings to survive near each region without relying on adult dragon deaths. An overpopulated area may be depleted temporarily; wildlife replenishment and movement should restore it gradually.
- Balance tests must demonstrate that efficient prey hunting reaches the intended adult time, scavenging can accelerate progress, elder food pressure remains meaningful, and killing fresh guest/bot hatchlings is not the dominant food strategy.

### 5.5 Carrying prey (planned expansion)

Appropriately sized dragons can pick up and carry small dead prey/carcasses (or prey that has already been defeated), move or fly to a secluded feeding site, then drop and eat it. Use scale-relative carrying limits, occupied-mouth restrictions, reduced movement/flight efficiency, and a chance or rule for dropping on strong hits. Do not allow carrying living player dragons or bypassing resource conservation. Carried remains keep their identity, remaining food and decay state. On carrier death/disconnect, resolve them into a valid location or persist them with the same entity identifier. Provide a separate bindable pickup/drop input.

## 6. Movement, camera and flight

### 6.1 Ground movement

Camera-relative movement with smooth acceleration, deceleration and facing transitions. Use terrain normals, slope limits, grounded state, reasonable step handling and collision volumes. A dragon walks or runs like a quadruped, not a humanoid character. The body should turn toward movement and attack direction naturally. Sprint consumes stamina. Crouching reduces speed and profile and facilitates concealment. No arbitrary teleport to terrain height during air/ground transition.

### 6.2 Camera

Third-person follow camera with spring/damped motion, a body-relative pivot, adjustable distance, FOV and sensitivity. Avoid severe camera clipping into terrain, large wings or trees; resolve obstructions with a camera collision probe. Automatically adjust minimum useful zoom range as the dragon grows. Support pointer lock, clean escape/unlock, click-to-resume, optional invert Y and an optional free-look mode. Keep the camera controllable while resting, feeding and spectating. Avoid excessive forced screen shake; support disabling/reducing it.

### 6.3 Flight: accessible arcade dynamics

- `F` takes off when grounded, subject to stamina, clearance and growth capability. Hatchlings have limited sustained lift and short bursts; juveniles unlock increasingly useful sustained flight.
- Once airborne, use mouse-directed pitch/yaw with rate-limited body response. `W`/up accelerates or powers flight; `S`/down slows; `A/D` or left/right bank/turn; `Shift` boosts at extra stamina cost. `C` glides. Mouse pitch controls climb/dive direction; configure whether gliding is hold or toggle. `F` enters/cancels assisted landing mode; landing requires proximity, clearance, a reasonable slope and safe descent speed. Provide manual low-speed landing as well.
- Model velocity, lift approximation, gravity, drag, acceleration, braking and turn/bank; not a full aerodynamic simulation. A dive converts altitude into speed. Climbing and powered acceleration cost stamina. Glide reduces active energy use, trades altitude for travel, and retains enough control for safe landings.
- Thermal updrafts in valleys, cliffs and volcanic regions provide rising air, observable environmental cues, and efficient altitude gain. Their effects are server-defined, not arbitrary teleport boosts. A dragon gliding through an updraft can climb or conserve stamina. Initial thermals can be cylindrical or terrain-defined volumes with tapered lift.
- Larger dragons retain momentum and have wider turn radii; small dragons can evade through dense trees, rock gaps and narrow ravines. Do not rely exclusively on speed for escape.
- Zero stamina should remove powered acceleration/climb, not switch off flight physics or cause an unavoidable immediate crash. Permit controlled descent and landing. Stamina recovery in flight must be tuned to avoid perpetual maximum-speed flight outside thermals.
- A ceiling, ocean boundary and maximum safe speeds are configuration/physics safeguards, not a gameplay growth cap. Use understandable world cues and warning at the edge; no invisible wall in ordinary island exploration if a natural boundary can work.
- Ground, airborne, glide, landing, swim, carry, rest and death state transitions must be explicit and synchronized. Client prediction and authoritative server motion must share the same fundamental movement model.

### 6.4 Collisions and swimming

Use swept collision or other robust continuous collision checks for fast motion, particularly dives and breath hit tests. Low-speed terrain and creature contact should be forgiving. High-speed collisions with terrain or other dragons may damage participants based on relative velocity, impact direction and size. Cap damage appropriately; prevent tiny contact jitter, repeated overlap or intentionally body-blocking a spawn from inflicting repeated lethal hits. Large dragons can push smaller creatures and vegetation using simplified mass-sensitive responses, with no expensive full rigid-body simulation of every actor. Avoid teleporting or permanently trapping dragons in collision overlaps.

Basic surface swimming is planned after flight and ground movement. Support entering/exiting water, surface locomotion, stamina cost, and shore transitions. No underwater combat or exploration in the initial scope. Oceans form the natural outer boundary; warn, use stamina/terrain/current limitations, and make an out-of-bounds recovery policy explicit. Freshwater is drinkable; ocean water is not.

## 7. Input and control specification

Desktop keyboard and mouse first. Bind actions rather than hardcode individual physical keys throughout the engine. Settings must support remapping, resetting to defaults, showing conflicts, and persisting locally. Support keyboard alternatives as listed; implement alternate binding arrays rather than requiring duplicate logic.

| Action | Default binding | Ground behavior | Air behavior |
| --- | --- | --- | --- |
| Forward / accelerate | W / Up arrow | Forward motion | Powered acceleration/flapping |
| Back / slow | S / Down arrow | Backward motion | Brake/slow |
| Left / right | A/D, Left/Right arrows | Move/turn camera-relative | Bank and steer |
| Aim / view | Mouse | Camera/attack direction | Steer pitch/yaw; aim breath |
| Breath | Space or Left mouse | Hold for sustained stream | Hold for sustained stream |
| Melee | Right mouse (default); Left Ctrl optional | Bite/claw | Contextual melee |
| Sprint / boost | Left Shift | Sprint | Powered boost |
| Takeoff / land | F | Take off | Assisted landing mode toggle |
| Eat / drink / interact | E | Hold/contextual action in valid range | Normally unavailable |
| Scent | Q | Pulse directional tracking | Pulse directional tracking |
| Roar | R | Vocalize | Vocalize |
| Crouch / glide | C | Crouch/hide | Glide |
| Rest | X | Active recovery toggle | Unavailable |
| Carry / drop | G (proposed new bind) | Pick up/drop valid prey | Drop carried prey |
| Free look | Middle mouse or configurable key | Optional free-look | Optional free-look |
| Camera zoom | Mouse wheel | Camera distance | Camera distance |
| Island map | M | Toggle map | Toggle map |
| Leaderboard | Tab | Show full list | Show full list |
| Menu / release pointer | Escape | Open menu / unlock | Open menu / unlock |

Browser constraints: `Ctrl+W` can close a tab and other Ctrl combinations can trigger OS/browser shortcuts. Use RMB as primary melee; provide Left Ctrl only as optional alternative and explain the limitation. Do not claim JavaScript can reliably override all OS/browser shortcuts. Avoid suppressing keyboard shortcuts while the user is in a text field/menu or outside active play. Suppress page scrolling/context menu for relevant gameplay input only. Clear held inputs on blur, pointer unlock, disconnect, focus loss and menu open to avoid stuck movement/attacks. Escape must always permit leaving pointer lock. Opening a menu does **not** pause the multiplayer world. Make this visible in UI.

## 8. Combat and injury design

### 8.1 Combat principles

Server resolves hit detection, damage, line of sight, resources, cooldowns, death and carcass creation. Client sends input intent, never trusted damage, target health, growth, position teleport or kill results. All dragons are free-for-all targets. Terrain and size matter; there are no friendly-fire exceptions or ally protections.

| Attack | Intended behavior | Cost / counterplay | Phase |
| --- | --- | --- | --- |
| Sustained breath | Cone/stream aimed from mouth, with finite range, duration and hit ticks; players can sweep it over moving targets | Breath energy, aim, line of sight; telegraphed effect | Core |
| Contextual melee | Close bite/claw attack synchronized to wind-up/contact/recovery; server uses valid range and facing | Stamina and cooldown; avoid spamming through terrain | Core |
| Differentiated bite/claw | Heavy bite and faster claw response as separate contextual attacks or explicit bind if useful | Reach, wind-up, stamina | Expansion |
| Tail strike | Rear or lateral defense against flanking attackers | Longer cooldown, readable animation | Expansion |
| Dive strike | Uses downward velocity, facing and timing for powerful contact | Requires altitude, committed movement, recovery | Expansion |
| Wing buffet | Short knockback against smaller nearby creatures | Stamina, reduced effect against comparable/larger targets, no indefinite stun | Expansion |
| Elemental breath | Species-specific visuals and bounded status effects | Per-species cost/range and equivalent expected value | Expansion |

Do not implement a hitscan gun pretending to be dragon breath. Use server-sampled swept cone/volume checks from the mouth/breath origin, terrain occlusion, bounded damage frequency, and configurable max targets/energy if needed. Visual particles must not determine authoritative hits. Use active melee hit windows and avoid multi-hit bugs from duplicate packets or overlapping colliders. Attacks should be readable through animation, sound and subtle impact feedback. The client may predict visual effects, but the server owns damage results.

### 8.2 Injury mechanics (planned after basic combat)

| Injury | Gameplay effect | Limits and recovery |
| --- | --- | --- |
| Wing injury | Reduced powered climb, maximum effective flight speed and turning performance | Severity based on actual directional wing hits/large impacts; no instant permanent grounding from a trivial hit; naturally recovers over time under good survival conditions |
| Bleeding | Bounded damage over time from eligible physical hits | Limited stacks/duration; stop/recover via time and rest; cap total damage |
| Burns | Short damage-over-time effect from sustained heat/breath | Bounded duration and stacking; resistance/balance by species where appropriate |

Add damaged leg/jaw or exhaustion effects only after these three prove useful and non-frustrating. These optional advanced injuries reduce ground speed, melee strength or recovery temporarily. Never require an inventory of medical consumables or compulsory downtime. Injury state is server authoritative, visible on HUD and in model cues, cannot be cleared by relogging, and resets on death. Healthy hatchlings cannot randomly disable a healthy adult with a trivial hit. Small dragons can exploit a real injury or weak opponent by skill and positioning.

### 8.3 Balance rules

- Test burst and sustained DPS, health, cooldowns, time to kill, dodge/escape and aerial recovery across stages/species. Do not allow one combo to stunlock a healthy opponent indefinitely.
- Preserve retreat options. A low-stamina dragon can glide away/land; a large dragon can lose a chase in tight terrain.
- Prevent unavoidable massive-hitbox overlap spam and repeated collision damage each physics tick. Use contact cooldowns and valid attack windows.
- Death creates food for anyone nearby rather than an exclusive killer reward. Avoid global announcement of exact carcass location; sound, sight and scent attract scavengers naturally.

## 9. The island and environment

### 9.1 Layout and scale

One deliberately designed original island; a seeded procedural heightmap/placement pipeline may build the authored layout reproducibly. This is not an infinite procedural world or a different random island every session. Establish stable landmark geography. Start with a manageable playable terrain and expand/refine it while preserving the island concept.

Initial calibration: an adult should take several minutes to cross the main island in efficient flight. Choose dimensions jointly with movement speed, sight distances, terrain complexity and density. Do not hardcode an enormous empty area for the sake of an advertised kilometer count. Start with a configurable kilometer-scale terrain, then time actual traversals. Server and clients must share identical terrain, water, collision proxies and placement seeds/version.

| Region (working names) | Geography and function |
| --- | --- |
| Wildwood | Dense forests, bushes, rabbit/deer prey, concealment, narrow escape routes |
| Great Valley | Open grasslands, sheep/cattle herds, rivers/lakes, obvious contested hunting grounds |
| Frostpeak Range | Mountain ridges, cliffs, caves, goats, snow and efficient launch points |
| Ashlands | Volcano/rocky slopes, dramatic vistas, thermals, later lava and hazard areas |
| Mistmarsh | Wetlands, water, vegetation, reduced visibility, drake/boar threats |
| South Coast | Beaches, coastal hills, freshwater access nearby, scattered small prey and hatchling-friendly terrain without protection |

Map features: freshwater lakes and connected rivers, navigable banks, terrain elevation, beaches, caves/rock shelters, high and low passages, cliff perches, natural routes and flight corridors. Include multiple resource clusters to avoid one mandatory combat funnel. Ensure each broad spawn region has viable small-dragon habitat and escape options. Caves need actual accessible space or explicit authored shelters; do not render fake cave entrances leading into solid collision.

### 9.2 Territory and nests

There are no capture points, ownership boundaries, taxes, territory buffs, territory UI, protected nests or clan claims. A dragon may naturally occupy a productive valley because it has food, water, thermal access and shelter. Others can enter, challenge it or take over when it leaves/dies. AI may remember and revisit valuable sites.

Nests are physical, exposed-to-attack resting sites, typically in caves, ledges or sheltered ground. Players may designate a suitable personal resting spot or use natural nests. A nest can provide moderately better recovery/shelter but does not grant invulnerability, exclusive prey or compulsory progression. No elaborate building/crafting system. If a marker exists, it is private to that player's interface and cannot reveal enemies.

Resting is active: stationary grounded dragons can recover faster when adequately fed/hydrated and out of combat, keep camera control, and stand/leave immediately. No mandatory sleep animation, offline waiting requirement or lengthy incapacitation.

### 9.3 Day/night and weather

Initial full day/night cycle: 35 real-world minutes (configurable target 30–40 min), synchronized by server clock. Lighting, sky color, shadows, visibility, ambient audio and some wildlife activity change with time. Night should remain playable; do not require players to crank monitor brightness. Optional accessibility settings should not grant omniscient night vision.

Add weather after core systems: clear, cloudy, rain, fog and occasional storms; snow at higher/cold elevations if appropriate. Moderate effects on visibility, wind, lift and wildlife behavior. No extreme weather that makes controls arbitrarily unresponsive or repeatedly kills hatchlings at spawn. Volcanic/lava hazard and dangerous cliff impacts can be later local hazards. Server determines gameplay-relevant weather and thermals; clients render it. Weather needs smooth transitions and predictable cues.

### 9.4 Vegetation and terrain interaction

Use instanced trees, bushes, grass and rocks, stable entity/placement identifiers, collision proxies and chunk-level visibility. Initial world has static vegetation. Planned destruction/regrowth:

- Size- and speed-appropriate collisions can knock down or damage trees. Hatchlings move around them; giant dragons can break smaller trunks. Large trees and rock remain meaningful obstacles.
- Fire breath can damage/scorch vegetation in its valid area, opening cover. Use bounded state transitions, not unlimited spreading forest fires. Avoid detailed persistent fire physics for every leaf or tree.
- State model example: `healthy → damaged/scorched → fallen → sapling → mature`, with timed, configurable regeneration. Server tracks only changed state and recovery timestamps; clients update the correct instance/collider. No daily reset required for regrowth.
- Larger dragon movement rustles bushes, knocks vegetation, produces louder footsteps and leaves larger footprints. Small dragons can hide inside dense vegetation and behind rocks.
- Vegetation resources recover at ecologically and competitively useful rates. Avoid enabling one player to permanently clear the island. Performance: no per-tree active rigid body or high-frequency simulation for the entire forest; use temporary visual physics locally and authoritative lightweight collision state.

### 9.5 Navigation and map

World map is fully revealed from the start, displaying terrain, regions, elevation cues, major freshwater and permanent landmarks. Display the player's own position/direction; no live positions of other dragons, wildlife, predators, temporary carcasses or global scent markers. Exploration means learning resource distribution and real-time ecology, not clearing fog of war. Allow zoom/pan and return to play quickly. Do not pause simulation while map is open.

## 10. Wildlife and food-web simulation

Wildlife is not counted in the playable dragon population cap. Every species has data-driven spawn habitat, size, nutritional value, movement, senses, behavior, predator/prey relationships, and target density. Start small; expand after the loop is stable.

| Wildlife | Habitat / behavior | Role |
| --- | --- | --- |
| Insects / small forage | Low-cost local patches in appropriate habitats | Supplemental hatchling nutrition; no need for thousands of networked insects |
| Rabbits | Forest edges, grass, coast; flee and hide | Primary easy hatchling prey |
| Sheep | Grassland herds; flock and flee | Juvenile/subadult prey |
| Goats | Rocky slopes, cliffs; use steep routes | Mountain prey |
| Deer | Forest and grassland; fast, wary | More mobile prey |
| Wild cattle/aurochs | Open grassland and water; herd, occasionally defend | High-value larger prey |
| Boar | Forest/wetlands; flee or charge when threatened | Defensive medium prey |
| Wolves | Forest/grassland; opportunistic pursuit; natural pack behavior for wildlife, not dragon groups | Hatchling threat |
| Drakes | Ground predators in forest, wetlands, rocky terrain | Natural threat to smaller dragons and wildlife |
| Wyverns | Cliffs and airspace; fly, hunt, circle and defend | Aerial predator with distinct silhouette from playable species |

The initial vertical slice should implement rabbits, sheep, cattle and one clearly recognizable predator (wolf or drake). Additional animals follow without rewriting the common wildlife behavior system. Non-playable predators can mature within limited ranges; they do not participate in endless playable dragon progression or leaderboard. Basic ecology:

- Prey graze/forage, roam, drink, flee, hide and sometimes defend themselves. Herding is lightweight animal behavior; no player dragon teams.
- Herds shift between food and freshwater over time, respond to threats and become temporarily depleted by hunting. Predators seek suitable prey or carcasses and flee from stronger threats. Use local population targets, spawn cooldowns, habitat and safe placement rather than instantly respawning at the kill site.
- Natural animal mortality and valid kills create finite carcasses. Budget replenishment and decay to maintain a sustainable food supply; avoid explosive entity growth or total prey collapse.
- Animals have credible navigation, not teleporting movement in view. Use simple species-specific locomotion, terrain-aware paths, spatial queries and local avoidance. Distant wildlife may use lower decision frequency while still respecting resource and movement rules.
- Design animal feeding values, respawn rates, danger and AI competition together with §5. Build telemetry showing total prey, nutritional inflow/consumption/decay, hunger death rates and regional scarcity.

## 11. Tracking, sound and stealth

### 11.1 Scent

`Q` activates a short directional scent pulse with a cooldown. Show approximate bearing, broad category (food, carcass, freshwater, nearby dragon trace if useful), and optionally an uncertain distance band, not exact wall-penetrating entity positions. Use bounded server-side range and perception queries; fade scent information. Large recent carcasses can have a greater detection radius. Weather/wind can moderately affect scent later; no requirement to model fluid dynamics. Scent must not become permanent radar. UI should be readable and dismissible.

### 11.2 Footprints and vegetation disturbance

Recent ground movement leaves sparse, decaying footprint events on suitable ground (more visible in mud/snow/sand, less on rock). Indicate direction, approximate size and freshness. Larger creatures leave bigger/deeper signs. Avoid sending or retaining every footstep indefinitely; bound memory by chunk, TTL and density, and batch/instance visuals. Use client rendering and server-validated track data. Foliage rustle and broken vegetation also reveal recent movement. Flying dragons generally do not leave ground footprints except takeoff/landing.

### 11.3 Roar and audio

`R` triggers an appropriately sized roar with cooldown. It is a communication, intimidation and territorial signal, not a magical human-player stun. Roars can frighten vulnerable prey/AI, attract attention, cause stronger AI to investigate, and disclose the source's approximate direction to nearby humans. A hatchling has a small vocalization; an elder roar carries across a larger area. Roaring is a deliberate risk.

Sound should convey distance, direction, relative size and action: wingbeats, footsteps, wind, animals, water, attacks, feeding, terrain impact and ambient biome sound. Use spatial audio and audio falloff, with appropriate caps for crowded battles. Include master, effects, ambient and music volume; optional visual equivalents for important alerts. Original procedural audio or properly licensed assets only. No copyrighted recordings from reference games. Start audio only after the user's interaction to respect browser autoplay restrictions.

### 11.4 Concealment

Small size, crouch, vegetation, terrain occlusion, darkness and green-species camouflage may reduce detectability. A dragon can physically hide behind objects or inside bushes; no enemy outline/nameplate or full-precision minimap reveal through solid terrain. Nameplates, if used, should be visible only at appropriate nearby line-of-sight ranges and must not defeat cover. AI uses comparable line of sight, hearing and scent limitations. Avoid perfect hiding via crouching in a visibly exposed location. Provide clear feedback for crouch state, not an absolute invisibility meter.

## 12. Dragon AI and autonomous ecosystem

AI dragons are first-class competitive entities, not stationary targets or decorative background creatures. A server with no humans should still contain a functioning ecosystem. The simulation should produce emerging leaders, deaths, resource competition, roaming, hunting and scavenging. No dragon alliances or AI team formation.

### 12.1 Architecture

Use utility-based decision-making plus explicit action state machines. Each AI evaluates needs, local perceptions, remembered locations, opportunities, risks and personality, then chooses a goal and executes it through the same legal movement/interaction/combat interfaces as humans. Avoid independent per-entity unbounded pathfinding or a large language model dependency.

```
Observe (bounded local senses + memory)
  -> update hunger, thirst, health, stamina, breath and injury needs
  -> score feasible goals (survival, reward, travel cost, risk, personality)
  -> select/retain goal using hysteresis and cooldowns
  -> choose route, locomotion mode and tactical action
  -> issue legal movement / attack / interaction input
  -> execute through authoritative simulation
  -> reassess when conditions change or decision interval expires
```

Example goal set: find/drink water, hunt suitable prey, feed, scavenge, avoid larger threats, flee current combat, pursue vulnerable rival, patrol productive area, seek cover/rest, move to better habitat, explore, recover stamina and takeoff/land. Resolve immediate threats before routine goals. Maintain a bounded memory of recent threats, successful hunting areas, known water and shelter, recently visited areas and last-seen carcasses, with timestamps and uncertainty. Information should become stale and require rediscovery. Do not grant perfect knowledge of all map entities or global leaderboard locations.

### 12.2 Personality dimensions

Generate seeded personality traits on AI spawn, with species tendencies as mild priors, not absolute behavior.

| Archetype | Behavioral tendency |
| --- | --- |
| Aggressive | Greater willingness to challenge nearby rivals when odds are acceptable |
| Cautious | Avoids larger opponents and prioritizes escape and survival |
| Opportunistic | Investigates nearby carcasses and weakened prey/rivals |
| Territorial | Revisits productive resource clusters and reacts to intruders |
| Nomadic | Moves among habitats to find prey and water |
| Ambusher | Uses cover, concealment and short committed attacks |

Use continuous traits (risk tolerance, aggression, curiosity, territorial tendency, patience, prey preference, retreat threshold) so opponents are not all identical. Remove any previously discussed social/alliance archetype. Nearby independent dragons may pursue the same goal coincidentally; they do not share objectives, resources, combat protection or private information.

### 12.3 Tactical behavior

- Select targets by relative size, injury/health cues, proximity, prey value, pursuit cost, stamina, available escape terrain and competitor risk. A hatchling should generally not challenge a healthy elder. An elder should not always waste energy chasing every tiny dragon.
- Choose ground vs. air pursuit, takeoff clearance, approach direction and landing site. Plan flight paths around terrain with affordable waypoints, altitude envelopes and local obstacle avoidance. For ground navigation, use a coarse terrain graph/navmesh or pathfinding grid with size/slope constraints. Stagger and bound expensive path requests.
- Aim breath and melee with reasonable reaction delays, turn limits and accuracy. Respect line of sight, reach, energy, cooldowns and collision. AI must not instantly rotate, see hidden entities, gain free food or attack during invalid states.
- Monitor fight progress. Retreat if the chance of survival deteriorates, stamina/health is low, or a larger dragon arrives. Seek tree cover, narrow passages, terrain obstruction or advantageous flight routes according to size. Injured wings influence choice of route.
- At a large carcass, weigh feeding reward against nearby threats. Approach, circle, wait, make opportunistic feeding attempts, or flee. Avoid deadlocks where every dragon repeatedly selects the same inaccessible goal.
- Treat roars, visible movement, footprints and scent as imperfect signals. Prey may flee from larger roars; AI dragons can investigate or retreat. A player may deliberately reveal their location by roaring.
- Apply goal hysteresis, minimum commitment durations and progress monitoring to prevent oscillation. If blocked, recover using a legal alternate path; do not teleport in view or repeatedly run into a wall.

### 12.4 AI fairness and scaling

AI consumes the same nutrients, resources and growth functions and takes the same damage as a player. No hidden bonuses, infinite stamina or scripted elder wins. AI death leaves a normal finite carcass. They can achieve the top leaderboard rank and are labeled subtly in the leaderboard, not with combat-revealing visual markers.

Use a shared spatial index for perception, collisions, target queries and interest management. Stagger AI decisions. Near relevant players and combat, use full simulation fidelity. Distant non-engaged AI/wildlife can update strategic decisions at lower frequency and use simpler path segments, but continue to obey motion, time, food, injury and death rules. Never spawn an invisible AI beside a player to simulate travel, or teleport an AI in/out of a fight due to LOD. Return to high fidelity before contact. Track AI CPU budget, path request queues, active goals, deaths and nutrition throughput. Include dev-only diagnostics (not public cheat interfaces) for AI decision traces and seeded reproducible scenarios.

## 13. Population management and island leaderboard

### 13.1 Fixed active dragon population

Set `targetDragonPopulation` per island: 50 for initial validated operation, 100 as a later validated option. The cap counts live active player-controlled and AI-controlled dragons of playable species. It does not include wildlife, non-playable predators, carcasses, safe-logged-out dragons, menus, dead spectators or queued admission requests. A disconnected but vulnerable live dragon counts as a human slot until resolved. During short spawn/death processing gaps the island may be below target, never above the configured maximum.

On fresh island creation only, initialize a deliberately mixed AI population to avoid an all-hatchling world. Illustrative distribution: 40% hatchlings, 30% juveniles, 20% subadults, 8% adults, 2% elders (round deterministically; tune later). Spread them across viable habitat and generate coherent nutrition, survival resource values and personalities. Do not use startup initialization to repeatedly grant mature dragons on every restart. In normal operation new bots start as hatchlings and grow naturally.

### 13.2 Join/leave transaction

- Validate identity, existing session, request limits, capacity, species, and spawn/resume location. Serialize admission and population modifications on the authoritative server.
- If there is an unfilled active slot, admit the human directly. Otherwise select the **smallest eligible AI dragon**. Eligibility: not engaged in combat, not being fed on/targeted, not in a critical interaction, and preferably outside the visibility/nearby interaction range of every human. Use size as the primary sorting criterion after safety filtering. If no suitable hidden bot is available, choose a faraway non-engaged bot only if removal will not visibly disrupt play; otherwise wait/retry and communicate the queue. Never remove a human, an engaged/visible bot in front of a player, or create a fake kill/carcass. Do not oversubscribe to solve a join.
- Commit bot removal and human spawn/resume atomically (or use a reservation plus rollback if admission fails). Cancel reservation on timeout. Never lose an existing saved dragon because a slot request fails.
- On human death, safe logout, bot death or other real slot vacancy, refill with a hatchling AI on the population manager's next appropriate spawn tick. Dead players can request immediate rehatch using the same admission logic; no mandatory spectator wait.
- If all slots are occupied by active humans/disconnected vulnerable humans, accept no additional dragon until a slot becomes available. Show a clear full/waiting state. Spectating should have an independent connection limit; do not allow unlimited spectators or unlimited menu sockets to exhaust the server.
- Store/restore live entities across planned server restart where practical. Do not wipe the island for leaderboard seasons or arbitrary scheduled rounds. Startup repair should reconcile missing/duplicate slots without producing food or deleting active human lives.

Invariant: `activeHumans + activeBots <= targetDragonPopulation`. Once pending death/spawn processing settles, equality should hold whenever safe spawns exist. Wildlife has its own configurable cap. Join/leave churn must not cause population inflation or nutritional farming.

### 13.3 Ranking

Rank current live dragons by authoritative mass, descending. Use deterministic tie-breaking (e.g., first reached current mass, then stable entity ID) without exposing hidden location. Show the top ten and personal rank/mass on HUD, update at a sensible rate rather than every render frame, and show the entire ranked population on `Tab`. Include name, species, growth stage and formatted mass; subtly label bots as AI. Clearly identify the player's row. Keep an active ranking independent of all-time records. No leaderboard boost from kills or cosmetics.

Names must be bounded, escaped and filtered for unacceptable content where practical. Do not render untrusted text with raw HTML. The leaderboard must handle ties, disconnect, safe logout, death, respawn and large mass display. Rankings should be consistent for all clients.

## 14. UI, accessibility and long-term records

### 14.1 Screens and HUD

Use a responsive desktop-first visual interface that fits the stylized-realistic game. Favor a lightweight, legible, natural dark/stone/metal palette and restrained ornamentation. Do not spend most of the prototype on decorative menus. Support browser resizing and common desktop resolutions.

| Screen | Required information/actions |
| --- | --- |
| Start menu | Play/continue, settings, guest identity/display name, concise controls, connection state |
| Species selection | Five species, representative preview, relative stats/playstyle, no locked gameplay benefits |
| Region selection | Original island map, regional habitat/descriptions, spawn confirmation |
| In-world HUD | Health, food reserve, hydration, stamina, breath; current stage, mass and next stage progress; top ten/personal rank; context interaction prompts; damage/injury alerts |
| Full map | Terrain, regions, water, landmarks, own location; no opponent or live food radar |
| Full leaderboard | All live playable dragons, rank, mass, species, stage, AI label |
| Settings/pause-like overlay | Rebind controls, audio, graphics, sensitivity, FOV, inverted flight, accessibility, exit/logout; explicit world remains live |
| Death recap | Cause, lifetime, final mass/stage, peak rank, kills, records; rehatch/change species/spectate/menu |
| Reconnect / full island | Connection progress, retry, useful error messages, queue state; avoid indefinite blank loading |
| Records & cosmetics | Personal bests, achievements, available/unlocked appearance options |

Do not show omniscient labels or target health through obstacles. Aiming/attack feedback should be clean; convey low resources and danger without covering the screen. Context prompts identify valid eat/drink/carry interactions and the reason a requested action fails. For feeding, present visible carcass depletion without a cluttered RPG inventory. Provide a graphics quality selector (render distance, shadows, particles, vegetation density, resolution scale, LOD) that preserves gameplay fairness. Reduce motion/screen shake and flashing effects; label resource bars with text/icons rather than color alone. Keyboard menu navigation, focus visibility, and readable font sizes are required. Ensure colorblind players can identify species through name/silhouette/marking rather than hue alone.

### 14.2 Guest records and cosmetics

Store per-guest lifetime records separately from live/saved dragons: largest mass, longest active life, best rank, lifetime deaths, total legal kills (players/bots/wildlife by category if useful), species records, and achievement progress. Track each life ID and finalize idempotently. Record peak rank server-side at a defined update cadence. Offline saved time should not inflate active lifetime.

Achievements can unlock visual-only horns, scale patterns, markings, eye colors or non-stat-altering details. Start with an achievable, data-driven catalog (e.g., reach adult, reach elder, top ten, #1, survive a defined period); no advantage-granting items, paid currencies, grind walls, or locked species. Cosmetics must not change collision size, combat reach, concealment stat or other gameplay capability; visual skins should not create a substantial stealth advantage. Persist on the server with guest identity. Provide an optional individual dragon name distinct from the persistent player display name if desired; use bounded sanitized strings. Keep defaults simple.

Growth-based visual/capability unlocks (sustained flight, anatomy, stronger roar, species-specific abilities) depend on current stage/species, not permanent account skill points. No complicated skill tree.

### 14.3 Communication

Roars and optional short, non-team communication signals are the initial in-game communication. No groups, group chat, private party channels or alliance mechanic. A moderated global text chat is a later planned option, gated on sanitization, length/rate limits, mute/block/report controls and a documented moderation policy. It is not needed for the first playable loop. Do not ship anonymous unmoderated global chat merely because it is easy to add. If moderation cannot be provided, leave global chat disabled and document the limitation.

## 15. Rendering, art and audio technical guidance

Use Three.js with a browser-appropriate WebGL renderer. Use stable, mutually compatible tool versions and lock dependencies. Prefer WebGL2-compatible baseline features over requiring experimental GPU APIs or platform-specific software. No assumption that every desktop has a powerful discrete GPU. Detect unsupported capabilities and provide a useful message rather than a black screen.

- Terrain: chunked mesh generation from deterministic height data with biome materials, slopes, water surfaces and transitions. Prefer efficient texture/material blends and sensible LOD; avoid enormous single meshes. Terrain collision uses the same height/collision data on the server. Caves/overhangs need explicit additional collision representation beyond a heightmap.
- Lighting: coherent sun direction, shadow cascades or bounded shadow coverage, sky/atmosphere, fog and ambient light. Use scalable shadows rather than shadow-casting every tree and actor. Water should look convincing without requiring costly multiple full-scene render passes on low graphics settings.
- Vegetation: instanced geometry, variation by biome, low-poly at distance, sensible near-tree silhouettes. Avoid thousands of separate draw calls. Spawn and density should be deterministic and visually coherent. Physics proxies can be simpler than visual geometry but must not cause obvious unfair invisible collisions.
- Characters: procedural mesh/profile generator and articulated transforms or skinned mesh. Smooth neck/tail curves, believable joint placement, wing surfaces and gradients. Model review from front/side/rear and near/far. Distinguish growth and species by anatomy, material and animation. Maintain a glTF integration boundary for optional future free assets.
- Effects: pooled particles for breath, dust, water spray, wing trails where useful, impact, scorch and weather. No particle-per-hit network replication. Use event-driven client effects with a budget and distance culling. Authoritative combat volumes are independent of visual particles. Avoid dazzling continuous flash or opaque effects that make combat unreadable.
- Audio: spatialized events, looping wind/ambient audio, dynamic wingbeat/footstep/roar scale, attack and hit feedback, volume controls. Use browser Web Audio for original synthesized cues when suitable, or properly licensed free sounds. No paid tools or services.
- Optimization: reuse meshes/materials, instancing, frustum/distance culling, LOD for geometry/animation, pooled resources, delta/interpolated remote transforms, asset preload only where useful, and cleanup on scene changes. Profile GPU/CPU before adding complex shaders. Never silently reduce authoritative gameplay view/cover semantics to gain FPS.

Maintain `assets/ASSET_LICENSES.md` or equivalent manifest: asset path, source, author, license, required attribution, and modifications. For procedural assets record original project ownership/creation. Prefer bundled/local assets with reproducible builds; no dependency on unapproved third-party runtime asset downloads.

## 16. Networking and simulation architecture

### 16.1 Technical direction

Proposed implementation stack (adapt to an existing compatible repo; do not rewrite solely to match naming):

| Layer | Default |
| --- | --- |
| Client | TypeScript, HTML/CSS, Vite development/build tooling, Three.js |
| Server | Node.js LTS-compatible TypeScript, real-time WebSocket transport (`ws` or existing equivalent) |
| Shared | TypeScript packages for protocol schemas, tuning, deterministic world definitions, common movement/math and types |
| Persistence | Local server-owned SQLite or existing reliable local datastore; migrations and backups; in-memory implementation only for early tests |
| Tests | Unit/integration test runner compatible with repo; headless scripted clients; browser E2E if tooling available |
| Development | npm workspaces or equivalent existing package manager, one documented local startup command, no paid services |

Exact package versions are not prescribed; verify compatibility with installed Node/toolchain and existing dependencies. Prefer small dependencies with appropriate licenses. Keep network protocol independent of rendering. Deploy locally first. Any hosting, paid service, external distribution or public deployment requires owner approval. Document how a future same-origin TLS reverse proxy could serve production HTTP/WebSocket securely without actually provisioning it.

### 16.2 Authoritative server loop

- Fixed-step simulation (initial 20 ticks/s, configurable; test stability and tune). Decouple network send cadence and AI strategic decisions from simulation tick. Use monotonic time and bounded catch-up steps; do not use variable render delta as authoritative time or let backlog spiral unbounded.
- Server owns entity identity, movement, velocity, collisions, habitat, weather clock, needs, attacks, damage, injuries, consumption, death, growth, spawns, ranking, persistence and all AI decisions. Client owns presentation, UI, local input capture, interpolation, predicted movement and cosmetic effects only.
- On each tick: ingest validated queued input; compute AI intent when due; integrate motion/collision; resolve valid attacks and interactions; apply resource drains/recovery and timed effects; finalize deaths and population updates; update relevant spatial/leaderboard state; publish snapshots/events and enqueue persistence as appropriate. Choose a consistent deterministic ordering and document it. Guard against double damage, death or consumption on same tick.
- Use explicit entity lifecycle events and IDs that cannot be reused ambiguously across lives. Separate stable guest identity, unique life ID, active entity ID, connection/session ID and carcass ID. Mark despawn reasons (`death`, `safe_logout`, `population_replacement`, etc.) for correct rewards and visuals.

### 16.3 Protocol and client synchronization

Version the protocol; validate messages at runtime (not just compile-time TypeScript). Example intent and event categories:

```
C -> S: join / resume / spawnRequest / input / interactIntent / logoutRequest / map-independent UI requests / ping
S -> C: welcome / admissionState / initialWorld / snapshot / spawn / despawn / combatEvent / feedResult / deathRecap / leaderboard / logoutResult / error / pong
```

Input carries monotonically increasing sequence, bounded movement axes, validated aim direction and action bitmask/buttons. The server derives time steps; never trust client dt, transform, health, mass, attack hit result, carcass quantity, entity ownership or cooldown. Normalize and clamp input, reject NaN/Infinity, stale/replayed/out-of-order commands as appropriate; rate-limit and bound message sizes. Input buttons must represent held/released state consistently. Server clears stale input to avoid disconnected clients moving/attacking forever. Guest WebSocket must be associated with a valid session.

Initial snapshot target 10–15 Hz (configurable). Send entity states relevant to the client; quantize where useful after measurement, use interpolation buffers for remote actors, predict local movement/input response and reconcile using acknowledged input sequence and authoritative state. Use smoothing for small corrections and clear controlled correction for larger ones; do not trust predictions for outcomes. Remote combat events and corpse updates must be timely and consistent. Reliable WebSocket transport is sufficient for initial development; handle backlog and disconnect rather than allowing unbounded queued messages. Avoid shipping the entire world on every tick.

Snapshot fields may include `serverTick`, `serverTime`, `lastProcessedInputSeq`, position, orientation, velocity, locomotion state, scale/mass, animation/attack state, visibility-appropriate appearance, and authoritative local resource state. Only send other dragons' detailed private needs/health/injury data when gameplay presentation legitimately requires it; leaderboard needs mass/stage/name, not exact positions. Stable world terrain and placements are delivered via seed/version and static chunks, with authoritative changes to vegetation/carcasses/etc. Interest entry sends full required state; interest exit/despawn removes stale client entities. Reconnect sends fresh authoritative state and resets prediction buffers.

### 16.4 Spatial relevance and collision

Use uniform spatial grid/hash or an equivalent measured partitioning scheme. Serve local queries for nearby dynamic actors, collision, breath cones, vegetation, scent, carcasses, footprint events, AI perception and replication. Include vertical/terrain separation where useful for flying. Avoid all-pairs O(N²) collision/perception on every tick, repeated per-agent scans of entire world and dynamic all-tree physics. Client interest range should account for large silhouettes and fast airborne movement. Use conservative prefetch/interest margins to prevent visible pop-in during fast approaches. Do not give clients precise globally hidden entity state simply because leaderboard is global. Occlusion-based replication can be conservative to avoid popping; do not promise perfect anti-wallhack protection in an open web client.

Use shared terrain queries and deterministic generation for ground elevations, water boundaries and collision geometry; server handles simplified but robust shape/segment tests. Rendering and simulation should share scale and placement metadata. Represent body, wings and other targeted zones with bounded volumes; no requirement to run per-polygon physics. Use swept checks at high speeds and consistent contacts. Model collisions explicitly around very large dragons and world boundaries.

### 16.5 Security and reliability

- Validate authorization per action and entity ownership. One controllable dragon per guest; don't allow duplicate session resume, foreign entity control, spawning other species illegally, health/food/mass overrides, or arbitrary debug commands from public clients.
- Validate WebSocket origins, production TLS, same-origin session/cookie handling, message schemas, input rates, payload sizes, usernames/chat and maximum connection counts. Rate-limit admission, rename, interaction and chat requests; sanitize output; keep secrets out of code and logs.
- Implement disconnect/reconnect, heartbeat/ping, stale-connection cleanup, graceful shutdown and persistence flush. Clear lifecycle errors on retry. Use non-blocking or appropriately batched storage to avoid DB work stalling every tick.
- Keep dev-only cheats and diagnostics explicitly disabled in production mode; bind local development tools to localhost by default. No real personal data required; document guest data retention and deletion/reset options.
- Treat client input as untrusted, even from a browser on localhost. Include automated tests for malformed, oversized, replayed and unauthorized messages and concurrent admission/resume. No claims of comprehensive penetration testing without actual testing.

## 17. Suggested repository structure and development ergonomics

If creating a new repository, use a straightforward workspace layout. If there is existing code, use equivalent boundaries and preserve compatible tooling.

```
/
  README.md                     # setup, run, controls, testing, limitations
  CODEX_HANDOFF.md               # this spec; preserve decisions
  AGENTS.md                     # concise agent instructions, if appropriate
  package.json
  package-lock.json              # or existing package-manager lockfile
  .gitignore
  .env.example                   # nonsecret configuration defaults
  apps/
    client/
      src/
        game/                    # scene/rendering, models, camera, input
        net/                     # transport, interpolation, prediction
        ui/                      # menu, HUD, map, records, settings
        audio/
        assets/
    server/
      src/
        net/                     # sessions, validation, transport
        simulation/              # fixed-step authoritative world and systems
        ai/                      # utility goals, memory, navigation
        world/                   # terrain, ecosystem, population manager
        persistence/             # guest, live/saved dragons, records, world
  packages/
    shared/
      src/
        protocol/
        config/                  # species, growth, needs, combat, wildlife
        math/
        world/
        movement/
  assets/ASSET_LICENSES.md
  docs/
    DESIGN_DECISIONS.md
    ROADMAP.md
    BALANCING.md
    TEST_PLAN.md
    PERFORMANCE.md
  tests/                         # integration and scenario fixtures
  tools/                         # local load tests, simulation/benchmark tools
```

Keep game tuning centralized and testable. Prefer composable simulation systems or simple entity-component-style data organization rather than a single huge game file or speculative overengineered ECS. Distinguish simulation from rendering; shared code should not depend on DOM or Three.js. Use typed IDs and runtime validation across boundaries. Record schema versions and seed/version for world generation. Use deterministic test seeds and injectable clocks. Do not require proprietary assets or credentials to run locally.

Proposed root scripts (adapt to actual repo and document what exists): `npm install`, `npm run dev` (client + local server), `npm run build`, `npm run typecheck`, `npm test`, `npm run lint`, `npm run test:integration`, `npm run loadtest -- --population 50`. Add a documented command for a second client and any deterministic test environment. A local quickstart should include exact URLs/ports, guest flow, controls, and troubleshooting. Development reset/wipe utilities must be explicit, local-only, clearly destructive and never automatically run against real saved data.

## 18. Persistence, telemetry and performance gates

### 18.1 Persistence

Store schema-versioned data for guest identities, active/saved lives, life results, records, achievements, cosmetic choices, world seed/time, AI state, relevant wildlife/carcasses, and changed vegetation. Use transactions or equivalent atomic writes for death finalization, safe logout, admission/resume, finite food accounting where persistence matters, and record updates. Save active world at bounded intervals and on graceful shutdown; choose an explicit crash-recovery policy (last committed checkpoint plus idempotent recovery). Document expected possible rollback after an unclean crash rather than claiming zero data loss. Store portable timestamps and correctly restore timed effects/decay/regrowth. Decide whether world time pauses during server downtime; default: pause the simulation while offline, resume from last committed snapshot, do not surprise players with offline deaths.

For initial local implementation, a single authoritative process and local database are sufficient. Do not introduce distributed services, Kubernetes, paid database, microservices or message queues before there is a demonstrated need. Keep migration/backup/restore instructions. Validate restored population, entities, alive/saved state, unique life IDs, food quantities and leaderboard consistency. No duplicated carcasses or active lives after restart. Avoid automatic destructive schema resets.

### 18.2 Operational telemetry (local/dev first)

Expose safe local diagnostics, log structured events, and provide a simple dev overlay or console metrics. No external analytics service required. Track:

- Sim tick duration (mean/p95/max), skipped/late ticks, AI decisions and path jobs, actor counts, memory, snapshot sizes/rate, bytes per connected client, connection count, admission queue and rejected inputs.
- Client frame rate/frame time (median/p95), draw calls, active meshes/instances, animation/particle counts, render quality and memory trend if measurable.
- Growth times, stage distribution, hunger/thirst deaths, species distribution and win/kill metrics, elder lifetimes, carcass yields, nutritional inflow/consumption/decay, regional wildlife density and scavenging contribution.
- Important correctness counters: duplicate death/food events, illegal spawn attempts, active player/bot cap violations, failed reconnects, snapshot correction magnitude, collision recovery, and blocked AI goals.

Do not collect unnecessary personal information or transmit analytics externally. Use anonymized local identifiers and short bounded logs. Record test environment, Node version, browser/OS, CPU/GPU/RAM if known, network conditions, simulation settings, seed and workload.

### 18.3 Performance targets and validation

These are targets, not guarantees; document actual results and revise architecture/tuning based on measurement.

| Area | Initial gate |
| --- | --- |
| Server simulation | 20 Hz initial tick; with 50 live dragons plus configured wildlife, p95 tick should stay below the 50 ms tick interval, with meaningful headroom; monitor sustained overruns and catch-up |
| Local client | Aim for 60 FPS on representative desktop hardware; minimum goal of playable 30 FPS in normal scenes on documented lower settings; report measured p95 frame time as well as average |
| Busy scene | Test several dragons feeding/fighting at a large carcass, with terrain, vegetation and breath FX; no sustained stalls, unbounded memory or broken synchronization |
| Connection | Two actual browser clients plus headless clients; test latency/jitter where possible, local prediction, remote interpolation and reconnect; report workload and limitations |
| Population | 50 live dragon entities with bots and multiple real/headless human sessions, plus wildlife; join/leave stress; verify cap and no duplicated spawns/food |
| Expansion | Repeat with 100 active dragons and realistic human/bot mixes only after 50 passes. Distinguish 100 simulated entities from 100 concurrent network clients; do not claim the latter unless tested |
| Endurance | Run a documented sustained session (initial 30–60 minutes) to check memory trend, AI behavior, population, food economy and tick timing |

Measure with no humans (all AI), typical mixed human/bot load, many connected clients, and dense hotspot load. Profile and optimize actual bottlenecks before scaling; test interest management and LOD effects without compromising game rules. If the environment cannot run graphics tests or full load tests, mark them unverified and provide reproducible steps for manual validation. No performance claims based solely on a successful compile.

## 19. Milestones, acceptance criteria and review gates

**Implement incrementally. The first requested Codex execution is Milestone 0 then Milestone 1, or the next unfinished milestone if the repository already contains working progress.** The owner may explicitly authorize continuing to further milestones. Complete current tests and give a clear report before expanding scope. Every milestone should leave the repository runnable. Do not let future feature interfaces displace the playable loop.

### Milestone 0 — Repository audit and runnable foundation

**Deliverables:** inspect current files and instructions; choose/adapt workspace structure; pin compatible dependencies; write quickstart and working project documentation; minimal authoritative server, protocol version, client build, local startup, test harness, no-cost asset policy. If starting from scratch, use the default architecture in §§16–17.

**Acceptance:** clean documented install/build/typecheck/test commands work in the available environment (or failures are explicitly documented); browser connects to real local server; server reports health/tick and rejects malformed messages; no paid tools or service dependencies; all changes scoped to project. Record initial decisions and tooling constraints. Do not stop at M0 if M1 is feasible in the same execution.

### Milestone 1 — First controllable networked dragon

**Deliverables:** original coherent procedural articulated dragon, usable island terrain with elevations, coast/water, trees, lighting and sky; third-person camera; WASD/arrows, mouse/pointer lock, sprint, takeoff, mouse-directed flight, gliding, landing, basic melee and sustained breath with authoritative cooldown/damage against test entities; two simultaneous independent clients controlling different dragons; server movement/collision and basic snapshots; simple HUD and settings for core controls.

**Acceptance:** independently open two browser sessions (or distinct guest sessions), move, fly, glide and land; each sees the other move and attack smoothly enough for play; no client can set mass/health/position or damage by sending arbitrary claims; breath and melee contact obey server range; ground and water/terrain do not cause constant clipping; procedural dragon visibly has connected anatomy, articulated wings, walk/flight motion; camera remains usable across sample scales; Escape/menu/focus loss works; local commands/tests documented. No placeholder multiplayer implementation that only renders scripted clones. If visual testing is impossible, say so and provide manual test steps.

### Milestone 2 — Survival, food, growth and first complete player life

**Deliverables:** five initial species variants, broad spawn regions and legal hatchlings, initial wildlife (rabbit, sheep, cattle, one predator), finite edible carcasses, feeding/drinking, all five needs, continuous growth/stage transitions and scaling, basic regeneration, death recap, respawn, mass-based leaderboard, menu/species flow. Add enough habitat/food sources for viable hatchling hunting. Initial AI survival primitives and population manager can be introduced here to support the loop; the deep AI gate is M3.

**Acceptance:** hunt, kill, consume and gain mass; feed while full; shared carcass consumption conserves quantity; health/resource drain and recovery are functional; no passive growth or kill XP; starvation/dehydration eventually kill without shrinking mass; five stages and collision/model scaling work; death resets life and creates exactly one corpse; quick respawn works; spawn avoids active combat; two clients receive consistent food, damage, death and rank. Demonstrate adult target in a reproducible successful hunting scenario or record current measured time and calibration needs. All species selectable, no groups.

### Milestone 3 — Competitive AI population and 50-slot island

**Deliverables:** utility-based AI, local senses, personalities, hunting, feeding/drinking, growth, flight, combat, fleeing, recovery, memory and pathing; startup mixed ages; fixed population with smallest-eligible AI replacement; top ten/full leaderboard with bot labels; configurable AI budgets and initial load tests. Improve animal AI, prey distribution and carcass hotspots. AI uses shared gameplay systems.

**Acceptance:** 50 target live dragons plus separate wildlife budget; no humans still yields active hunting, growth, combat and deaths; bots can rank #1 through actual game rules; joining removes a safe smallest eligible AI without carcass or population increase; leaving/death refills correctly; all-human full case queues/refuses cleanly; simultaneous joins and churn do not duplicate slots; AI avoids obvious dead ends and reacts to threats, can use flight and escape; 50-entity scenario and busy hotspot benchmark reported. Document differences between entity count and actual network concurrency.

### Milestone 4 — Guest persistence, interface and life continuity

**Deliverables:** secure guest identity, safe logout, combat disconnect grace/reconnect, local persistent storage, saved dragons and records, restart recovery, death recap refinement, rebinding, map, graphics/audio settings, achievements and cosmetic unlock framework, basic bounded spectating. Add full leaderboard and all-time personal bests if incomplete.

**Acceptance:** close/reopen browser with same valid guest and resume safely saved dragon; logout during combat rejected or cancelled; abrupt disconnect remains vulnerable; reconnect resumes same life; no duplicate resumes from two tabs; restart restores committed world/dragon state; records/cosmetics survive death but physical growth does not; death to rehatch works without waiting on spectator; spectator cannot access hidden live coordinates; settings persist and rebind without stuck input. Verify schema migrations, backup/recovery docs and guest-browser-data limitation. No account registration required.

### Milestone 5 — Complete island ecology and traversal

**Deliverables:** remaining regions/biomes, caves, rivers and cliffs; day/night and moderate weather; thermal updrafts; crouch/concealment, scent, footprints and roar/audio; active rest/nest sites; expanded wildlife (goat, deer, boar, wolves, drakes, wyverns, forage), herd movement and sustainable prey cycles; swimming and carry/drop; stronger AI terrain planning and territorial/resource memory; vegetation damage, destruction and regrowth; localized environmental hazards.

**Acceptance:** map displays landmarks/water but no opponent radar; natural shelter and narrow paths genuinely help hatchlings evade; updraft improves climb efficiency; rest allows camera control and immediate departure; weather and day/night sync across clients and remain playable; scent/prints are bounded approximate local signals; roar can affect AI but does not stun humans; vegetation changes and regrowth are visible and authoritative; carried carcass preserves finite amount; each wildlife type has habitat and plausible behavior; non-playable predators are not ranked; ecological telemetry shows replenishment and resource pressure without runaway entity growth. Validate several-minute adult traversal target and tune region layout.

### Milestone 6 — Combat depth, morphology, balance and presentation

**Deliverables:** stage-dependent anatomical progression, distinctive species bodies and elemental breath, directional melee/wing damage, burns/bleeding, tail strike, dive strike, wing buffet, speed-sensitive collisions, visible damage, enhanced animation and spatial audio, UI/cosmetic polish. Tune all survival/growth/species values. Consider secondary injuries only if the initial three are enjoyable. Optional moderated global chat only if safety controls and policy are in place.

**Acceptance:** all five species have recognizable differentiated visuals and fair viable playstyles; combat power scales more slowly than mass; small dragons retain escape options; injuries have readable bounded effects and recover naturally; zero stamina permits controlled descent; no unavoidable stunlock or trivially lethal contact spam; attacks/FX and hit detection align; large carcass contest supports multiple scavengers, no food duplication; no mandatory sleep; representative players/scenarios test adulthood ~20–30 minutes, and report outliers/balance gaps. Art and audio manifest complete; no paid assets. Any disabled optional chat or advanced injury features are documented rather than falsely marked complete.

### Milestone 7 — Reliability, optimization and capacity expansion

**Deliverables:** profile, fix and validate full planned loop under 50-slot and 100-slot configurations; network interest management, LOD/instancing, AI budget tuning, error/reconnect reliability, automated regression and endurance tests; secure deployment documentation without actual public provisioning. Review all approved scope and documented deferred items.

**Acceptance:** actual measured reports for normal and dense battle scenes, all-AI and mixed load, connection and churn; demonstrate 50-slot gate and attempt 100-slot expansion with documented results. If 100 fails, keep default 50, identify bottleneck and next action; do not market unsupported capacity. No population, food, lifecycle or persistence corruption in tested conditions; restart/reconnect tested; install/run/build/tests reproducible; no unapproved spending/deployment; all implemented features are playable, not nominally present. Final known limitations and balance assumptions explicitly recorded.

## 20. Acceptance test catalog (cross-milestone)

Use automated unit/integration tests for pure simulation/protocol logic, headless clients for network and load scenarios, and actual browser/manual play tests for camera, art, flight feel and usability. Add tests as features arrive. Use deterministic seeds, fake/injected time where appropriate, and explicit expected outcomes. Do not fabricate manual test results. Prefer tests that exercise the real authority path, not only mocks of core logic.

| ID | Scenario | Expected result |
| --- | --- | --- |
| G01 | Eat valid food at low and full hunger | Hunger replenishes; nutrition increases in both cases; mass increases monotonically |
| G02 | Wait without eating | No passive growth; needs drain appropriately |
| G03 | Compare equal nutrition increments at small and huge size | Later mass gain is smaller but positive; no hard cap/NaN |
| G04 | Cross growth threshold and take damage | Smooth morphology/stats; no unintended full heal/teleport |
| G05 | Two dragons consume last food simultaneously | Total consumed cannot exceed carcass budget; no duplicate growth |
| G06 | Kill, despawn, logout, abandon | Genuine death creates one bounded corpse; administrative removals create none |
| G07 | Repeated hatchling deaths / food recycling | Cannot sustainably farm growth from spawn churn; corpse conversion bounded |
| G08 | Starve or dehydrate | Health decreases; mass does not shrink; death and recap occur once |
| C01 | Breath hits in range, blocked by terrain, energy depleted | Valid hit only; occluded/invalid hit rejected; attack stops at depletion |
| C02 | Melee input repeated rapidly or replayed | Cooldown/wind-up honored; no duplicate damage |
| C03 | Small dragon attacks injured larger dragon | Damage and possible opportunistic kill according to actual stats; no hidden immunity |
| C04 | Wing hit, burn, bleed; logout/rejoin | Bounded status effects, correct recovery, no relogging exploit |
| M01 | Ground/flight state transitions with terrain | Stable takeoff, steering, glide, landing; no tunneling or stuck state |
| M02 | Stamina exhausted midair | Powered climb unavailable; controlled glide/landing remains |
| M03 | High-speed impact vs. incidental contact | Appropriate bounded damage only for valid hard impacts; no overlap spam |
| M04 | Remap keys, blur, Escape, reopen menu | Inputs reset, pointer lock releases, settings persist; world continues |
| P01 | Fresh target island population | Correct mixed AI count; wildlife counted separately |
| P02 | Human joins full bot-populated island | Replace smallest eligible bot safely; no food, no capacity overshoot |
| P03 | Simultaneous admissions / no eligible bot | Atomic decisions, waiting state if necessary, no deleted human or duplicate slot |
| P04 | Human/bot death, logout and reconnect | Correct refill, same live entity on reconnect, death idempotent |
| P05 | All slots human | New dragon admission denied/queued without exceeding cap |
| A01 | AI survival/flight/feeding scenario | Uses valid inputs, resources, target senses and actual nutrition; grows naturally |
| A02 | AI hides/flees from larger threat | Uses feasible route, reacts to risk, no omniscient tracking or teleport |
| A03 | AI #1 ranking | Real mass-based ranking, AI label in leaderboard |
| N01 | Two actual clients connect, see same events | Authoritative transforms, damage, carcass and rank agree within interpolation rules |
| N02 | Malformed, oversized, stale/replayed/unauthorized input | Rejected/limited; no world corruption or unauthorized effects |
| N03 | Network jitter/disconnect/reconnect | Prediction reconciles, stale inputs cleared, single life remains |
| S01 | Safe logout and resume | Countdown and combat lock enforced; exact saved mass/needs/injuries restored appropriately |
| S02 | Simultaneous resume from two tabs | One controllable life; no duplicate spawn or food |
| S03 | Graceful restart and checkpoint recovery | Committed world/lives/records restore; no duplicate deaths/carcasses |
| S04 | Death after achieving a record | Reset life; keep cosmetic/record data |
| W01 | Nest, rest and concealment | No forced sleep; camera remains responsive; shelter helps without immunity |
| W02 | Footprints/scent/roar | Local, bounded, approximate signals; no global player radar or human stun |
| W03 | Vegetation damage/regrowth | Correct collider and visual state; timed recovery; no uncontrolled forest fire |
| W04 | Carry and drop prey | Same entity, finite food budget and decay; legal drop on hit/death |
| W05 | Synchronized weather/thermals | Consistent gameplay effects; meaningful glide/lift; playable visibility |
| U01 | Map and leaderboard | Own position, landmarks, top ten and personal rank; full list; no rival coordinates |
| U02 | Death and optional spectate | Quick rehatch request; spectator limited, no mandatory delay |
| U03 | No groups anywhere | No team mechanics, UI, protocol, friendly-fire exemption, party chat or AI dragon team formation |
| F01 | 50 active dragons + wildlife endurance | Document tick/frame/memory/network metrics, correctness and tuning |
| F02 | Dense carcass battle | Multiple feed/attack events synchronized; bounded visual/AI performance costs |
| F03 | 100 active dragons and client load | Document actual mix/concurrency and metrics; retain 50 default if gate fails |

## 21. Tuning configuration and assumptions register

Use a versioned configuration file/module and human-readable tuning notes. Treat all the example values below as proposals requiring calibration. Do not scatter constants in client-only code. Add units to fields (seconds, meters, kilograms, units/tick, rates/second). Keep authoritative config on server, expose only needed public values to client.

| Parameter | Initial assumption / desired target |
| --- | --- |
| Active dragon population | 50 validated first; optional 100 later |
| Initial age mix | 40/30/20/8/2% hatchling/juvenile/subadult/adult/elder; normal AI rebirth hatchling |
| Adult progression | Roughly 20–30 minutes successful active hunting; faster possible through scavenging |
| Elder progression | Roughly 45+ minutes successful life; no maximum |
| Growth thresholds | Illustrative mass ratios 1, 3, 12, 40, 120; continuous beyond elder |
| Growth curve | Concave power curve with p between 0 and 1; calibrate K and p |
| Corpse nutrient conversion | Initial 25–40% of growth-producing nutrition for dragons; little/no hatchling reward |
| Combat scale | Sublinear health/damage scaling; preserve agility trade-offs |
| Island traverse | Several minutes efficient adult flight; measure to select terrain size/speed |
| Day/night | Initial 35 minutes per full cycle |
| Safe logout | 15-second stationary countdown, 25-second combat lock, 30-second disconnect grace (tunable) |
| Simulation | 20 Hz initial; snapshot 10–15 Hz; tune against actual load |
| AI frequency | Near/full simulation, stagger strategic decisions; distant lower decision cadence; measure CPU |
| Spectate | Bounded/delayed follow view, immediate rehatch request; no live free camera |
| Species balance | Mostly 10–20% comparable-stage differences initially; validate with playtests |
| Client frame rate | 60 FPS target, 30 FPS minimum goal on documented lower settings |

Decisions not explicitly fixed by the owner: precise formulas, mass units/thresholds, species names/elements, region names/dimensions, AI trait weights, logout timings, storage engine, exact dependency versions, browser controls added for carry/free-look, performance budgets and initial artwork implementation. These are practical starting defaults chosen to make development executable. Keep them configurable and report deviations/measurement, not as settled gameplay facts. Do not ask the owner to decide every constant before a prototype; make reasonable reversible choices and document them. Seek approval for major product-direction changes, paid expenditures, public deployment, destructive operations or scope additions.

## 22. Explicitly deferred / excluded product scope

The following were discussed as possible future expansions, not required implementation in the current single-island desktop guest roadmap. Do not build them unless the owner later requests them: breeding and player-controlled offspring/genetics; human settlements, villages or dragon hunters; multiple islands/server selection; alternate procedural islands; account registration/cross-device identity; mobile/touch support; underwater gameplay; expansive crafting/building, seasons or complex climate-survival meters. Seasonal migration beyond current day/night/herd/ecological movement can be considered after the core. There is no requirement to purchase assets or use external generation to reach polish.

**Groups and their derivatives are excluded entirely**, not an assumed later milestone. No group chat, group roster, invitations, allies/friendly-fire, clan ownership, group radar, AI alliances, team scoring or team combat bonuses. Only reconsider with explicit future owner approval. Ordinary wildlife herds/packs, independent contested carcass feeding, proximity-based environmental signals and individual territorial behavior are not dragon groups.

## 23. Suggested Codex instructions

### 23.1 Kickoff prompt (copy into Codex with this file in repository root)

```text
Build the browser-based multiplayer 3D dragon survival game specified in
CODEX_HANDOFF.md. Treat that document as the approved game-design and technical
handoff; read the entire file before editing. If it has a different filename,
use the attached handoff as the source of truth and preserve it in the repo.

First inspect the repository, AGENTS.md/other project instructions, existing
code, dependencies and available tools. Work with the existing architecture
where practical. If the repo is empty, initialize the TypeScript/Three.js client,
Node.js authoritative WebSocket server and shared workspace described in the
handoff. Design multiplayer correctly from the first implementation.

For this execution, complete Milestone 0 and Milestone 1 (or the next unfinished
milestone if the repository already has a working foundation). Build a real
runnable vertical slice: an original coherent articulated dragon, third-person
camera, island terrain, responsive ground and aerial movement, takeoff, glide,
landing, breath/melee and two independent clients connected to a real
server-authoritative world. Do not replace gameplay with screenshots, a menu,
a mock network or disconnected stubs. Focus on playability before decoration.

Implement the full roadmap incrementally, not in one giant pass. Keep later
features in the documented backlog; do not claim they are complete unless they
work and pass acceptance tests. The game is free-for-all: do not implement
any groups, alliances, parties, friendly-fire exemptions, group chat or AI
teams. No mandatory sleep or passive/time-based growth. Keep the island cap
configurable (50 target first, 100 only after testing) and design for AI to fill
vacant dragon slots. No spending, paid Fal generations, asset purchases, paid
APIs, paid infrastructure, or public deployments without my explicit prior
approval. Use decent original procedural assets or properly licensed free assets
and document their provenance. Do not copy reference-game assets.

Make reasonable reversible decisions when unspecified; document them. Do not
ask for permission to set normal tuning constants. Stop and report a genuine
blocker if a major architectural trade-off, destructive action, external paid
service or approval is required. Preserve unrelated files and user changes.
Do not push to remotes or deploy publicly unless I explicitly request it.

Run the project and relevant tests yourself. Validate two-client multiplayer
and actual gameplay wherever the environment permits. Run build, typecheck and
tests, fix problems, and document exact setup/run commands, verified behavior,
actual test results, any unverified manual checks, known limitations and what
changed. Do not claim visual or performance results you have not measured.
Update README.md and docs/ROADMAP.md with milestone status and concrete next
steps. At the end of the milestone, give me a concise implementation report
with changed files, commands to run the game, how to test, bugs/limitations and
recommendation for the next milestone. Stop at the milestone boundary for review.
```

If the handoff is attached to a Codex task rather than copied into the repo, instruct Codex to save it as `CODEX_HANDOFF.md` before implementation. The current download uses the descriptive filename `dragon_survival_codex_handoff.md`; both refer to this same specification. A short `AGENTS.md` can point to the handoff and repeat hard constraints, but should not duplicate the whole design or contradict existing repository instructions.

### 23.2 Continuation prompt (use after reviewing a milestone)

```text
Continue the dragon survival game using CODEX_HANDOFF.md and the actual current
repository state. Read docs/ROADMAP.md, prior decision/test notes and existing
code first. Run the current build/tests and fix any blocking regression. Complete
Milestone [N] as defined in the handoff, including its acceptance criteria.
Preserve working gameplay and authoritative networking. Implement end-to-end,
not as TODOs or speculative architecture. Keep the no-groups, no-paid-services,
no-public-deployment constraints. Update tuning/config, README, tests, roadmap,
performance notes and known limitations with actual results. If a criterion is
not validated, mark it unverified and give exact reproduction steps. Stop after
a runnable milestone and summarize changes, tests, how I can play it, and the
next milestone. Do not start unrelated later scope without my approval.
```

### 23.3 Playtest and polish prompt (after a milestone is runnable)

```text
Playtest and audit the current dragon survival build against CODEX_HANDOFF.md.
Focus on movement/flight feel, camera, readability, multiplayer correctness,
AI behavior, survival/growth balance, and actual measured performance. Identify
the highest-impact issues; reproduce them with tests or documented manual steps.
Fix bugs and tune configurable values without expanding product scope. Preserve
server authority, finite food, the active population cap, guest persistence,
free-for-all/no-groups gameplay and no-spend constraints. Run relevant tests
and report before/after measurements where available. Clearly distinguish tested
behavior from recommendations or unverified assumptions. Deliver a playable
build, updated documentation and a short prioritized list of remaining issues.
```

### 23.4 Expected milestone report template

- **Milestone / status:** complete, partial, or blocked; criteria individually accounted for.
- **What is playable:** specific user actions and observable behavior.
- **Changes:** key files/modules, important architectural/tuning decisions, migrations if any.
- **Run locally:** exact install/start/build/test commands, URLs, two-client instructions, prerequisites.
- **Verification:** test command results, actual browser checks, performance workload/results, unverified tests.
- **Known issues / trade-offs:** specific symptoms, limitations, blockers, and suggested remedies.
- **Next milestone:** recommended scope and any decision requiring owner input.
- **Cost/deployment:** confirm no unapproved paid services or public deployment were used; disclose any external assets with licenses.

---

## Final product north star

The game is successful when being a vulnerable hatchling, taking flight, finding an opportunity, growing into a powerful dragon and fighting to maintain island dominance is compelling even before every polish feature ships. Large dragons should create opportunity as well as danger. AI should sustain that experience without a full server. The best prototype is not the one with the most checkboxes; it is the smallest working multiplayer island that proves this loop, then grows deliberately into the complete design.
