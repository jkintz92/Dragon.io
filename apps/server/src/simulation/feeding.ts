import type { Food } from '../../../../packages/shared/src/protocol.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { clamp } from '../../../../packages/shared/src/world.ts';

// Approximate the reachable surface of the remains, including large carcasses.
export function foodContact(position: Point, scale: number, food: Food) {
  if (food.amount <= 0 || food.carrier) return null;
  const origin = { ...position, y: position.y + 1.35 * scale };
  const dx = food.x - origin.x, dz = food.z - origin.z;
  const horizontal = Math.hypot(dx, dz);
  const radius = food.scale * (food.kind === 'dragon' ? 1.55 : food.kind === 'forage' ? .6 : 1.08);
  const t = horizontal > radius ? 1 - radius / horizontal : 0;
  const at = { x: origin.x + dx * t,
    y: clamp(origin.y, food.y + .13, food.y + .13 + food.scale * .61),
    z: origin.z + dz * t };
  return { origin, at, distance: Math.hypot(at.x - origin.x, at.y - origin.y, at.z - origin.z) };
}
