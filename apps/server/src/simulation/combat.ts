import { COMBAT as C } from '../../../../packages/shared/src/tuning.ts';
import { heading, lineClear, terrainHeight } from '../../../../packages/shared/src/world.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import type { Input, Motion } from '../../../../packages/shared/src/protocol.ts';

export interface Combatant {
  motion: Motion;
  scale: number;
  health: number;
}

export function attackRay(actor: Combatant, input: Input, melee = false) {
  const { motion: s, scale } = actor;
  const pitch = s.mode === 'ground'
    ? Math.max(-0.32, Math.min(0.48, input.pitch))
    : s.pitch + Math.max(-0.3, Math.min(0.3, input.pitch - s.pitch));
  const direction = heading(s.yaw, melee ? pitch * 0.65 : pitch);
  const face = heading(s.yaw, s.pitch);
  const offset = melee ? .35 : 2.24;
  const x = s.x + face.x * offset * scale, z = s.z + face.z * offset * scale;
  const origin = { x, y: s.y + ((melee ? 1.34 : 2.42) + face.y * offset) * scale, z };
  const torso = { x: s.x, y: s.y + 1.6 * scale, z: s.z };
  return { direction, origin, pitch, clear: lineClear(torso, origin) };
}

function torso(target: Combatant) {
  const { x, y, z } = target.motion;
  return { x, y: y + 1.34 * target.scale, z };
}
function visible(origin: Point, center: Point, scale: number) {
  return lineClear(origin, center) || lineClear(origin, { ...center, y: center.y + scale * 0.55 });
}

export function attackContacts<T extends Combatant>(attacker: Combatant, input: Input, targets: Iterable<T>, melee: boolean, ray = attackRay(attacker, input, melee),
  range = (melee ? C.meleeRange + 1.8 : C.breathRange) * attacker.scale) {
  const { origin, direction, clear } = ray;
  const cone = melee ? C.meleeCone : C.breathCone;
  if (!clear) return [];
  const hits: { target: T; d: number }[] = [];
  for (const target of targets) {
    if (target === attacker || target.health <= 0) continue;
    const center = torso(target);
    const x = center.x - origin.x, y = center.y - origin.y, z = center.z - origin.z;
    const along = x * direction.x + y * direction.y + z * direction.z;
    const radius = target.scale * (melee ? 1.15 : 1.01);
    const lateral = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
    if (along < -radius * 0.5 || along > range + radius
      || lateral > radius + cone * Math.max(0, along)) continue;
    if (center.y < terrainHeight(center.x, center.z) || !visible(origin, center, target.scale)) continue;
    hits.push({ target, d: Math.hypot(x, y, z) });
  }
  return hits.sort((a, b) => a.d - b.d).slice(0, melee ? 1 : 3).map(hit => hit.target);
}

