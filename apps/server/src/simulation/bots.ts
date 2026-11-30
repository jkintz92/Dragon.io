import type { Food, Input, Motion } from '../../../../packages/shared/src/protocol.ts';
import { ACTION, neutral } from '../../../../packages/shared/src/protocol.ts';
import { COMBAT, MOTION } from '../../../../packages/shared/src/tuning.ts';
import { LAVA, THERMALS } from '../../../../packages/shared/src/environment.ts';
import { GROWTH, LAKES, SPECIES, WILDLIFE } from '../../../../packages/shared/src/survival.ts';
import type { Wildlife } from '../../../../packages/shared/src/survival.ts';
import { angleDelta, blocked, clamp, dryLand, heading, hiddenAt, lineClear, terrainHeight } from '../../../../packages/shared/src/world.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { safeGround, shoreWater } from './ecology.ts';
import { foodContact } from './feeding.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';

export const AI = { decisionTicks: 5, sight: 69, memorySeconds: 8, spawnIntervalTicks: 20,
  wildlifeRespawnFactor: .70, protectionRadius: 112, minHiddenDistance: 46, combatGrace: 8, airDistance: 48 } as const;
export type Goal = 'patrol' | 'hunt' | 'fight' | 'flee' | 'feed' | 'drink' | 'recover';
export interface Mind {
  risk: number;
  curiosity: number;
  goal: Goal;
  until: number;
  target: string;
  point?: Point;
  home: Point;
  blockedTurns: number;
  phase: number;
  lastAttack: number;
  lastFlight: number;
  lastWater?: Point;
  lastMeal?: Point;
  lastMealAt?: number;
  previous?: Point;
  evade?: Point;
  evadeUntil?: number;
}
export interface Creature {
  id: string; kind: 'dragon' | 'effigy' | Wildlife; motion: Motion;
  scale: number; health: number; healthMax: number; palette: Palette;
}
export interface Bot extends Creature {
  hunger: number; hydration: number; breathEnergy: number; combatAt: number;
  input: Input; brain: Mind; rest?: boolean;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const azimuth = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z);
const at = (x: number, z: number): Point => ({ x, z, y: terrainHeight(x, z) });
const elevated = (p: Point, h: number): Point => ({ x: p.x, z: p.z, y: p.y + h });
const cell = 24;
export class LocalIndex<T> {
  private readonly buckets = new Map<string, T[]>();
  private readonly position: (item: T) => Point;
  constructor(items: Iterable<T>, position: (item: T) => Point) {
    this.position = position;
    for (const item of items) {
      const p = position(item), key = Math.floor(p.x / cell) + ':' + Math.floor(p.z / cell);
      const bucket = this.buckets.get(key);
      if (bucket) bucket.push(item);
      else this.buckets.set(key, [item]);
    }
  }
  nearby(p: Point, radius: number) {
    const result: T[] = [];
    for (let z = Math.floor((p.z - radius) / cell); z <= Math.floor((p.z + radius) / cell); z++) {
      for (let x = Math.floor((p.x - radius) / cell); x <= Math.floor((p.x + radius) / cell); x++) {
        for (const entity of this.buckets.get(x + ':' + z) ?? []) {
          if (dist(p, this.position(entity)) <= radius) result.push(entity);
        }
      }
    }
    return result;
  }
}

const banks: Point[] = [];
for (const lake of LAKES) for (let i = 0; i < 32; i++) {
  const angle = i * Math.PI / 16;
  for (const factor of [.88, .98, 1.08]) {
    const point = at(lake.x + Math.sin(angle) * lake.radius * factor, lake.z + Math.cos(angle) * lake.radius * factor);
    if (safeGround(point.x, point.z, 1) && shoreWater(point)) banks.push(point);
  }
}

