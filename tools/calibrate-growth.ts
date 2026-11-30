import { Arena } from '../apps/server/src/simulation/arena.ts';
import { safeGround, shoreWater } from '../apps/server/src/simulation/ecology.ts';
import type { Actor, Food } from '../packages/shared/src/protocol.ts';
import { ACTION } from '../packages/shared/src/protocol.ts';
import { RIVERS } from '../packages/shared/src/environment.ts';
import { STEP } from '../packages/shared/src/movement.ts';
import { GROWTH, LAKES, WILDLIFE } from '../packages/shared/src/survival.ts';
import { angleDelta, clamp, lineClear, terrainHeight } from '../packages/shared/src/world.ts';

type Position = { x: number; z: number };
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
const ahead = (a: Position, b: Position) => Math.atan2(b.x - a.x, a.z - b.z);
const ground = (p: Position) => ({ ...p, y: terrainHeight(p.x, p.z) });
const sight = (from: Position, aHeight: number, to: Position, bHeight: number) => lineClear(
  { ...from, y: terrainHeight(from.x, from.z) + aHeight },
  { ...to, y: terrainHeight(to.x, to.z) + bHeight }
);
const waterBanks: Position[] = [];
for (const lake of LAKES) {
  for (const ring of [.93, 1.04, 1.15]) for (let i = 0; i < 34; i++) {
    const a = i * Math.PI * 2 / 34;
    const point = { x: lake.x + Math.cos(a) * lake.radius * ring, z: lake.z + Math.sin(a) * lake.radius * ring };
    if (safeGround(point.x, point.z, GROWTH.hatchScale) && shoreWater(ground(point))) waterBanks.push(point);
  }
}
for (const river of RIVERS) for (let i = 1; i < river.points.length; i++) {
  const [x, z] = river.points[i - 1], [nx, nz] = river.points[i];
  const length = Math.hypot(nx - x, nz - z);
  for (let step = 1; step < length; step += 8) for (const side of [-1, 1]) {
    const pad = side * (river.width + 1) / length;
    const point = { x: x + (nx - x) * step / length + (nz - z) * pad, z: z + (nz - z) * step / length - (nx - x) * pad };
    if (safeGround(point.x, point.z, GROWTH.hatchScale) && shoreWater(ground(point))) waterBanks.push(point);
  }
}

function segment(a: Position, b: Position, scale: number) {
  const n = Math.ceil(distance(a, b) / .9);
  for (let i = 1; i <= n; i++) {
    if (!safeGround(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, scale)) return false;
  }
  return true;
}

function waypoint(origin: Position, target: Position, scale: number, due: number) {
  if (segment(origin, target, scale)) return target;
  const cell = 3, spread = 28;
  const ox = Math.round(origin.x / cell), oz = Math.round(origin.z / cell);
  const grid = new Map<string, { point: Position; first: Position; weight: number }>();
  const pending: { point: Position; first: Position; weight: number }[] = [];
  let best: Position | undefined, bestDistance = distance(origin, target);
  const offsets = [-1, 0, 1].flatMap(x => [-1, 0, 1].filter(z => x || z).map(z => [x, z] as const));
  for (const [i, j] of offsets) {
    const point = { x: (ox + i) * cell, z: (oz + j) * cell };
    if (segment(origin, point, scale)) pending.push({ point, first: point, weight: 1 });
  }
  for (let iterations = 0; pending.length && iterations < 850; iterations++) {
    pending.sort((a, b) => b.weight + distance(b.point, target) / cell - a.weight - distance(a.point, target) / cell);
    const current = pending.pop()!;
    const key = current.point.x + ',' + current.point.z;
    if (grid.has(key)) continue;
    grid.set(key, current);
    const remaining = distance(current.point, target);
    if (remaining < bestDistance) { bestDistance = remaining; best = current.first; }
    if (remaining <= due || (remaining < 13 && segment(current.point, target, scale))) return current.first;
    for (const [i, j] of offsets) {
      const next = { x: current.point.x + i * cell, z: current.point.z + j * cell };
      if (distance(next, origin) <= spread + Math.min(52, distance(origin, target))
        && !grid.has(next.x + ',' + next.z) && segment(current.point, next, scale)) {
        pending.push({ point: next, first: current.first, weight: current.weight + Math.hypot(i, j) });
      }
    }
  }
  return best ?? origin;
}

