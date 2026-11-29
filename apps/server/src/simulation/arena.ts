import { ACTION, neutral } from '../../../../packages/shared/src/protocol.ts';
import type { Actor, Food, Input, Motion, Own, Rank, Recap } from '../../../../packages/shared/src/protocol.ts';
import { COMBAT as C, MOTION, NETWORK } from '../../../../packages/shared/src/tuning.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { growth, NEEDS, REGION_IDS, REGIONS, SPECIES, WILDLIFE } from '../../../../packages/shared/src/survival.ts';
import type { Region, Wildlife } from '../../../../packages/shared/src/survival.ts';
import { move, onGround, STEP } from '../../../../packages/shared/src/movement.ts';
import { blocked, clamp, heading, lineClear, terrainHeight } from '../../../../packages/shared/src/world.ts';
import { attackContacts, attackRay } from './combat.ts';
import { habitats, nearbyGround, safeGround, shoreWater, wildlifeMotion } from './ecology.ts';

interface Entity {
  id: string;
  name: string;
  kind: Actor['kind'];
  palette: Palette;
  motion: Motion;
  scale: number;
  health: number;
  healthMax: number;
  breathEnergy: number;
  breath: boolean;
  breathLength: number;
  breathPitch: number;
  overheated: boolean;
  biteAt: number;
  strikeAt: number;
  hit: number;
  lastHitBy: string;
  resetsAt: number;
}

interface Life extends Entity {
  kind: 'dragon';
  nutrition: number;
  hunger: number;
  hydration: number;
  bornAt: number;
  combatAt: number;
  kills: number;
  peakRank: number;
  cause: Recap['cause'];
  feeding: boolean;
  input: Input;
  seenAt: number;
  flightQueued: boolean;
  ack: number;
}

function entity(id: string, name: string, palette: Palette, motion: Motion, scale: number, kind: Actor['kind']): Entity {
  const health = kind === 'dragon' ? C.healthMax * SPECIES[palette].health
    : kind === 'effigy' ? C.dummyHealth : WILDLIFE[kind].health;
  return { id, name, palette, motion, scale, kind, health, healthMax: health,
    breathEnergy: C.breathMax, breath: false, breathLength: 0, breathPitch: 0, overheated: false,
    biteAt: -C.meleeCooldown, strikeAt: -1, hit: 0, lastHitBy: '', resetsAt: 0 };
}

function serialize(e: Entity, time: number, feeding: boolean): Actor {
  const { stamina: _stamina, flightHeld: _held, ...motion } = e.motion;
  return { ...motion, id: e.id, name: e.name, palette: e.palette, kind: e.kind, scale: e.scale,
    breath: e.breath, breathLength: e.breathLength, breathPitch: e.breathPitch, feeding,
    bite: clamp(1 - (time - e.biteAt) / .55, 0, 1), hit: e.hit, alive: e.health > 0 };
}

export class Arena {
  tick = 0;
  readonly players = new Map<string, Life>();
  readonly food = new Map<string, Food & { expires: number }>();
  readonly animals = new Map<number, Entity>();
  readonly effigies = [
    entity('effigy-a', 'Basalt effigy', 'ash', onGround(0, 75, Math.PI), 1.02, 'effigy'),
    entity('effigy-b', 'Basalt effigy', 'ash', onGround(13, 77, -2.7), 1.66, 'effigy'),
    entity('effigy-c', 'Basalt effigy', 'ash', onGround(-13, 76, 2.7), .82, 'effigy')
  ];

  private readonly ranges = habitats();
  readonly capacity: number;

  constructor(capacity: number = NETWORK.maxPlayers) {
    this.capacity = capacity;
    this.replenish(true);
  }

  private get time() { return this.tick * STEP; }

  private replenish(initial = false) {
    for (const slot of this.ranges) {
      if (slot.nextAt > this.time || this.animals.has(slot.id)) continue;
      const data = WILDLIFE[slot.kind];
      const point = nearbyGround(slot.x, slot.z, data.scale, 12, (x, z) => initial ||
        [...this.players.values()].every(p => Math.hypot(x - p.motion.x, z - p.motion.z) > 30) &&
        [...this.food.values()].every(food => Math.hypot(x - food.x, z - food.z) > 4));
      if (point) this.animals.set(slot.id, entity('wild-' + slot.id + '-' + ++slot.generation, data.name, 'ash',
        onGround(point.x, point.z, slot.id * .42), data.scale, slot.kind));
      else slot.nextAt = this.time + 4;
    }
  }

