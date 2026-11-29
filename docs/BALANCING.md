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