function groundRoute(s: Motion, point: Point, scale: number, bias: number, gone?: ReadonlySet<number>) {
  const yaw = azimuth(s, point);
  let best = -Infinity, result: { yaw: number; quality: number } | undefined;
  for (const offset of [0, .42 * bias, -.42 * bias, .92 * bias, -.92 * bias, 1.47 * bias, -1.47 * bias, 2.15 * bias, -2.15 * bias]) {
    const dir = heading(yaw + offset);
    let clear = 0;
    const limit = clamp(dist(s, point), 1.5, 6);
    for (let step = .75; step <= limit; step += .75) {
      const ahead = at(s.x + dir.x * step, s.z + dir.z * step);
      if (!dryLand(ahead.x, ahead.z, ahead.y) || blocked(ahead.x, ahead.y + .08, ahead.z, MOTION.bodyRadius * scale, scale * 1.35, false, gone)
        || ahead.y > s.y + step * .67 + .25 || Math.hypot(ahead.x - LAVA.x, ahead.z - LAVA.z) < LAVA.radius + 3) break;
      clear = step;
    }
    if (clear < .7) continue;
    const score = clear * (1 + Math.cos(offset) * .64) - Math.abs(angleDelta(s.yaw, yaw + offset)) * .22;
    if (score <= best) continue;
    best = score;
    result = { yaw: angleDelta(0, yaw + offset), quality: clear };
  }
  return result;
}

interface Candidate { goal: Goal; score: number; point: Point; id?: string; creature?: Creature }