  join(id: string, name: string, palette: Palette, requested: Region = 'coast') {
    if (this.players.size >= this.capacity || this.players.has(id)) return false;
    for (const region of [requested, ...REGION_IDS.filter(r => r !== requested)]) {
      const site = REGIONS[region];
      const safe = (x: number, z: number) => {
        const y = terrainHeight(x, z);
        const d = (actor: Entity) => Math.hypot(x - actor.motion.x, z - actor.motion.z);
        return safeGround(x, z, 1)
          && [...this.players.values()].every(player => {
            const hostile = this.time - player.combatAt < NEEDS.spawnCombatSeconds || player.breath
              || Boolean(player.input.buttons & (ACTION.breath | ACTION.melee));
            const closest = hostile ? NEEDS.spawnCombatClearance * Math.max(1, player.scale * .65)
              : Math.max(5.1, player.scale * 4);
            return d(player) >= closest || (!hostile && player.motion.y - y > 19 && d(player) > 4);
          })
          && [...this.animals.values()].every(animal => d(animal) > (animal.kind === 'wolf' ? NEEDS.spawnClearance : 3))
          && this.effigies.every(effigy => d(effigy) > 4);
      };
      const spawn = nearbyGround(site.x, site.z, 1, site.radius, safe);
      if (!spawn) continue;
      const motion = onGround(spawn.x, spawn.z);
      this.players.set(id, { ...entity(id, name, palette, motion, 1, 'dragon'), kind: 'dragon',
        nutrition: 0, hunger: NEEDS.initialHunger, hydration: NEEDS.initialHydration, bornAt: this.time,
        combatAt: -Infinity, kills: 0, peakRank: this.players.size + 1, cause: 'combat', feeding: false,
        input: neutral(motion.yaw), seenAt: this.tick, flightQueued: false, ack: 0 });
      return region;
    }
    return false;
  }

  setInput(id: string, input: Input) {
    const player = this.players.get(id);
    if (!player || input.seq <= player.input.seq) return false;
    if ((input.buttons & ACTION.flight) && !(player.input.buttons & ACTION.flight)) player.flightQueued = true;
    player.input = input;
    player.seenAt = this.tick;
    return true;
  }

  private damage(target: Entity, amount: number, source: Entity) {
    if (target.health <= 0) return;
    target.health = Math.max(0, target.health - amount);
    target.lastHitBy = source.name;
    target.hit = 1;
    const victim = this.players.get(target.id);
    if (victim) { victim.combatAt = this.time; victim.cause = 'combat'; }
    const attacker = this.players.get(source.id);
    if (attacker) {
      attacker.combatAt = this.time;
      if (!target.health && target.kind !== 'effigy') attacker.kills++;
    }
  }

  private attacks(player: Life, input: Input, actors: Entity[]) {
    const traits = SPECIES[player.palette];
    const power = Math.pow(growth(player.nutrition).ratio, .33);
    const breathCost = C.breathDrain * STEP * traits.cost;
    if (player.overheated && player.breathEnergy >= C.breathRestart) player.overheated = false;
    player.breath = Boolean(input.buttons & ACTION.breath) && !player.overheated && player.breathEnergy >= breathCost;
    player.breathLength = 0;
    if (player.breath) {
      const ray = attackRay(player, input);
      player.breathPitch = ray.pitch;
      const range = C.breathRange * player.scale * traits.range;
      if (ray.clear) {
        for (let d = Math.min(1.5, range); ; d = Math.min(range, d + 1.5)) {
          const end = { x: ray.origin.x + ray.direction.x * d, y: ray.origin.y + ray.direction.y * d,
            z: ray.origin.z + ray.direction.z * d };
          if (!lineClear(ray.origin, end)) break;
          player.breathLength = d;
          if (d === range) break;
        }
      }
      player.breathEnergy -= breathCost;
      if (player.breathEnergy < breathCost) player.overheated = true;
      for (const target of attackContacts(player, input, actors, false, ray, range)) {
        this.damage(target, C.breathDps * STEP * power * traits.fire, player);
      }
    } else {
      player.breathEnergy = Math.min(C.breathMax, player.breathEnergy + C.breathRecovery * STEP);
    }
    const biting = Boolean(input.buttons & ACTION.melee);
    if (biting && this.time >= player.biteAt + C.meleeCooldown && player.motion.stamina >= C.meleeCost) {
      player.biteAt = this.time;
      player.strikeAt = this.tick + Math.ceil(C.meleeWindup / STEP);
      player.motion.stamina -= C.meleeCost;
    }
    if (player.strikeAt === this.tick) {
      for (const target of attackContacts(player, input, actors, true)) {
        this.damage(target, C.meleeDamage * power * traits.bite, player);
      }
    }
  }

