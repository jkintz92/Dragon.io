import type { Obstacle } from './world.ts';
import { NETWORK, WORLD_SEED } from './tuning.ts';

export const TERRAIN_REVISION = 5;
export const ENV = {
  daySeconds: 35 * 60, weatherSeconds: 125, scentSeconds: 4.8, scentCooldown: 9,
  scentsRange: 93, printSeconds: 23, printRadius: 23, maxPrints: 850, printInterval: .75,
  roarSeconds: 3, roarCooldown: 10, roarRadius: 70, maxRoars: 32, vegetationRegrow: 90, scorchFade: 58,
  vegetationHealth: 48, swimSpeed: 5.3, swimDrain: 3.1, carriedSpeed: .72,
  autoRestTicks: 44, restRecovery: 2.6, nestRecovery: 3.5, volcanicDamage: 9
} as const;

export const THERMALS = [
  { name: 'Caldera Updraft', x: 491, z: -375, radius: 96, lift: 13 },
  { name: 'Icewall Lift', x: -401, z: -430, radius: 91, lift: 11 },
  { name: 'Valley Updraft', x: 93, z: -119, radius: 30, lift: 8 },
  { name: 'North Coast Lift', x: 242, z: -978, radius: 101, lift: 12 },
  { name: 'South Rim Lift', x: -213, z: 1042, radius: 107, lift: 12 }
] as const;
export const SHELTERS = [
  { name: 'Fern Arch', x: -54, z: 69, base: 16.3, width: 4.7, depth: 9, height: 3.45 },
  { name: 'Frostpeak Grotto', x: -471, z: -466, base: 55, width: 5.3, depth: 13, height: 4.1 },
  { name: 'Ash Vault', x: 428, z: -357, base: 35, width: 5.6, depth: 12, height: 4.6 },
  { name: 'Reedbank Overhang', x: -585, z: 429, base: 10, width: 5.0, depth: 12, height: 3.8 }
] as const;
export const NESTS = [
  ...SHELTERS.map(s => ({ name: s.name, x: s.x, z: s.z, radius: s.width - 1 })),
  { name: 'Frost Perch', x: -509, z: -521, radius: 9 },
  { name: 'Marsh Rest', x: -591, z: 478, radius: 9 }
];
export const RIVERS = [
  { name: 'Glasswater', width: 14, points: [[52, 113, 13.1], [98, 126, 11.4], [169, 158, 10.2], [273, 222, 8.7],
    [411, 208, 7.3], [572, 329, 5.4], [849, 444, 3.2], [1138, 488, 1.0], [1414, 432, 0]] },
  { name: 'Mire Run', width: 17, points: [[-568, 488, 8.4], [-650, 501, 7.4], [-760, 454, 6.3], [-930, 504, 5.2],
    [-1050, 665, 3.4], [-1220, 762, 1.2], [-1450, 831, 0]] }
] as const;
export const LAVA = { name: 'Cinder vents', x: 510, z: -459, radius: 27 } as const;

export type Weather = 'clear' | 'clouds' | 'rain' | 'mist' | 'gusts' | 'snow';
export interface SkyState { time: number; phase: number; weather: Weather; windX: number; windZ: number; strength: number }
export interface Traversal {
  tick: number;
  carried?: boolean;
  flatten?: (plant: Obstacle) => void;
  wing?: number;
  chill?: number;
  gone?: ReadonlySet<number>;
}

export function skyAt(tick: number): SkyState {
  const time = tick / NETWORK.tickHz;
  const block = Math.floor(time / ENV.weatherSeconds);
  const hash = ((Math.imul(block + 6, 1664525) ^ WORLD_SEED) >>> 0) % 100;
  const weather: Weather = block === 0 ? 'clear' : hash < 23 ? 'clouds'
    : hash < 39 ? 'mist' : hash < 62 ? 'rain' : hash < 75 ? 'gusts' : hash < 85 ? 'snow' : 'clear';
  const strength = Math.min(1, (time % ENV.weatherSeconds) / 10);
  const angle = block * 1.63 + .97;
  const speed = weather === 'gusts' ? 3.1 : weather === 'clear' ? .55 : 1.27;
  return { time, phase: ((time / ENV.daySeconds) + .27) % 1, weather, windX: Math.sin(angle) * speed * strength,
    windZ: Math.cos(angle) * speed * strength, strength };
}

export function weatherLift(sky?: SkyState) {
  return sky?.weather === 'gusts' ? 1 + .17 * sky.strength
    : sky?.weather === 'rain' || sky?.weather === 'snow' ? 1 - .16 * sky.strength : 1;
}

export function thermalLift(x: number, z: number, heightAboveGround: number) {
  if (heightAboveGround < 2 || heightAboveGround > 215) return 0;
  let lift = 0;
  for (const thermal of THERMALS) {
    const r = Math.hypot(x - thermal.x, z - thermal.z) / thermal.radius;
    if (r >= 1) continue;
    const fade = Math.min(1, heightAboveGround / 12, (215 - heightAboveGround) / 33);
    lift = Math.max(lift, thermal.lift * (1 - r * r) * fade);
  }
  return lift;
}