export function decide(bot: Bot, creatures: LocalIndex<Creature>, food: LocalIndex<Food>, time: number, gone?: ReadonlySet<number>, heard?: Point): Input {
  const s = bot.motion, brain = bot.brain;
  const input = neutral(s.yaw, 0, bot.input.seq + 1);
  const options: Candidate[] = [];
  const local = creatures.nearby(s, AI.sight * (.87 + brain.curiosity * .25));
  const eye = elevated(s, 1.55 * bot.scale);
  const sees = (target: Creature) => !(target.motion.crouched && dist(s, target.motion) > 8
    && hiddenAt(target.motion.x, target.motion.y, target.motion.z, target.scale, gone)) && Math.abs(target.motion.y - s.y) < 25
    && (dist(s, target.motion) < 13 || Math.abs(angleDelta(s.yaw, azimuth(s, target.motion))) < 2.12)
    && lineClear(eye, elevated(target.motion, target.scale * 1.16 + .05), .08, false, gone);
  for (const other of local) {
    if (other.id === bot.id || other.kind === 'effigy' || other.health <= 0 || !sees(other)) continue;
    const d = dist(s, other.motion), odds = bot.scale / other.scale;
    const vulnerable = other.health / other.healthMax < .45;
    const danger = ['wolf', 'drake', 'wyvern'].includes(other.kind) && bot.scale < 1.5 * GROWTH.hatchScale
      || other.kind === 'dragon' && (odds < .68 + (.5 - brain.risk) * .23 || (bot.health < bot.healthMax * .43 && odds < 1.35));
    if (danger && d < (other.kind === 'wolf' ? 21 : 30)) {
      const away = heading(azimuth(other.motion, s) + (brain.phase > 0 ? .32 : -.32));
      options.push({ goal: 'flee', score: 125 - d * 1.7, point: at(s.x + away.x * 35, s.z + away.z * 35) });
    } else if (other.kind === 'dragon') {
      if (d < 28 && (vulnerable && odds > .82 || brain.risk > .7 && odds > 1.13)) {
        options.push({ goal: 'fight', score: 27 + brain.risk * 30 - d * .67 + (vulnerable ? 13 : 0),
          point: other.motion, id: other.id, creature: other });
      }
    } else if ((other.kind !== 'cattle' || odds > 1.52 * GROWTH.hatchScale || vulnerable) && (other.kind !== 'wolf' || bot.scale >= 1.5 * GROWTH.hatchScale)) {
      const reward = WILDLIFE[other.kind].nutrition / (2 + other.health / (23 * bot.scale));
      options.push({ goal: 'hunt', score: 20 + reward * 2.5 + (100 - bot.hunger) * .25 - d * .62,
        point: other.motion, id: other.id, creature: other });
    }
  }
  for (const remains of food.nearby(s, 43)) {
    if (remains.amount <= 0 || remains.carrier || !lineClear(eye, elevated(remains, remains.scale * .43 + .13), .08, false, gone)) continue;
    const d = dist(s, remains);
    options.push({ goal: 'feed', score: 45 + (100 - bot.hunger) * .31 + Math.min(15, remains.amount * .35) - d * 1.15,
      point: remains, id: remains.id });
  }
  if (bot.hydration < (brain.goal === 'drink' ? 96 : 69)) {
    let bank: Point | undefined, distance = Infinity;
    for (const p of banks) {
      if (dist(s, p) >= distance || !safeGround(p.x, p.z, bot.scale)) continue;
      bank = p;
      distance = dist(s, p);
    }
    if (brain.lastWater && dist(s, brain.lastWater) < distance * 1.15) bank = brain.lastWater;
    if (bank) options.push({ goal: 'drink', point: bank, score: (100 - bot.hydration) * 1.4 + 12 - distance * .17 });
  }
  if (bot.health < bot.healthMax * (brain.goal === 'recover' ? .72 : .54)
    && Math.min(bot.hunger, bot.hydration) > 45) {
    options.push({ goal: 'recover', point: s, score: 48 + (1 - bot.health / bot.healthMax) * 27 });
  }

  const memory = brain.point;
  if (time < brain.until && memory && brain.goal === 'flee' && dist(s, memory) > 7) {
    options.push({ goal: 'flee', point: memory, score: 74 });
  }
  if (time < brain.until && memory && dist(s, memory) > 3
    && (brain.goal === 'hunt' || brain.goal === 'fight') && !options.some(choice => choice.id === brain.target)) {
    options.push({ goal: brain.goal, point: memory, id: brain.target, score: 23 });
  }
  if (heard) {
    const approximate = at(Math.round(heard.x / 14) * 14, Math.round(heard.z / 14) * 14);
    const away = heading(azimuth(approximate, s));
    if (brain.risk < .56 && dist(s, approximate) < 52) {
      options.push({ goal: 'flee', point: at(s.x + away.x * 40, s.z + away.z * 40), score: 84 });
    } else if (brain.risk >= .56) options.push({ goal: 'patrol', point: approximate, score: 28 });
  }
  if (!options.some(option => option.goal === 'hunt' || option.goal === 'feed') && brain.lastMeal
    && time - (brain.lastMealAt ?? 0) < 150 && dist(s, brain.lastMeal) > 16) {
    options.push({ goal: 'patrol', point: brain.lastMeal, score: 15 + (100 - bot.hunger) * .12 });
  }
  const patrolAngle = brain.phase * 6.28 + Math.floor(time / 16 + brain.phase * 8) * 1.87;
  const radius = 22 + brain.curiosity * 42;
  options.push({ goal: 'patrol', score: 12, point: at(brain.home.x + Math.sin(patrolAngle) * radius, brain.home.z + Math.cos(patrolAngle) * radius) });
  const weight = (option: Candidate) => option.score + (brain.goal === option.goal && brain.target === (option.id ?? '') ? 7 : 0);
  const choice = options.reduce((a, b) => weight(a) >= weight(b) ? a : b);
  if (choice.creature && choice.id !== brain.target) brain.lastAttack = time + .22 + (1 - brain.risk) * .18;
  if (choice.goal === 'flee' && (choice.score > 75 || brain.goal !== 'flee')) brain.until = time + 2.8;
  brain.goal = choice.goal;
  brain.target = choice.id ?? '';
  if (choice.creature) brain.until = time + AI.memorySeconds;
  brain.point = { x: choice.point.x, y: choice.point.y, z: choice.point.z };
  const range = dist(s, choice.point);
  const turn = range > .2 ? azimuth(s, choice.point) : s.yaw;

  if (s.mode === 'swim') {
    input.yaw = turn;
    input.forward = 1;
    if (s.stamina > 35 && !(bot.input.buttons & ACTION.flight)) input.buttons |= ACTION.flight;
    return input;
  }
  if (s.mode !== 'ground') {
    const lift = THERMALS.find(t => Math.hypot(t.x - s.x, t.z - s.z) < t.radius * 1.6);
    input.yaw = lift && s.stamina < 44 && range > 25 ? azimuth(s, at(lift.x, lift.z)) : turn;
    if (lift && s.stamina < 44 && range > 25) input.buttons |= ACTION.glide;
    input.pitch = range > 16 && !blocked(s.x, s.y + .5, s.z, 1.5, 4) ? .26 : -.22;
    input.forward = range > 18 ? 1 : -1;
    if ((range < 17 || s.stamina < 19 || time - brain.lastFlight > 8) && s.mode !== 'landing'
      && !(bot.input.buttons & ACTION.flight)) input.buttons |= ACTION.flight;
    return input;
  }
  if (choice.goal === 'recover') {
    if (!bot.rest && !(bot.input.buttons & ACTION.rest)) input.buttons |= ACTION.rest;
    return input;
  }
  const meal = choice.goal === 'feed' ? food.nearby(s, 43).find(item => item.id === choice.id) : undefined;
  const contact = meal && foodContact(s, bot.scale, meal);
  if (choice.goal === 'drink' && shoreWater(s, bot.scale, gone)
    || contact && contact.distance <= COMBAT.meleeRange * bot.scale && lineClear(contact.origin, contact.at, .045, false, gone)) {
    if (choice.goal === 'drink') brain.lastWater = at(s.x, s.z);
    else { brain.lastMeal = at(s.x, s.z); brain.lastMealAt = time; }
    input.yaw = turn;
    input.buttons |= ACTION.interact;
    return input;
  }

  const stalled = range > 7 && brain.previous && dist(s, brain.previous) < .42;
  brain.previous = { ...s };
  if (stalled) brain.blockedTurns++;
  if (brain.blockedTurns === 8 && range > 12) {
    const dir = heading(turn + (brain.phase > .5 ? 1 : -1) * 1.34);
    brain.evade = at(s.x + dir.x * 18, s.z + dir.z * 18);
    brain.evadeUntil = time + 3;
  }
  const destination = brain.evade && (brain.evadeUntil ?? 0) > time && dist(s, brain.evade) > 2
    ? brain.evade : choice.point;
  const route = groundRoute(s, destination, bot.scale, brain.phase > .5 ? 1 : -1, gone);
  if (!stalled) brain.blockedTurns = route && route.quality > 2 ? 0 : brain.blockedTurns + 1;
  const needsFastRoute = choice.goal === 'flee' || range > AI.airDistance
    && (choice.goal === 'drink' || choice.goal === 'patrol');
  if (s.stamina > 67 && time - brain.lastFlight > 13 && !(bot.input.buttons & ACTION.flight)
    && (needsFastRoute && (choice.goal === 'flee' || brain.curiosity > .42) || brain.blockedTurns > 12)
    && !blocked(s.x, s.y + .3, s.z, bot.scale * 1.4, bot.scale * 3.2, false, gone)) {
    brain.lastFlight = time;
    return { ...input, yaw: turn, pitch: .39, forward: 1, buttons: ACTION.flight };
  }

  const target = choice.creature;
  if (target) {
    const position = target.motion, scale = bot.scale;
    const aligned = time >= brain.lastAttack && Math.abs(angleDelta(s.yaw, turn)) < .72;
    const reach = COMBAT.breathRange * COMBAT.breathSizeFactor * scale * SPECIES[bot.palette].range;
    input.pitch = clamp(Math.atan2(position.y + target.scale * 1.34 - s.y - scale * 2.42,
      Math.max(2, range - scale * 2.24)), -.32, .48);
    if (aligned && range < scale * COMBAT.meleeRange + target.scale * .4 && s.stamina > 11) input.buttons |= ACTION.melee;
    if (aligned && range > scale * 4.5 && range < reach * .92 && bot.breathEnergy > 13) input.buttons |= ACTION.breath;
  }
  const stop = target ? bot.scale * 4.3 : choice.goal === 'drink' ? .25 : 1.3;
  input.yaw = input.buttons || target && range < stop + 1 ? turn : route?.yaw ?? turn;
  input.forward = range > stop && route ? clamp((range - stop) * .40, .20, 1) : 0;
  if (input.forward && choice.goal === 'flee') input.buttons |= ACTION.sprint;
  if (choice.goal === 'hunt' && choice.creature && range > 17 && range < 24 && bot.scale < 1.65
    && hiddenAt(s.x, s.y, s.z, bot.scale, gone)) input.buttons |= ACTION.glide;
  return input;
}
