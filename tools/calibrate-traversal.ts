import { Arena } from '../apps/server/src/simulation/arena.ts';
import { safeGround } from '../apps/server/src/simulation/ecology.ts';
import { onGround, STEP } from '../packages/shared/src/movement.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { growth, GROWTH, SPECIES } from '../packages/shared/src/survival.ts';
import { COMBAT, ISLAND } from '../packages/shared/src/tuning.ts';
import { clamp, dryLand, terrainHeight } from '../packages/shared/src/world.ts';

const arena = new Arena();
const id = 'traveler';
if (!arena.join(id, 'Adult traveler', 'jade')) throw new Error('Could not admit test dragon');
const player = arena.players.get(id)!;
player.nutrition = GROWTH.nutritionK * (41 ** (1 / GROWTH.exponent) - 1);
const body = growth(player.nutrition);
player.scale = body.scale;
player.health = player.healthMax = COMBAT.healthMax * SPECIES.jade.health * body.ratio ** .55;
const z = 15, yawEast = Math.PI / 2;
const coast = (direction: number) => {
  for (let d = ISLAND.oceanLimit - 3; d > 1000; d--) if (safeGround(d * direction, z, player.scale)) return d * direction;
  throw new Error('Could not find a clear coastal position');
};
const start = coast(-1), goal = coast(1) - 40;
player.motion = onGround(start, z, yawEast);
let glide = false, air = 0, gliding = 0, high = player.motion.y, landed = false, banked = false;
for (let tick = 1; tick < 250 / STEP && arena.players.has(id); tick++) {
  const s = player.motion;
  if (s.stamina < 17) glide = true;
  if (s.stamina > 57 || s.y < 56 && s.stamina > 14) glide = false;
  if (s.x > goal - 315 && !banked) banked = true;
  const yaw = banked ? Math.atan2(goal - s.x, s.z - z) : yawEast - clamp((s.z - z) / 120, -.35, .35);
  const floorAhead = terrainHeight(s.x + 80, z);
  const pitch = clamp((Math.max(142, 64 + floorAhead) - s.y) / 55, -.46, .63);
  const near = Math.hypot(s.x - goal, s.z - z) < 54;
  const shouldLand = near && s.y < 100 && !landed;
  if (shouldLand) landed = true;
  arena.setInput(id, { ...neutral(yaw, banked ? -.20 : pitch, tick), buttons: tick === 1 || shouldLand
    ? ACTION.flight : glide && !landed ? ACTION.glide : 0, forward: banked ? -.84 : .18 });
  arena.step();
  if (s.mode !== 'ground') air++;
  if (s.mode === 'glide') gliding++;
  high = Math.max(high, s.y);
  if (s.mode === 'ground' && tick > 1 && Math.abs(s.x - goal) < 125 && dryLand(s.x, s.z)) break;
}
const { x, y, z: finalZ, mode, stamina } = player.motion;
const completed = arena.players.has(id) && mode === 'ground' && Math.hypot(x - goal, finalZ - z) < 55 && player.hydration > 0;
console.log(JSON.stringify({ completed, stage: body.stage, startX: start, targetX: goal, coordinateZ: z, finalX: x,
  finalZ, finalY: y, mode, seconds: arena.time, distance: x - start, airborneSeconds: air * STEP,
  glideSeconds: gliding * STEP, peakHeight: high, stamina, hunger: player.hunger, hydration: player.hydration }));
if (!completed) process.exitCode = 1;
