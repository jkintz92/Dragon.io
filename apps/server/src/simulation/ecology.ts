import type { SkyState } from '../../../../packages/shared/src/environment.ts';
import { STEP } from '../../../../packages/shared/src/movement.ts';
import type { Actor, Motion } from '../../../../packages/shared/src/protocol.ts';
import { GROWTH, NEEDS, REGIONS, WILDLIFE } from '../../../../packages/shared/src/survival.ts';
import type { Wildlife } from '../../../../packages/shared/src/survival.ts';
import { WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { angleDelta, blocked, dryLand, heading, hiddenAt, lineClear, randomFrom, surfaceWater, terrainHeight, terrainSlope } from '../../../../packages/shared/src/world.ts';

export function safeGround(x: number, z: number, scale: number) {
  const y = terrainHeight(x, z);
  return dryLand(x, z, y) && terrainSlope(x, z) < .65 && !blocked(x, y + .08, z, .84 * scale, scale * 1.8);
}

export function nearbyGround(x: number, z: number, scale: number, range: number,
  accept: (x: number, z: number) => boolean = () => true): Point | undefined {
  for (let i = 0; i <= 180; i++) {
    const angle = i * 2.399963;
    const d = range * Math.sqrt(i / 180);
    const px = x + Math.cos(angle) * d, pz = z + Math.sin(angle) * d;
    if (safeGround(px, pz, scale) && accept(px, pz)) return { x: px, y: terrainHeight(px, pz), z: pz };
  }
}

export interface Habitat {
  id: number; kind: Wildlife; x: number; z: number; generation: number; nextAt: number;
}

export function habitats(expanded = false) {
  const random = randomFrom(WORLD_SEED ^ 8130);
  const list: Habitat[] = [];
  for (const [region, count] of [[REGIONS.coast, 11], [REGIONS.valley, 15], [REGIONS.wood, 14]] as const) {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2, radius = 12 + random() * 48;
      const kind = region === REGIONS.coast
        ? (i < 7 ? 'rabbit' : i < 10 ? 'sheep' : 'cattle')
        : region === REGIONS.valley ? (i < 5 ? 'rabbit' : i < 11 ? 'sheep' : 'cattle')
          : i < 8 ? 'rabbit' : i < 12 ? 'sheep' : 'wolf';
      const point = nearbyGround(region.x + Math.cos(angle) * radius, region.z + Math.sin(angle) * radius,
        WILDLIFE[kind].scale, 22, (x, z) =>
          Math.hypot(x - REGIONS.coast.x, z - REGIONS.coast.z) > 10 &&
          list.every(other => Math.hypot(x - other.x, z - other.z) > 5));
      if (point) list.push({ id: list.length, kind, x: point.x, z: point.z, generation: 0, nextAt: 0 });
    }
  }
  if (expanded) for (const [xc, zc] of [[119, 45], [-23, -78]] as const) {
    for (let i = 0; i < 8; i++) {
      const kind = i < 4 ? 'rabbit' : i < 7 ? 'sheep' : 'cattle';
      const angle = i * 2.4 + random() * .65, reach = 9 + random() * 26;
      const point = nearbyGround(xc + Math.cos(angle) * reach, zc + Math.sin(angle) * reach, WILDLIFE[kind].scale, 16,
        (x, z) => list.every(site => Math.hypot(site.x - x, site.z - z) > 5));
      if (point) list.push({ id: list.length, kind, x: point.x, z: point.z, generation: 0, nextAt: 0 });
    }
  }
  for (const [region, species] of [
    [REGIONS.frostpeak, ['rabbit', 'rabbit', 'rabbit', 'goat', 'goat', 'goat', 'goat', 'goat', 'goat', 'wyvern']],
    [REGIONS.ashlands, ['rabbit', 'rabbit', 'rabbit', 'goat', 'boar', 'deer', 'deer', 'wyvern', 'wyvern']],
    [REGIONS.marsh, ['rabbit', 'rabbit', 'rabbit', 'boar', 'boar', 'boar', 'deer', 'deer', 'deer', 'drake', 'drake']],
    [REGIONS.wood, ['deer', 'deer', 'deer', 'boar']]
  ] as const) {
    for (const [i, kind] of species.entries()) {
      const angle = (i + 1) * 2.4 + random() * .7, d = 22 + random() * (region.radius * .9);
      const point = nearbyGround(region.x + Math.cos(angle) * d, region.z + Math.sin(angle) * d, WILDLIFE[kind].scale, 32,
        (x, z) => list.every(other => Math.hypot(x - other.x, z - other.z) > 7));
      if (point) list.push({ id: list.length, kind, x: point.x, z: point.z, generation: 0, nextAt: 0 });
    }
  }
  // The first coast hunting route passes an open meadow at the tree line.
  list.unshift({ id: -1, kind: 'rabbit', x: 4, z: 69, generation: 0, nextAt: 0 });
  return list;
}