const debug = process.argv.includes('--trace');
const region = process.argv[2] === 'coast' ? 'coast' : 'valley';
const arena = new Arena();
if (!arena.join('pilot', 'Calibration pilot', 'jade', region)) throw new Error('Initial admission failed');
const early = { ...arena.snapshot('pilot')!.own };
const timings: Record<string, number> = { Hatchling: 0 };
const report = { firstKillSeconds: 0, firstFoodSeconds: 0, drinks: 0, kills: 0 };
let prey: string | null = null, remains: Food | undefined, water: Position | undefined;
let yaw = early.motion.yaw, pitch = 0, buttons = 0, forward = 0;
let next: Position | undefined, routeAt = 0, routeTarget: Position | undefined;
let drinks = false, waterAt = 0;
let frame = arena.snapshot('pilot');
const avoided = new Set<Position>();
const cutoffSeconds = 35 * 60;
for (let seq = 1; seq <= cutoffSeconds / STEP; seq++) {
  if (seq % 5 === 1) frame = arena.snapshot('pilot');
  const state = frame;
  if (!state) break;
  const { own, actors, food } = state, { motion } = own;
  const time = seq * STEP;
  if (debug && seq % 400 === 1) console.error(JSON.stringify({ time, x: motion.x, z: motion.z, hp: own.health, nutrition: own.nutrition, hydration: own.hydration, prey, remains: remains?.id, water, next, yaw, forward, buttons }));
  timings[own.stage] ??= time;
  if (own.stage === 'Adult') break;
  if (own.nutrition > 0 && !report.firstFoodSeconds) report.firstFoodSeconds = time;
  const life = arena.players.get('pilot')!;
  report.kills = life.kills;
  if (life.kills && !report.firstKillSeconds) report.firstKillSeconds = time;
  if (seq % 5 === 1) {
    forward = 0;
    buttons = 0;
    pitch = 0;
    let target: Position | undefined, stop = 2.3;
    if (water && !drinks && time - waterAt > 16) {
      avoided.add(water);
      water = undefined;
    }
    if (own.hydration < 67 && !water) {
      const close = waterBanks.filter(p => !avoided.has(p) && safeGround(p.x, p.z, own.scale))
        .sort((a, b) => distance(a, motion) - distance(b, motion)).slice(0, 28);
      water = close.find(p => segment(motion, p, own.scale)) ?? close[0];
      waterAt = time;
    }
    if (water && own.hydration > 97) { water = undefined; drinks = false; avoided.clear(); }
    if (water) {
      target = water;
      stop = .42;
      if (own.interaction?.kind === 'drink') {
        buttons = ACTION.interact;
        if (!drinks) report.drinks++;
        drinks = true;
        target = undefined;
      }
    } else {
      remains = food.filter(f => f.amount > .01 && distance(f, motion) < 65).sort((a, b) =>
        distance(a, motion) / Math.sqrt(a.amount) - distance(b, motion) / Math.sqrt(b.amount))[0];
      if (remains) {
        stop = 1.8 * own.scale;
        target = remains;
        if (own.interaction?.kind === 'feed') { buttons = ACTION.interact; target = undefined; }
      } else {
        const choose = (a: Actor) => a.kind !== 'dragon' && a.kind !== 'effigy'
          && (a.kind !== 'wolf' || own.scale > 1.75 * GROWTH.hatchScale) && (a.kind !== 'cattle' || own.scale > 1.52 * GROWTH.hatchScale)
          && (a.kind !== 'sheep' || own.scale > 1.12 * GROWTH.hatchScale || distance(a, motion) < 40) && distance(a, motion) < 105;
        const score = (a: Actor) => {
          if (a.kind === 'dragon' || a.kind === 'effigy') return 0;
          const f = WILDLIFE[a.kind];
          const d = distance(a, motion);
          const reward = own.scale < 1.25 * GROWTH.hatchScale && a.kind === 'rabbit' ? f.nutrition * 2.65 : f.nutrition;
          return reward / (4 + d / 6 + f.health / (30 * own.scale));
        };
        const candidate = actors.filter(choose).sort((a, b) => score(b) - score(a))[0];
        const last = actors.find(a => a.id === prey && choose(a));
        const animal = last && candidate && score(last) > score(candidate) * .74 ? last : candidate;
        prey = animal?.id ?? null;
        if (animal) {
          const d = distance(animal, motion);
          const open = sight(motion, own.scale * 1.9, animal, animal.scale * 1.35 + .1);
          const endYaw = ahead(motion, animal);
          if (d < 6.6 * own.scale && open) buttons |= ACTION.melee;
          if (open && d >= 3 * own.scale && d < 36 * own.scale && own.breathEnergy > 4) buttons |= ACTION.breath;
          if (buttons) {
            yaw = endYaw;
            pitch = clamp(Math.atan2(animal.y + animal.scale * 1.34 - motion.y - own.scale * 2.42,
              Math.max(2, d - own.scale * 2.24)), -.32, .34);
            forward = d > 5.9 * own.scale ? 1 : 0;
          } else {
            target = animal;
            stop = 1.5 * own.scale;
          }
        } else target = region === 'valley' ? { x: 5, z: 48 } : { x: 22, z: 40 };
      }
    }
    const threat = actors.filter(a => (a.kind === 'wolf' || a.kind === 'drake' || a.kind === 'wyvern')
      && a.alive && distance(a, motion) < 24 && Math.abs(a.y - motion.y) < 6
      && sight(motion, own.scale * 1.9, a, a.scale * 1.33 + .1))
      .sort((a, b) => distance(a, motion) - distance(b, motion))[0];
    if (threat && (own.scale < 1.8 * GROWTH.hatchScale || own.health < own.healthMax * .6)) {
      target = undefined;
      const range = distance(threat, motion);
      yaw = ahead(motion, threat);
      pitch = clamp(Math.atan2(threat.y + threat.scale * 1.34 - motion.y - own.scale * 2.42,
        Math.max(2, range - own.scale * 2.24)), -.35, .34);
      forward = 0;
      buttons = (own.breathEnergy > 4 ? ACTION.breath : 0) | (range < 5 * own.scale ? ACTION.melee : 0);
    }
    if (target && distance(motion, target) > stop) {
      if (!next || !routeTarget || time >= routeAt || distance(target, routeTarget) > 4 || distance(motion, next) < 1.4) {
        next = waypoint(motion, target, own.scale, stop);
        routeTarget = { ...target };
        routeAt = time + .85;
      }
      const direction = ahead(motion, next);
      yaw = angleDelta(0, direction);
      const remaining = distance(motion, next);
      forward = remaining > .45 ? clamp(remaining * .32, .16, 1) : 0;
    }
  }
  arena.setInput('pilot', { seq, forward, side: 0, yaw, pitch, buttons });
  const defeats = arena.step();
  if (defeats.length) {
    console.log(JSON.stringify({ stageTimesSeconds: timings, elapsedSeconds: seq * STEP, recap: defeats[0].recap, ...report }));
    process.exit(0);
  }
}
const final = arena.snapshot('pilot')!.own;
console.log(JSON.stringify({ stageTimesSeconds: timings, elapsedSeconds: arena.tick * STEP, finalStage: final.stage,
  finalMassKg: final.kg, consumedNutrition: final.nutrition, ...report }));