  private interaction(player: Life) {
    const s = player.motion;
    if (s.mode !== 'ground' || Math.hypot(s.vx, s.vz) > NEEDS.interactionSpeed) return null;
    let selected: Food | null = null, nearest: number = NEEDS.feedRange * player.scale;
    for (const food of this.food.values()) {
      if (food.amount <= 0) continue;
      const distance = Math.hypot(food.x - s.x, food.z - s.z) - Math.min(food.scale * .4, 2);
      if (distance <= nearest && Math.abs(food.y - s.y) <= player.scale * 1.5
        && lineClear({ ...s, y: s.y + player.scale }, { ...food, y: food.y + food.scale * .48 + .09 })) {
        nearest = distance;
        selected = food;
      }
    }
    if (selected) return { kind: 'feed' as const, name: selected.name, food: selected };
    const water = shoreWater(s);
    return water ? { kind: 'drink' as const, name: water.name } : null;
  }

  private survive(player: Life, input: Input) {
    const moving = Math.hypot(player.motion.vx, player.motion.vz) > MOTION.walkSpeed || player.motion.mode !== 'ground';
    const traits = SPECIES[player.palette];
    const demand = 1 + Math.log(growth(player.nutrition).ratio) * .17;
    const exertion = moving ? NEEDS.activityDrain : 1;
    player.hunger = Math.max(0, player.hunger - NEEDS.hungerPerSecond * STEP * traits.metabolism * demand * exertion);
    player.hydration = Math.max(0, player.hydration - NEEDS.thirstPerSecond * STEP * traits.metabolism * demand * exertion);
    player.feeding = false;
    if (input.buttons & ACTION.interact && !player.breath && !(input.buttons & ACTION.melee)) {
      const context = this.interaction(player);
      if (context?.kind === 'drink') {
        player.hydration = Math.min(NEEDS.reserve, player.hydration + NEEDS.drinkPerSecond * STEP);
        player.feeding = true;
      } else if (context?.kind === 'feed') {
        const { food } = context;
        const amount = Math.min(food.amount, NEEDS.nutritionPerSecond * Math.pow(player.scale, .52) * STEP);
        const next = growth(player.nutrition + amount);
        const { x, y, z } = player.motion;
        if (!blocked(x, y + .06, z, MOTION.bodyRadius * next.scale, next.scale * 1.35)) {
          food.amount -= amount;
          player.nutrition += amount;
          player.hunger = Math.min(NEEDS.reserve, player.hunger + amount * NEEDS.hungerFromNutrition / demand);
          const max = C.healthMax * traits.health * Math.pow(next.ratio, .55);
          player.health *= max / player.healthMax;
          player.healthMax = max;
          player.scale = next.scale;
          player.feeding = true;
          if (food.amount <= 1e-8) this.food.delete(food.id);
        }
      }
    }
    if (player.hydration === 0 || player.hunger === 0) {
      const loss = (player.hunger === 0 ? NEEDS.starveDamagePerSecond : 0)
        + (player.hydration === 0 ? NEEDS.dehydrationDamagePerSecond : 0);
      player.health = Math.max(0, player.health - loss * STEP * Math.sqrt(player.scale));
      if (!player.health) {
        player.cause = player.hydration === 0 ? 'dehydration' : 'starvation';
        player.lastHitBy = '';
      }
    } else if (Math.min(player.hunger, player.hydration) >= NEEDS.recoveryMinReserve
      && this.time - player.combatAt >= NEEDS.recoveryDelaySeconds) {
      player.health = Math.min(player.healthMax, player.health + player.healthMax * NEEDS.recoveryFractionPerSecond * STEP);
    }
  }

  private carcass(actor: Entity, amount: number, kind: Food['kind']) {
    const { motion: s } = actor;
    const point = nearbyGround(s.x, s.z, Math.min(actor.scale, 1.1), 19)
      ?? { x: s.x, y: terrainHeight(s.x, s.z), z: s.z };
    const id = 'remains:' + actor.id;
    this.food.set(id, { ...point, id, name: actor.name, kind, palette: actor.palette, amount, initial: amount, scale: actor.scale,
      expires: this.time + (amount > 0 ? NEEDS.carcassSeconds : 25) });
  }

