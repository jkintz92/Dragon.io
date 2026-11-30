import { ISLAND, WORLD_SEED } from './tuning.ts';
import { LAKES } from './survival.ts';
import { LAVA, RIVERS, SHELTERS } from './environment.ts';

export interface Point { x: number; y: number; z: number }
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const heading = (yaw: number, pitch = 0): Point => ({
  x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch)
});

const smooth = (a: number, b: number, value: number) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const peak = (x: number, z: number, cx: number, cz: number, width: number, depth: number) =>
  Math.exp(-(((x - cx) / width) ** 2 + ((z - cz) / depth) ** 2));

interface Waterway { name: string; x: number; z: number; radius: number; level: number }
interface Segment { name: string; x: number; z: number; y: number; dx: number; dz: number; dy: number; width: number; length: number }
const riverBuckets = new Map<number, Segment[]>();
const waterCell = 64;
const waterKey = (x: number, z: number) => z * 128 + x;
for (const river of RIVERS) for (let i = 1; i < river.points.length; i++) {
  const [x, z, y] = river.points[i - 1], [nx, nz, ny] = river.points[i];
  const segment = { name: river.name, x, z, y, dx: nx - x, dz: nz - z, dy: ny - y,
    width: river.width, length: (nx - x) ** 2 + (nz - z) ** 2 };
  const pad = river.width * 1.85;
  for (let bx = Math.floor((Math.min(x, nx) - pad) / waterCell); bx <= Math.floor((Math.max(x, nx) + pad) / waterCell); bx++) {
    for (let bz = Math.floor((Math.min(z, nz) - pad) / waterCell); bz <= Math.floor((Math.max(z, nz) + pad) / waterCell); bz++) {
      const key = waterKey(bx, bz), nearby = riverBuckets.get(key) ?? [];
      nearby.push(segment);
      riverBuckets.set(key, nearby);
    }
  }
}
function riverSample(x: number, z: number, margins: number): (Waterway & { distance: number }) | undefined {
  let best: (Waterway & { distance: number }) | undefined;
  const entries = riverBuckets.get(waterKey(Math.floor(x / waterCell), Math.floor(z / waterCell)));
  if (!entries) return;
  for (const segment of entries) {
    const t = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.length, 0, 1);
    const px = segment.x + segment.dx * t, pz = segment.z + segment.dz * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance > segment.width * margins || (best && best.distance < distance)) continue;
    best = { name: segment.name, x: px, z: pz, radius: segment.width, level: Math.max(0, segment.y + segment.dy * t), distance };
  }
  return best;
}

function rawHeight(x: number, z: number) {
  const angle = Math.atan2(z, x);
  const coast = ISLAND.radius + 91 * Math.sin(angle * 3 + 0.65) + 58 * Math.cos(angle * 5 - 0.9)
    + 29 * Math.sin(angle * 9);
  const edge = coast - Math.hypot(x, z);
  const inland = smooth(6, 104, edge);
  const waves = Math.sin(x * 0.041 + Math.sin(z * 0.05)) * Math.cos(z * 0.056) * 3.1
    + Math.sin(x * 0.133 + z * 0.082) * 1.1 + Math.cos(z * 0.18 - x * 0.08) * 0.65;
  const mountain = 102 * peak(x, z, -67, -126, 52, 71) + 64 * peak(x, z, -125, -90, 52, 45)
    + 60 * peak(x, z, -38, -150, 30, 45) + 70 * peak(x, z, 91, -97, 49, 62)
    + 39 * peak(x, z, 148, -28, 49, 47) + 30 * peak(x, z, -132, 52, 60, 48);
  const strata = Math.sin(x * 0.16 + z * 0.08) * Math.sin(z * 0.11) * Math.min(9, mountain * 0.12);
  const valley = -9 * peak(x, z, 21, -20, 43, 96);
  const height = Math.max(-19, edge * 0.23 - 1.6) * (1 - inland) + inland * (14 + mountain + valley + waves + strata);
  const meadow = 1 - smooth(28, 52, Math.hypot(x - ISLAND.spawnX, z - ISLAND.spawnZ));
  const broad = smooth(190, 425, Math.hypot(x, z)) * inland;
  const ice = 150 * peak(x, z, -462, -551, 140, 174) + 73 * peak(x, z, -690, -743, 204, 120)
    + 64 * peak(x, z, -252, -980, 237, 155);
  const rim = 116 * peak(x, z, 512, -480, 155, 162) - 55 * peak(x, z, 512, -471, 47, 39)
    + 46 * peak(x, z, 783, -609, 209, 205);
  const hills = 33 * peak(x, z, 710, 486, 384, 435) + 36 * peak(x, z, -759, 288, 289, 315)
    + 29 * peak(x, z, 187, 1027, 280, 111) + 19 * Math.sin(x * .009) ** 2 * Math.cos(z * .006) ** 2
    - 6 * peak(x, z, -583, 451, 170, 160);
  const cliffs = Math.min(10, (ice + rim) * .083) * Math.sin(x * .055 + z * .023) * Math.sin(z * .043);
  let result = lerp(height + broad * (ice + rim + hills + cliffs), 13.7 + 0.008 * (z - ISLAND.spawnZ) + 0.004 * x, meadow);
  for (const lake of LAKES) {
    const d = Math.hypot(x - lake.x, z - lake.z);
    if (d >= lake.radius + 9) continue;
    const basin = lake.level - 3.8 + 4.5 * (d / lake.radius) ** 2;
    result = lerp(basin, result, smooth(lake.radius + 1, lake.radius + 9, d));
  }
  const river = riverSample(x, z, 1.85);
  if (river) {
    const r = river.distance / river.radius;
    const bottom = river.level - 3.5 + 3.6 * r ** 2;
    result = Math.min(result, lerp(bottom, result, smooth(.92, 1.85, r)));
  }
  for (const shelter of SHELTERS) {
    const d = Math.hypot(x - shelter.x, (z - shelter.z) * .48);
    if (d < 29) result = lerp(shelter.base, result, smooth(5, 29, d));
  }
  return result;
}

