# Milestone 2 balance

Authoritative tuning is in `packages/shared/src/survival.ts` and `packages/shared/src/tuning.ts`. All five species start at 12 kg. Juvenile, Subadult, Adult and Elder begin at 36, 144, 480 and 1,440 kg. Mass is `12 × (1 + nutrition / 52)^0.83` kg, with continuous gains past Elder. Body scale is the cube root of mass relative to hatchling mass. Health and attack power scale sublinearly, and larger dragons turn more slowly.

Rabbit, bighorn sheep, wild cattle and wolf carcasses start with 13, 31, 59 and 34 nutrition respectively. A dragon corpse contains 34% of its life’s assimilated nutrition. Hatching and killing grant zero growth. Edible remains expire after 105 seconds or disappear at depletion. Health regeneration requires adequate reserves and seven seconds outside combat.

## Reference hunts

Run from the repository root with Node.js 24:

```sh
node tools/calibrate-growth.ts valley
node tools/calibrate-growth.ts coast
```

The deterministic Verdant pilot starts as a hatchling with actual wildlife. It uses normal server movement, attacks, feeding and drinking. The clock advances by authority ticks as fast as the machine can simulate. It uses snapshot positions to navigate and has no competing players.

| Start | Juvenile | Subadult | End | Kills | Drinks |
| --- | ---: | ---: | --- | ---: | ---: |
| Great Valley | 0:51 | 4:08 | Adult at 23:21, 480.06 kg | 128 | 13 |
| South Coast | 2:32 | — | Dehydration at 9:52, 99.31 kg | 22 | 3 |

The Great Valley result falls in the handoff’s 20–30 minute target. The pilot can lose time when a shoreline route stalls. The South Coast pilot died after an approach failed, although both the browser test and deterministic water test successfully drank at Coastwater. Timing still needs a human playtest and contested-island calibration. Early stages progress faster in the scripted Great Valley run than the draft first-life estimates.


## Milestone 6 balance

Damage growth now uses mass ratio to the power of 0.27. Maximum health still scales at 0.55. Breath deals 82% of the standard direct damage to player-species dragons. That leaves more time to disengage while preserving prey damage. Bleeding and burns occupy one bounded slot each. A directional hit can injure one wing, and low-stamina gliding remains controllable.

Run `node tools/calibrate-combat.ts` for stationary breath trades at equal growth stages across all five species. The first defeat came after 2.6–4.6 seconds at hatchling size and 11.0–18.1 seconds at adult size. At elder size five matchups reached the 25-second limit. Obsidian won the hatchling and adult stationary trades. This workload excludes movement, terrain escape, and stamina tactics, which matter for assessing Tempest and Frost.

The growth pilots use the updated water network, ordinary actions and local predator defense. Both still fell short of the 20–30 minute target. Great Valley survived, ending at 287.69 kg after the 35-minute limit. South Coast died of dehydration at 24:52 and 228.18 kg. Feeding conservation and the 480 kg adult threshold were preserved. Human growth timing remains open for review.

| Start | Juvenile | Subadult | Outcome | Kills | Drinks |
| --- | ---: | ---: | --- | ---: | ---: |
| Great Valley | 2:33 | 10:07 | 287.69 kg at 35:00 | 23 | 22 |
| South Coast | 1:06 | 11:31 | Dehydration at 24:52, 228.18 kg | 23 | 15 |