interface Threat {
  id: string; motion: Motion; scale: number; health: number; kind: Actor['kind'];
}

export function wildlifeMotion<T extends Threat>(animal: Threat, home: Habitat, sky: SkyState, creatures: Iterable<T>,
  gone?: ReadonlySet<number>, roar?: Point & { scale: number }) {
  const time = sky.time;
  const { motion: s } = animal;
  const species = WILDLIFE[home.kind];
  const airborne = home.kind === 'wyvern';
  const predator = home.kind === 'wolf' || home.kind === 'drake' || airborne;
  const darkness = Math.sin(sky.phase * Math.PI * 2) < -.28;
  const reducedSight = sky.weather === 'mist' ? .28 : sky.weather === 'rain' || sky.weather === 'snow' ? .16 : 0;
  let nearest: T | undefined, buddy: T | undefined;
  let nearestDistance = species.notice * (1 - reducedSight * sky.strength), buddyDistance = 11;
  for (const candidate of creatures) {
    if (candidate === animal || candidate.health <= 0 || candidate.kind === 'effigy') continue;
    const distance = Math.hypot(s.x - candidate.motion.x, s.z - candidate.motion.z);
    if (candidate.kind === home.kind) {
      if (distance >= 2.6 && distance < buddyDistance && ['cattle', 'sheep', 'deer', 'goat'].includes(home.kind)) {
        buddy = candidate;
        buddyDistance = distance;
      }
      continue;
    }
    const isPrey = predator && ['rabbit', 'sheep', 'goat', 'deer', 'boar'].includes(candidate.kind)
      && candidate.scale < animal.scale * 1.28;
    if (candidate.kind !== 'dragon' && !isPrey) continue;
    if (Math.abs(s.y - candidate.motion.y) > (airborne ? 32 : 3.1)) continue;
    if (candidate.motion.crouched && distance > 5
      && hiddenAt(candidate.motion.x, candidate.motion.y, candidate.motion.z, candidate.scale, gone)) continue;
    if (distance < nearestDistance && distance > .05 && lineClear(
      { x: s.x, y: s.y + animal.scale, z: s.z },
      { x: candidate.motion.x, y: candidate.motion.y + candidate.scale, z: candidate.motion.z }, .08, false, gone
    )) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  const defensive = (home.kind === 'cattle' || home.kind === 'boar') && animal.health < species.health * .85;
  const threatSize = nearest?.kind === 'dragon' ? nearest.scale / GROWTH.hatchScale : nearest?.scale ?? 0;
  const confront = nearest && (predator && threatSize < (home.kind === 'wolf' ? 1.66 : 1.85) || defensive && threatSize < 1.42);
  const phase = home.id * 2.619 + Math.floor(time / 9 + home.id * .111) * 1.47;
  const exit = Math.hypot(s.x - home.x, s.z - home.z);
  const dx = home.x - s.x, dz = home.z - s.z;
  let aim = exit > 21 ? Math.atan2(dx, -dz) : phase;
  const nocturnal = home.kind === 'wolf' || home.kind === 'drake' || home.kind === 'boar';
  let speed = species.pace * (Math.sin(time * .48 + home.id) < -.13 ? .16 : .65) * (darkness === nocturnal ? 1 : .76);
  if (roar && !nearest && roar.scale > animal.scale * 1.18 && exit < 42) {
    aim = Math.atan2(s.x - roar.x, roar.z - s.z);
    speed = species.sprint * .83;
  }
  if (buddy && !nearest && exit < 20 && buddyDistance > 5) aim = Math.atan2(buddy.motion.x - s.x, s.z - buddy.motion.z);
  if (nearest) {
    const target = nearest.motion;
    aim = Math.atan2((target.x - s.x) * (confront ? 1 : -1), (s.z - target.z) * (confront ? 1 : -1));
    speed = confront && nearestDistance < 2.15 ? .5 : species.sprint;
    if (!confront && exit > 42) aim = Math.atan2(dx - (target.x - s.x) * .8, -dz + (target.z - s.z) * .8);
  }
  const nextYaw = s.yaw + Math.max(-.31, Math.min(.31, angleDelta(s.yaw, aim)));
  if (airborne) {
    s.mode = 'flight';
    const dir = heading(nextYaw);
    const pace = nearest && confront ? species.sprint : species.pace;
    const x = s.x + dir.x * pace * STEP, z = s.z + dir.z * pace * STEP;
    const floor = terrainHeight(x, z);
    const desired = nearest && confront && nearestDistance < 20 ? nearest.motion.y + nearest.scale * .86 : floor + 14 + Math.sin(time * .53 + home.id) * 4;
    const target = Math.max(floor + 1.2, desired);
    s.vy = Math.max(-7, Math.min(9, (target - s.y) * 1.15));
    s.y = Math.max(floor + 1.2, s.y + s.vy * STEP);
    s.x = x; s.z = z; s.yaw = angleDelta(0, nextYaw);
    s.vx = dir.x * pace; s.vz = dir.z * pace;
    s.pitch = Math.atan2(s.vy, pace) * .48;
    return nearest && confront && nearestDistance < 3.3 && Math.abs(nearest.motion.y - s.y) < 2.9 ? nearest : undefined;
  }
  for (const offset of [0, .65, -.65, 1.35, -1.35, 2.3]) {
    const yaw = nextYaw + offset;
    const dir = heading(yaw);
    const x = s.x + dir.x * speed * STEP, z = s.z + dir.z * speed * STEP;
    const floor = terrainHeight(x, z);
    const maxSlope = home.kind === 'goat' ? 1.16 : .66;
    if (!dryLand(x, z, floor) || terrainSlope(x, z) > maxSlope || blocked(x, floor + .08, z, .82 * animal.scale,
      animal.scale * 1.3, false, gone)) continue;
    s.vx = dir.x * speed;
    s.vz = dir.z * speed;
    s.x = x;
    s.z = z;
    s.y = terrainHeight(x, z);
    s.yaw = angleDelta(0, yaw);
    return nearest && confront && nearestDistance < 2.35 + nearest.scale * .45 ? nearest : undefined;
  }
  s.vx = s.vz = 0;
  s.yaw += .37;
  return undefined;
}

export function shoreWater(s: Point, scale: number = GROWTH.hatchScale, gone?: ReadonlySet<number>) {
  const under = surfaceWater(s.x, s.z);
  if (under && Math.abs(s.y - under.level) < .48 * scale + .25) return under;
  const reach = NEEDS.drinkRange * Math.min(1.45, Math.sqrt(scale / GROWTH.hatchScale));
  for (const factor of [.33, .67, 1]) for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const x = s.x + Math.sin(angle) * reach * factor;
    const z = s.z + Math.cos(angle) * reach * factor;
    const water = surfaceWater(x, z);
    if (water && Math.abs(s.y - water.level) < 1.55 + scale * .70
      && lineClear({ ...s, y: s.y + Math.max(.66, .82 * scale) }, { x, y: water.level + .16, z }, .08, false, gone)) return water;
  }
}