const cells = ISLAND.extent * 2 / ISLAND.cell;
const grid = new Float32Array((cells + 1) ** 2);
for (let z = 0; z <= cells; z++) {
  for (let x = 0; x <= cells; x++) {
    grid[z * (cells + 1) + x] = rawHeight(x * ISLAND.cell - ISLAND.extent, z * ISLAND.cell - ISLAND.extent);
  }
}

export function terrainHeight(x: number, z: number) {
  const gx = clamp((x + ISLAND.extent) / ISLAND.cell, 0, cells - 0.0001);
  const gz = clamp((z + ISLAND.extent) / ISLAND.cell, 0, cells - 0.0001);
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const u = gx - ix, v = gz - iz;
  const i = iz * (cells + 1) + ix;
  const a = grid[i], b = grid[i + 1], c = grid[i + cells + 1], d = grid[i + cells + 2];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export function freshwater(x: number, z: number) {
  return LAKES.find(lake => Math.hypot(x - lake.x, z - lake.z) < lake.radius + 2) ?? riverSample(x, z, 1.03);
}

export function waterLevel(x: number, z: number) {
  return freshwater(x, z)?.level ?? ISLAND.sea;
}

export function surfaceWater(x: number, z: number) {
  const inland = freshwater(x, z);
  const level = inland?.level ?? ISLAND.sea;
  if (terrainHeight(x, z) >= level - .025) return null;
  return { name: inland?.name ?? 'Open ocean', level, x, z };
}

export function dryLand(x: number, z: number, height = terrainHeight(x, z)) {
  return height >= waterLevel(x, z) + ISLAND.shoreFloor;
}

export function terrainSlope(x: number, z: number) {
  return Math.hypot(terrainHeight(x + 1, z) - terrainHeight(x - 1, z),
    terrainHeight(x, z + 1) - terrainHeight(x, z - 1)) / 2;
}

export function randomFrom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export interface Obstacle extends Point { id: number; kind: 'pine' | 'rock' | 'brush'; size: number; radius: number; height: number; variant: number }
const obstacleGrid = new Map<number, Obstacle[]>();
const gridSize = 16;
function bucket(x: number, z: number) {
  return Math.floor(z / gridSize) * 512 + Math.floor(x / gridSize);
}
export const obstacles: readonly Obstacle[] = (() => {
  const out: Obstacle[] = [];
  const random = randomFrom(WORLD_SEED);
  for (let i = 0; i < 25000; i++) {
    const range = i < 4800 ? 555 : ISLAND.radius * 2.08;
    const x = (random() - 0.5) * range, z = (random() - 0.5) * range;
    if (i >= 4800 && Math.hypot(x, z) < 275) continue;
    const y = terrainHeight(x, z);
    const selector = random(), variant = random();
    if (Math.hypot(x - ISLAND.spawnX, z - ISLAND.spawnZ) < 31 || y < 1.7 || freshwater(x, z)
      || SHELTERS.some(s => Math.abs(x - s.x) < s.width + 5 && Math.abs(z - s.z) < s.depth + 11)
      || Math.hypot(x - LAVA.x, z - LAVA.z) < LAVA.radius + 10) continue;
    const slope = terrainSlope(x, z);
    const grove = Math.sin(x * 0.078) * Math.cos(z * 0.066) + 0.36 * Math.sin((x + z) * 0.12);
    const pine = y > 4 && y < 69 && slope < 0.77 && selector < (grove > -0.12 ? 0.57 : 0.085);
    const brush = !pine && y < 61 && slope < .65 && selector > .7 && selector < .84;
    if (!pine && !brush && (selector < 0.91 || slope > 1.5)) continue;
    const size = pine ? 2.1 + random() ** 1.65 * 4.2 : brush ? 1.3 + variant * 1.75 : 0.48 + random() ** 2 * 3.3;
    const object: Obstacle = {
      id: i, kind: pine ? 'pine' : brush ? 'brush' : 'rock', x, y, z, size, variant,
      radius: size * (pine ? 0.139 : brush ? .68 : 0.78), height: size * (pine ? 1.75 : brush ? .63 : 0.95)
    };
    out.push(object);
    const key = bucket(x, z);
    const entries = obstacleGrid.get(key) ?? [];
    entries.push(object);
    obstacleGrid.set(key, entries);
  }
  return out;
})();

export function obstaclesNear(x: number, z: number, radius: number) {
  const result: Obstacle[] = [];
  for (let j = Math.floor((z - radius) / gridSize); j <= Math.floor((z + radius) / gridSize); j++) {
    for (let i = Math.floor((x - radius) / gridSize); i <= Math.floor((x + radius) / gridSize); i++) {
      for (const obstacle of obstacleGrid.get(j * 512 + i) ?? []) {
        if (Math.hypot(x - obstacle.x, z - obstacle.z) <= radius) result.push(obstacle);
      }
    }
  }
  return result;
}

export function hiddenAt(x: number, y: number, z: number, scale: number, gone?: ReadonlySet<number>) {
  return SHELTERS.some(s => Math.abs(x - s.x) < s.width && Math.abs(z - s.z) < s.depth
    && y < s.base + s.height && scale * 1.35 < s.height)
    || scale < 1.65 && obstaclesNear(x, z, 5).some(o => o.kind === 'brush' && !gone?.has(o.id)
      && Math.hypot(o.x - x, o.z - z) < o.radius + .45 && Math.abs(y - o.y) < 2);
}

export function foliageHeight(plant: Obstacle) {
  return plant.size * (plant.kind === 'pine' ? 1.91 : 1.0);
}

export function blocked(x: number, y: number, z: number, radius: number, height = radius, canopy = false,
  gone?: ReadonlySet<number>, crouched = false, flatten?: (plant: Obstacle) => boolean) {
  for (const shelter of SHELTERS) {
    if (Math.abs(z - shelter.z) > shelter.depth + radius || Math.abs(x - shelter.x) > shelter.width + 2.3 + radius
      || y > shelter.base + shelter.height + 2.5 || y + height < shelter.base) continue;
    const roof = y + height > shelter.base + shelter.height;
    const wall = Math.abs(x - shelter.x) + radius > shelter.width;
    if (roof || wall) return true;
  }
  const pad = radius + (canopy ? 4 : 3.2);
  for (let j = Math.floor((z - pad) / gridSize); j <= Math.floor((z + pad) / gridSize); j++) {
    for (let i = Math.floor((x - pad) / gridSize); i <= Math.floor((x + pad) / gridSize); i++) {
      for (const object of obstacleGrid.get(j * 512 + i) ?? []) {
        if (gone?.has(object.id) || (object.kind === 'brush' && !flatten && (crouched || !canopy))) continue;
        const foliage = canopy && object.kind === 'pine' && y + height > object.y + object.size * .57;
        const top = foliage ? object.size * 1.91 : object.height;
        if (y > object.y + top || y + height < object.y) continue;
        const width = foliage ? Math.max(object.radius, (1.98 - (y - object.y) / object.size) * object.size * .35)
          : object.radius;
        if ((x - object.x) ** 2 + (z - object.z) ** 2 >= (radius + width) ** 2) continue;
        if (object.kind !== 'rock' && flatten?.(object)) continue;
        if (object.kind !== 'brush' || (!crouched && canopy)) return true;
      }
    }
  }
  return false;
}

export function lineClear(from: Point, to: Point, radius = 0.08, canopy = false, gone?: ReadonlySet<number>) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const steps = Math.ceil(distance / 0.68);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = lerp(from.x, to.x, t), y = lerp(from.y, to.y, t), z = lerp(from.z, to.z, t);
    if (y < Math.max(terrainHeight(x, z), ISLAND.sea) + radius || blocked(x, y - radius, z, radius, radius * 2, canopy, gone)) return false;
  }
  return true;
}

