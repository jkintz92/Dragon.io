import { STEP } from '../../../../packages/shared/src/movement.ts';
import type { Actor, Motion } from '../../../../packages/shared/src/protocol.ts';
import { NEEDS, REGIONS, WILDLIFE } from '../../../../packages/shared/src/survival.ts';
import type { Wildlife } from '../../../../packages/shared/src/survival.ts';
import { WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { angleDelta, blocked, dryLand, freshwater, heading, lineClear, randomFrom, terrainHeight, terrainSlope } from '../../../../packages/shared/src/world.ts';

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

export function habitats() {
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
  // The first coast hunting route passes an open meadow at the tree line.
  list.unshift({ id: -1, kind: 'rabbit', x: 4, z: 69, generation: 0, nextAt: 0 });
  return list;
}

interface Threat {
  id: string; motion: Motion; scale: number; health: number; kind: Actor['kind'];
}

export function wildlifeMotion<T extends Threat>(animal: Threat, home: Habitat, time: number, players: Iterable<T>) {
  const { motion: s } = animal;
  const species = WILDLIFE[home.kind];
  let nearest: T | undefined, nearestDistance = species.notice as number;
  for (const candidate of players) {
    if (candidate.health <= 0 || candidate.motion.mode !== 'ground') continue;
    const distance = Math.hypot(s.x - candidate.motion.x, s.z - candidate.motion.z);
    if (distance < nearestDistance && distance > .05 && lineClear(
      { x: s.x, y: s.y + animal.scale, z: s.z },
      { x: candidate.motion.x, y: candidate.motion.y + candidate.scale, z: candidate.motion.z }
    )) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  const predator = home.kind === 'wolf';
  const defensive = home.kind === 'cattle' && animal.health < species.health * .85;
  const confront = nearest && (predator && nearest.scale < 1.66 || defensive && nearest.scale < 1.42);
  const phase = home.id * 2.619 + Math.floor(time / 9 + home.id * .111) * 1.47;
  const exit = Math.hypot(s.x - home.x, s.z - home.z);
  const dx = home.x - s.x, dz = home.z - s.z;
  let aim = exit > 21 ? Math.atan2(dx, -dz) : phase;
  let speed = species.pace * (Math.sin(time * .48 + home.id) < -.13 ? .16 : .65);
  if (nearest) {
    const target = nearest.motion;
    aim = Math.atan2((target.x - s.x) * (confront ? 1 : -1), (s.z - target.z) * (confront ? 1 : -1));
    speed = confront && nearestDistance < 2.15 ? .5 : species.sprint;
    if (!confront && exit > 42) aim = Math.atan2(dx - (target.x - s.x) * .8, -dz + (target.z - s.z) * .8);
  }
  const nextYaw = s.yaw + Math.max(-.31, Math.min(.31, angleDelta(s.yaw, aim)));
  for (const offset of [0, .65, -.65, 1.35, -1.35, 2.3]) {
    const yaw = nextYaw + offset;
    const dir = heading(yaw);
    const x = s.x + dir.x * speed * STEP, z = s.z + dir.z * speed * STEP;
    if (!safeGround(x, z, animal.scale)) continue;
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

export function shoreWater(s: Point) {
  for (let i = 0; i < 12; i++) {
    const direction = i * Math.PI / 6;
    const x = s.x + Math.sin(direction) * NEEDS.drinkRange;
    const z = s.z + Math.cos(direction) * NEEDS.drinkRange;
    const lake = freshwater(x, z);
    if (lake && terrainHeight(x, z) < lake.level && Math.abs(s.y - lake.level) < 2.2
      && lineClear({ ...s, y: s.y + .7 }, { x, y: lake.level + .12, z })) return lake;
  }
}


