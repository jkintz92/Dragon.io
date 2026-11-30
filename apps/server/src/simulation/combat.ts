import { SPECIES } from '../../../../packages/shared/src/survival.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { COMBAT as C } from '../../../../packages/shared/src/tuning.ts';
import { blocked, heading, lineClear, terrainHeight } from '../../../../packages/shared/src/world.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import type { AttackGuide, Input, Motion, Strike } from '../../../../packages/shared/src/protocol.ts';

export interface Combatant { motion: Motion; scale: number; health: number; kind?: string }
export type HitZone = 'body' | 'left' | 'right';
type AttackKind = 'breath' | Strike;

export function strikeTuning(kind: Strike) {
  return kind === 'bite' ? { range: C.meleeRange, cone: C.meleeCone, windup: C.meleeWindup,
    cooldown: C.meleeCooldown, damage: C.meleeDamage, cost: C.meleeCost } : C[kind];
}

export const breathRange = (scale: number, palette: Palette) => C.breathRange * C.breathSizeFactor * scale * SPECIES[palette].range;

export function diveReady(s: Motion) {
  return (s.mode === 'flight' || s.mode === 'glide') && s.vy < -C.diveFallSpeed
    && Math.hypot(s.vx, s.vz) >= C.diveSpeed && s.pitch < -.20;
}

export function attackRay(actor: Combatant, input: Input, melee = false, gone?: ReadonlySet<number>, kind: AttackKind = melee ? 'bite' : 'breath') {
  const { motion: s, scale } = actor;
  const pitch = s.mode === 'ground' ? Math.max(-.35, Math.min(.48, input.pitch))
    : s.pitch + Math.max(-.3, Math.min(.3, input.pitch - s.pitch));
  const tail = kind === 'tail', buffet = kind === 'buffet';
  const direction = heading(s.yaw + (tail ? Math.PI : 0), tail || buffet ? -.1 : melee && kind !== 'dive' ? pitch * .65 : pitch);
  const face = heading(s.yaw, s.pitch);
  const offset = tail ? -1.15 : buffet ? .15 : melee ? .35 : 2.24;
  const height = tail || buffet ? 1.44 : melee ? 1.34 : 2.42;
  const origin = { x: s.x + face.x * offset * scale, y: s.y + (height + face.y * offset) * scale, z: s.z + face.z * offset * scale };
  const torso = { x: s.x, y: s.y + 1.60 * scale, z: s.z };
  return { direction, origin, pitch, clear: lineClear(torso, origin, .08, false, gone) };
}

type Ray = ReturnType<typeof attackRay>;
export function clearReach(ray: Ray, range: number, gone?: ReadonlySet<number>) {
  if (!ray.clear || range <= 0) return 0;
  let reach = 0;
  for (let d = Math.min(.47, range); ; d = Math.min(range, d + .47)) {
    const end = endpoint(ray, d);
    if (end.y < Math.max(terrainHeight(end.x, end.z), 0) + .08 || blocked(end.x, end.y - .08, end.z, .08, .16, false, gone)) return reach;
    reach = d;
    if (d === range) return d;
  }
}

export const endpoint = (ray: Ray, d: number): Point => ({
  x: ray.origin.x + ray.direction.x * d, y: ray.origin.y + ray.direction.y * d, z: ray.origin.z + ray.direction.z * d
});

function zones(target: Combatant): [Point, HitZone, number][] {
  const { x, y, z, yaw, mode, crouched } = target.motion, s = target.scale;
  const isDragon = !target.kind || target.kind === 'dragon' || target.kind === 'effigy';
  const body = { x, y: y + s * (isDragon ? crouched ? .94 : mode === 'swim' ? .73 : 1.34 : 1.1), z };
  const result: [Point, HitZone, number][] = [[body, 'body', s * (isDragon ? 1.04 : .93)]];
  if (target.kind === 'dragon' && mode !== 'ground' && mode !== 'swim') {
    const rightX = Math.cos(yaw), rightZ = Math.sin(yaw);
    for (const side of [-1, 1]) result.push([{ x: x + side * rightX * s * 2.65, y: y + s * 1.72,
      z: z + side * rightZ * s * 2.65 }, side < 0 ? 'left' : 'right', s * .72]);
  }
  return result;
}

export function contacts<T extends Combatant>(attacker: Combatant, targets: Iterable<T>, kind: AttackKind, ray: Ray, range: number, gone?: ReadonlySet<number>) {
  if (!ray.clear || range <= 0) return [];
  const cone = kind === 'breath' ? C.breathCone : strikeTuning(kind).cone;
  const { origin, direction } = ray;
  const hits: { target: T; point: Point; zone: HitZone; distance: number }[] = [];
  for (const target of targets) {
    if (target === attacker || target.health <= 0 || Math.hypot(target.motion.x - origin.x, target.motion.z - origin.z) > range + 4 * target.scale) continue;
    for (const [center, zone, radius] of zones(target)) {
      const dx = center.x - origin.x, dy = center.y - origin.y, dz = center.z - origin.z;
      const along = dx * direction.x + dy * direction.y + dz * direction.z;
      const lateral = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
      if (along < -.48 * radius || along > range + radius || lateral > radius + cone * Math.max(0, along)) continue;
      const distance = Math.hypot(dx, dy, dz);
      const surface = Math.max(.06, (distance - radius * .54) / Math.max(distance, .01));
      const point = { x: origin.x + dx * surface, y: origin.y + dy * surface, z: origin.z + dz * surface };
      if (!lineClear(origin, point, .09, false, gone)) continue;
      hits.push({ target, point, zone, distance });
      break;
    }
  }
  return hits.sort((a, b) => a.distance - b.distance).slice(0, kind === 'breath' || kind === 'buffet' ? 3 : kind === 'tail' ? 2 : 1);
}

export function attackContacts<T extends Combatant>(attacker: Combatant, input: Input, targets: Iterable<T>, melee: boolean,
  ray = attackRay(attacker, input, melee), range = (melee ? C.meleeRange : C.breathRange) * attacker.scale, gone?: ReadonlySet<number>) {
  return contacts(attacker, targets, melee ? 'bite' : 'breath', ray, range, gone).map(hit => hit.target);
}

export function aimGuide<T extends Combatant & { id: string }>(actor: T, targets: Iterable<T>, ray: Ray, kind: AttackKind, range: number,
  gone?: ReadonlySet<number>): AttackGuide {
  const reach = clearReach(ray, range, gone);
  const nearest = contacts(actor, targets, kind, ray, range, gone)[0];
  const rim: Point[] = [];
  if (range > 0 && ray.clear) {
    const cone = kind === 'breath' ? C.breathCone : strikeTuning(kind).cone;
    const f = ray.direction, lateral = Math.hypot(f.x, f.z) || 1;
    const right = { x: -f.z / lateral, z: f.x / lateral };
    const up = { x: -f.y * f.x / lateral, y: lateral, z: -f.y * f.z / lateral };
    const n = Math.hypot(1, cone);
    for (let i = 0; i < 12; i++) {
      const a = Math.PI * 2 * i / 12;
      const r = Math.cos(a) * cone, u = Math.sin(a) * cone;
      const direction = { x: (f.x + r * right.x + u * up.x) / n, y: (f.y + u * up.y) / n,
        z: (f.z + r * right.z + u * up.z) / n };
      const edge = { ...ray, direction };
      rim.push(endpoint(edge, clearReach(edge, range * n, gone)));
    }
  }
  return { origin: ray.origin, direction: ray.direction, end: endpoint(ray, reach), edge: rim,
    range, reach, target: nearest?.point ?? null, targetId: nearest?.target.id };
}

