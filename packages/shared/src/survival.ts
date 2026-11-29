import type { Palette } from './tuning.ts';

export const SPECIES = {
  ember: { name: 'Inferno', trait: 'Stronger flame · Burns energy faster', health: 1, bite: 1.05, fire: 1.16, range: 1.04, cost: 1.15, speed: 1, turn: 1, endurance: 1, metabolism: 1.06 },
  ash: { name: 'Obsidian', trait: 'Tough hide · Slower turns', health: 1.18, bite: 1.18, fire: 1.02, range: .9, cost: 1.04, speed: .93, turn: .86, endurance: .94, metabolism: 1.16 },
  jade: { name: 'Verdant', trait: 'Efficient hunter · Lighter bite', health: .98, bite: .89, fire: .91, range: .98, cost: .93, speed: 1.04, turn: 1.05, endurance: 1, metabolism: .84 },
  storm: { name: 'Tempest', trait: 'Agile flyer · Lower health', health: .86, bite: .95, fire: .95, range: 1.04, cost: 1, speed: 1.12, turn: 1.16, endurance: 1.04, metabolism: 1 },
  frost: { name: 'Frost', trait: 'Flight endurance · Moderate flame', health: 1.05, bite: 1, fire: .92, range: 1, cost: .9, speed: .98, turn: .96, endurance: 1.2, metabolism: .93 }
} satisfies Record<Palette, { name: string; trait: string; health: number; bite: number; fire: number;
  range: number; cost: number; speed: number; turn: number; endurance: number; metabolism: number }>;

export const REGIONS = {
  coast: { name: 'South Coast', description: 'Open meadow, rabbits and nearby freshwater.', x: 1, z: 90, radius: 41 },
  valley: { name: 'Great Valley', description: 'Open grazing land with sheep and cattle.', x: 27, z: -9, radius: 44 },
  wood: { name: 'Wildwood', description: 'Dense cover, small prey and roaming wolves.', x: -83, z: 34, radius: 43 }
} as const;
export type Region = keyof typeof REGIONS;
export const REGION_IDS = ['coast', 'valley', 'wood'] as const;
export const LAKES = [
  { x: 39, z: 112, radius: 13, level: 13.1, name: 'Coastwater' },
  { x: 49, z: -32, radius: 15, level: 8.9, name: 'Valley Mere' },
  { x: -91, z: 14, radius: 12, level: 12.7, name: 'Wildwood Tarn' }
] as const;

export const NEEDS = {
  reserve: 100, hungerPerSecond: .26, thirstPerSecond: .43,
  activityDrain: 1.29, hungerFromNutrition: 3.2, drinkPerSecond: 46, drinkRange: 3.25,
  starveDamagePerSecond: 5.5, dehydrationDamagePerSecond: 8.5,
  recoveryFractionPerSecond: .016, recoveryMinReserve: 38, recoveryDelaySeconds: 7,
  interactionSpeed: 4.5, feedRange: 4, nutritionPerSecond: 7.5, initialHunger: 100,
  initialHydration: 100, carcassSeconds: 105, dragonNutritionFraction: .34,
  spawnClearance: 16, spawnCombatClearance: 34, spawnCombatSeconds: 6
} as const;

export const GROWTH = { hatchKg: 12, nutritionK: 52, exponent: .83 } as const;
export const STAGES = [
  { name: 'Hatchling', ratio: 1 }, { name: 'Juvenile', ratio: 3 }, { name: 'Subadult', ratio: 12 },
  { name: 'Adult', ratio: 40 }, { name: 'Elder', ratio: 120 }
] as const;
export type Stage = typeof STAGES[number]['name'];

export function growth(nutrition: number) {
  const ratio = Math.pow(1 + nutrition / GROWTH.nutritionK, GROWTH.exponent);
  let index = 0;
  while (index + 1 < STAGES.length && ratio >= STAGES[index + 1].ratio) index++;
  const stage = STAGES[index];
  const next = STAGES[index + 1];
  return { ratio, kg: GROWTH.hatchKg * ratio, scale: Math.cbrt(ratio), stage: stage.name,
    nextStage: next?.name ?? null, progress: next ? (ratio - stage.ratio) / (next.ratio - stage.ratio) : 1 };
}

export const WILDLIFE = {
  rabbit: { name: 'Rabbit', health: 17, scale: .27, nutrition: 13, pace: 4.5, sprint: 8.1, notice: 19, respawn: 36 },
  sheep: { name: 'Bighorn sheep', health: 53, scale: .58, nutrition: 31, pace: 2.6, sprint: 6.8, notice: 21, respawn: 58 },
  cattle: { name: 'Wild cattle', health: 113, scale: .91, nutrition: 59, pace: 2.1, sprint: 5.4, notice: 16, respawn: 84 },
  wolf: { name: 'Grey wolf', health: 64, scale: .56, nutrition: 34, pace: 3.4, sprint: 9.2, notice: 27, respawn: 94 }
} as const;
export type Wildlife = keyof typeof WILDLIFE;