  rank(): Rank[] {
    return [...this.players.values()].sort((a, b) => b.nutrition - a.nutrition
      || a.bornAt - b.bornAt || a.id.localeCompare(b.id)).map(p => {
      const { kg, stage } = growth(p.nutrition);
      return { id: p.id, name: p.name, palette: p.palette, kg, stage };
    });
  }

  step() {
    this.tick++;
    const defeats: { id: string; recap: Recap }[] = [];
    const intents = new Map<Life, Input>();
    for (const player of this.players.values()) {
      const fresh = this.tick - player.seenAt <= NETWORK.staleTicks;
      let input = fresh ? player.input : neutral(player.motion.yaw, player.motion.pitch, player.input.seq);
      if (fresh && player.flightQueued) {
        input = { ...input, buttons: input.buttons | ACTION.flight };
        player.motion.flightHeld = false;
      }
      player.flightQueued = false;
      player.motion = move(player.motion, input, player.scale, STEP, player.palette);
      player.ack = input.seq;
      intents.set(player, input);
    }
    for (const [id, food] of this.food) if (food.expires <= this.time) this.food.delete(id);
    const actors = [...this.players.values(), ...this.effigies, ...this.animals.values()];
    for (const actor of actors) {
      actor.hit = Math.max(0, actor.hit - STEP * 2.8);
      if (actor.kind === 'effigy' && actor.health === 0 && this.time >= actor.resetsAt) actor.health = C.dummyHealth;
    }
    for (const slot of this.ranges) {
      const animal = this.animals.get(slot.id);
      if (!animal) continue;
      const victim = wildlifeMotion(animal, slot, this.time, this.players.values());
      if (victim && this.time >= animal.biteAt + 1.14) {
        animal.biteAt = this.time;
        this.damage(victim, animal.kind === 'wolf' ? 15 : 18, animal);
      }
    }
    for (const [player, input] of intents) {
      if (player.health > 0) this.attacks(player, input, actors);
    }
    for (const slot of this.ranges) {
      const animal = this.animals.get(slot.id);
      if (animal && animal.health <= 0) {
        this.carcass(animal, WILDLIFE[slot.kind].nutrition, slot.kind);
        this.animals.delete(slot.id);
        slot.nextAt = this.time + WILDLIFE[slot.kind].respawn;
      }
    }
    for (const [player, input] of intents) {
      if (player.health > 0) this.survive(player, input);
      if (player.health > 0) continue;
      const { kg, stage } = growth(player.nutrition);
      defeats.push({ id: player.id, recap: { cause: player.cause, by: player.lastHitBy, seconds: this.time - player.bornAt,
        kg, stage, peakRank: player.peakRank, kills: player.kills } });
      this.carcass(player, player.nutrition * NEEDS.dragonNutritionFraction, 'dragon');
      this.players.delete(player.id);
    }
    for (const effigy of this.effigies) {
      if (effigy.health <= 0 && effigy.resetsAt <= this.time) effigy.resetsAt = this.time + C.dummyReset;
    }
    this.rank().forEach(({ id }, i) => {
      const player = this.players.get(id)!;
      player.peakRank = Math.min(player.peakRank, i + 1);
    });
    if (this.tick % NETWORK.tickHz === 0) this.replenish();
    return defeats;
  }

  snapshot(id: string) {
    const player = this.players.get(id);
    if (!player) return null;
    const { kg, stage, nextStage, progress } = growth(player.nutrition);
    const context = this.interaction(player);
    const own: Own = { id, motion: player.motion, scale: player.scale, ack: player.ack, health: player.health,
      healthMax: player.healthMax, breathEnergy: player.breathEnergy, hunger: player.hunger, hydration: player.hydration,
      nutrition: player.nutrition, kg, stage, nextStage, progress,
      interaction: context ? { kind: context.kind, name: context.name } : null };
    const near = (x: number, z: number) => Math.hypot(x - player.motion.x, z - player.motion.z) <= NETWORK.interestMeters;
    const actors = [...this.players.values(), ...this.effigies, ...this.animals.values()]
      .filter(a => near(a.motion.x, a.motion.z))
      .map(a => serialize(a, this.time, this.players.get(a.id)?.feeding ?? false));
    const food = [...this.food.values()].filter(f => near(f.x, f.z)).map(({ expires: _expires, ...f }) => f);
    return { type: 'snapshot' as const, tick: this.tick, own, actors, players: this.players.size, food, ranks: this.rank() };
  }
}

