import { ACTION, neutral } from '../../../../packages/shared/src/protocol.ts';
import type { Actor, Attack, CombatHit, Cosmetic, Food, Input, Motion, Own, Rank, Recap, ScentBlip, Strike, ThreatCue } from '../../../../packages/shared/src/protocol.ts';
import { COMBAT as C, EVASION, MOTION, NETWORK, PALETTES, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { growth, GROWTH, NEEDS, REGION_IDS, REGIONS, SPECIES, WILDLIFE } from '../../../../packages/shared/src/survival.ts';
import type { Region, Wildlife } from '../../../../packages/shared/src/survival.ts';
import { evadeReady, evading, move, onGround, STEP } from '../../../../packages/shared/src/movement.ts';
import { ENV, LAVA, TERRAIN_REVISION, skyAt } from '../../../../packages/shared/src/environment.ts';
import { angleDelta, blocked, clamp, dryLand, heading, hiddenAt, lineClear, randomFrom, terrainHeight, waterLevel } from '../../../../packages/shared/src/world.ts';
import { foodContact } from './feeding.ts';
import { aimGuide, attackRay, breathRange,  clearReach, contacts, diveReady, strikeTuning } from './combat.ts';
import type { HitZone } from './combat.ts';
import { freshInjuries, injuryDisplay, severity, wound } from './injuries.ts';
import type { InjuryState } from './injuries.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { AI, decide, LocalIndex } from './bots.ts';
import type { Creature, Mind } from './bots.ts';
import { IslandLife, liftAt, shelterAt } from './island-life.ts';
import type { IslandLifeState } from './island-life.ts';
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
  breathOrigin?: Point;
  breathDirection?: Point;
  overheated: boolean;
  biteAt: number;
  strikeAt: number;
  hit: number;
  lastHitBy: string;
  resetsAt: number;
  impactAt?: number;
}

const utility = ACTION.evade | ACTION.carry | ACTION.roar | ACTION.scent;
export interface Life extends Entity {
  utilityQueued?: number;
  breathCharge?: number;
  breathLockUntil?: number;
  idleSince?: number;
  strike?: Strike;
  strikeYaw?: number;
  strikePitch?: number;
  strikeUnlockedAt?: number;
  strikeQueued?: number;
  injuries?: InjuryState;
  drinking?: boolean;
  carried?: string;
  rest?: boolean;
  roarAt?: number;
  scentAt?: number;
  senses?: ScentBlip[];
  region: Region;
  cosmetic: Cosmetic;
  brain?: Mind;
  damageDone: { breath: number; bite: number };
  lastHit: Own['fight']['lastHit'];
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
    breath: e.breath, breathLength: e.breathLength, breathPitch: e.breathPitch, breathOrigin: e.breath ? e.breathOrigin : undefined,
    breathDirection: e.breath ? e.breathDirection : undefined, feeding,
    bite: clamp(1 - (time - e.biteAt) / .55, 0, 1), hit: e.hit, alive: e.health > 0 };
}

export interface ArenaState {
  population?: boolean;
  terrain?: number;
  hatchScale?: number;
  ecology?: IslandLifeState;
  tick: number;
  players: [string, Life][];
  food: [string, Food & { expires: number }][];
  animals: [number, Entity][];
  habitats: [number, number, number][];
  effigies: Entity[];
  nextBot: number;
}
export class Arena {
  tick = 0;
  readonly players = new Map<string, Life>();
  readonly ecosystem = new IslandLife();
  readonly food = new Map<string, Food & { expires: number }>();
  readonly animals = new Map<number, Entity>();
  readonly effigies = [
    entity('effigy-a', 'Basalt effigy', 'ash', onGround(0, 75, Math.PI), 1.02, 'effigy'),
    entity('effigy-b', 'Basalt effigy', 'ash', onGround(13, 77, -2.7), 1.66, 'effigy'),
    entity('effigy-c', 'Basalt effigy', 'ash', onGround(-13, 76, 2.7), .82, 'effigy')
  ];

  private readonly ranges: ReturnType<typeof habitats>;
  readonly capacity: number;
  private readonly population: boolean;
  private readonly random = randomFrom(WORLD_SEED ^ 587);
  private nextBot = 0;
  private nextHit = 0;
  private readonly threats = new Map<string, { origin: Point; state: ThreatCue['state']; distance: number }>();
  private readonly recentHits = new Map<string, CombatHit[]>();
  private wildlifeBirths = 0;
  private wildlifeDeaths = 0;
  readonly stats = { births: 0, botDeaths: 0, botKills: 0, botNutrition: 0, botDrinks: 0, botTakeoffs: 0, replacements: 0 };

  constructor(capacity: number = NETWORK.maxPlayers, population = false) {
    this.capacity = capacity;
    this.population = population;
    this.ranges = habitats(population);
    this.replenish(true);
    this.ecosystem.refresh(0, this.food, () => false);
    if (population) for (let i = 0; i < capacity; i++) this.spawnBot(i / capacity);
  }

  get humanCount() {
    let count = 0;
    for (const life of this.players.values()) if (!life.brain) count++;
    return count;
  }

  private life(id: string, name: string, palette: Palette, motion: Motion, nutrition = 0, brain?: Mind): Life {
    const body = growth(nutrition), actor = entity(id, name, palette, motion, body.scale, 'dragon');
    actor.healthMax *= Math.pow(body.ratio, .55);
    actor.health = actor.healthMax;
    return { ...actor, kind: 'dragon', brain, nutrition, hunger: NEEDS.initialHunger, hydration: NEEDS.initialHydration,
      bornAt: this.time, combatAt: -1e9, region: 'coast', cosmetic: 'natural', kills: 0, peakRank: this.players.size + 1, cause: 'combat', feeding: false,
      input: neutral(motion.yaw), seenAt: this.tick, flightQueued: false, ack: 0, damageDone: { breath: 0, bite: 0 }, lastHit: null };
  }

  private spawnBot(start = 0) {
    const ratio = start < .40 ? 1 : start < .70 ? 3.04 : start < .90 ? 12.04 : start < .98 ? 40.04 : 120.04;
    const nutrition = GROWTH.nutritionK * (ratio ** (1 / GROWTH.exponent) - 1);
    const scale = growth(nutrition).scale;
    const regions = Object.values(REGIONS);
    for (let i = 0; i < 180; i++) {
      const angle = this.random() * Math.PI * 2;
      const site = regions[(this.nextBot + Math.floor(i / 30)) % regions.length];
      const radius = (22 + Math.sqrt(this.random()) * (site.radius + 65)) * (scale > 2 ? 1.12 : 1);
      const x = site.x + Math.cos(angle) * radius, z = site.z + Math.sin(angle) * radius;
      if (!safeGround(x, z, scale)) continue;
      const position = onGround(x, z, angleDelta(0, angle));
      if ([...this.players.values()].some(p => Math.hypot(p.motion.x - x, p.motion.z - z)
        < (p.brain ? 3.6 * (p.scale + scale) : 38))) continue;
      const seq = ++this.nextBot;
      const palette = PALETTES[Math.floor(this.random() * PALETTES.length)];
      const names = ['Alder', 'Bracken', 'Cinder', 'Dusk', 'Emberfall', 'Flint', 'Gale', 'Hawthorn', 'Juniper', 'Kestrel'];
      const brain: Mind = { risk: this.random(), curiosity: this.random(), goal: 'patrol', until: 0, target: '',
        home: { x, y: position.y, z }, blockedTurns: 0, phase: this.random(), lastAttack: -100, lastFlight: -100 };
      const id = 'bot-' + seq;
      this.players.set(id, this.life(id, names[(seq - 1) % names.length] + ' ' + seq, palette, position, nutrition, brain));
      this.stats.births++;
      return;
    }
  }

  private replaceable() {
    const humans = [...this.players.values()].filter(p => !p.brain);
    return [...this.players.values()].filter(p => p.brain && !p.feeding && !p.breath
      && this.time - p.combatAt > AI.combatGrace && (p.biteAt < 0 || this.time - p.biteAt > 2)
      && humans.every(h => {
        const distance = Math.hypot(h.motion.x - p.motion.x, h.motion.z - p.motion.z);
        return distance > AI.protectionRadius || distance > AI.minHiddenDistance && !lineClear(
          { ...h.motion, y: h.motion.y + h.scale * 2.35 }, { ...p.motion, y: p.motion.y + p.scale * 1.35 });
      })).sort((a, b) => a.nutrition - b.nutrition || a.id.localeCompare(b.id))[0];
  }

  exportState(): ArenaState {
    return { terrain: TERRAIN_REVISION, hatchScale: GROWTH.hatchScale, ecology: this.ecosystem.exportState(), population: this.population, tick: this.tick, players: [...this.players], food: [...this.food], animals: [...this.animals],
      habitats: this.ranges.map(h => [h.id, h.generation, h.nextAt]), effigies: this.effigies, nextBot: this.nextBot };
  }

  restore(state: ArenaState) {
    if (state.population !== undefined && state.population !== this.population) {
      throw new Error('This database uses a different island population setting. Use a separate DRAGON_DB for that mode.');
    }
    if (state.players.length > this.capacity) throw new Error('Saved island exceeds configured capacity. Use its original capacity or another database.');
    this.tick = state.tick;
    this.wildlifeBirths = 0;
    this.ecosystem.counts.forageRefills = 0;
    const changedTerrain = state.terrain !== TERRAIN_REVISION;
    if (!changedTerrain && state.ecology) this.ecosystem.restore(state.ecology);
    this.nextBot = state.nextBot;
    this.players.clear();
    this.food.clear();
    this.animals.clear();
    for (const [id, life] of state.players) {
      life.scale = growth(life.nutrition).scale;
      life.input = neutral(life.motion.yaw, life.motion.pitch);
      life.ack = 0;
      life.flightQueued = false;
      life.utilityQueued = 0;
      life.breathCharge = 0;
      life.rest = false;
      life.idleSince = undefined;
      life.strikeQueued = 0;
      if (changedTerrain) {
        life.carried = undefined;
        life.rest = false;
        const { x, z, yaw, stamina } = life.motion;
        if (life.motion.mode === 'ground' || !dryLand(x, z) || life.motion.y <= terrainHeight(x, z)) {
          const spot = nearbyGround(x, z, life.scale, 105);
          if (spot) life.motion = { ...onGround(spot.x, spot.z, yaw), stamina };
        }
      }
      life.breath = false;
      life.strikeAt = -1;
      life.drinking = false;
      this.players.set(id, life);
    }
    for (const [id, food] of state.food) {
      if (food.kind === 'dragon') food.scale *= GROWTH.hatchScale / (state.hatchScale ?? 1);
      if (changedTerrain) {
        food.y = Math.max(terrainHeight(food.x, food.z), waterLevel(food.x, food.z));
        food.carrier = undefined;
      }
      this.food.set(id, food);
    }
    for (const [id, animal] of state.animals) {
      if (changedTerrain) {
        const slot = this.ranges.find(range => range.id === id);
        if (!slot || slot.kind !== animal.kind) continue;
        const position = nearbyGround(animal.motion.x, animal.motion.z, animal.scale, 24);
        if (!position) continue;
        animal.motion = onGround(position.x, position.z, animal.motion.yaw);
      }
      this.animals.set(id, animal);
    }
    const ranges = new Map(state.habitats.map(row => [row[0], row]));
    for (const habitat of this.ranges) {
      const prior = ranges.get(habitat.id);
      if (prior) [, habitat.generation, habitat.nextAt] = prior;
    }
    this.replenish();
    this.ecosystem.refresh(this.time, this.food, () => false);
    state.effigies.forEach((e, i) => Object.assign(this.effigies[i], e));
  }

  get time() { return this.tick * STEP; }

  private replenish(initial = false) {
    for (const slot of this.ranges) {
      if (slot.nextAt > this.time || this.animals.has(slot.id)) continue;
      const data = WILDLIFE[slot.kind];
      const point = nearbyGround(slot.x, slot.z, data.scale, 12, (x, z) => initial ||
        [...this.players.values()].every(p => Math.hypot(x - p.motion.x, z - p.motion.z) > (p.brain ? 18 : 30)) &&
        [...this.food.values()].every(food => Math.hypot(x - food.x, z - food.z) > 4));
      if (!point) {
        slot.nextAt = this.time + 4;
        continue;
      }
      this.animals.set(slot.id, entity('wild-' + slot.id + '-' + ++slot.generation, data.name, 'ash',
        onGround(point.x, point.z, slot.id * .42), data.scale, slot.kind));
      this.wildlifeBirths++;
    }
  }

  join(id: string, name: string, palette: Palette, requested: Region = 'coast', saved?: { life: Life; storedAt: number }) {
    if (this.players.has(id)) return false;
    const bodyScale = growth(saved?.life.nutrition ?? 0).scale;
    const replacement = this.players.size >= this.capacity ? this.replaceable() : undefined;
    if (this.players.size >= this.capacity && !replacement) return false;
    const regions = [requested, ...REGION_IDS.filter(r => r !== requested)];
    for (const [region, wider] of [...regions.map(r => [r, false] as const), ...regions.map(r => [r, true] as const)]) {
      const site = REGIONS[region];
      const safe = (x: number, z: number) => {
        const y = terrainHeight(x, z);
        const d = (actor: Entity) => Math.hypot(x - actor.motion.x, z - actor.motion.z);
        return safeGround(x, z, bodyScale)
          && [...this.players.values()].every(player => {
            const hostile = this.time - player.combatAt < NEEDS.spawnCombatSeconds || player.breath
              || Boolean(player.input.buttons & (ACTION.breath | ACTION.melee | ACTION.tail | ACTION.buffet));
            const closest = hostile ? NEEDS.spawnCombatClearance * Math.max(1, player.scale * .65)
              : Math.max(player.brain ? NEEDS.spawnBotSeparation : NEEDS.spawnPlayerSeparation, player.scale * 4, bodyScale * 2.8);
            const overflight = player.motion.mode !== 'ground' && player.motion.mode !== 'swim' && player.motion.y - y > 19;
            return d(player) >= closest || (!hostile && overflight && d(player) > 4);
          })
          && [...this.animals.values()].every(animal => d(animal) > (['wolf', 'drake', 'wyvern'].includes(animal.kind) ? NEEDS.spawnClearance : 3))
          && this.effigies.every(effigy => d(effigy) > 4);
      };
      const prior = saved?.life.motion;
      const nearSave = prior && region === requested && !wider ? nearbyGround(prior.x, prior.z, bodyScale, 44, safe) : undefined;
      const radius = site.radius * (wider ? NEEDS.spawnSearchExpansion : 1);
      const spawn = nearSave ?? nearbyGround(site.x, site.z, bodyScale, radius, safe);
      if (!spawn) continue;
      const motion = onGround(spawn.x, spawn.z, saved?.life.motion.yaw ?? 0);
      const life = saved?.life ?? this.life(id, name, palette, motion);
      life.region = region;
      life.scale = bodyScale;
      if (saved) {
        const pause = this.time - saved.storedAt;
        life.bornAt += pause;
        life.combatAt += pause;
        for (const injury of [life.injuries?.burn, life.injuries?.bleed]) if (injury) injury.until += pause;
        if (life.injuries?.chill) life.injuries.chill += pause;
        if (life.injuries?.shock) life.injuries.shock += pause;
        if (life.strikeUnlockedAt !== undefined) life.strikeUnlockedAt += pause;
        if (life.impactAt !== undefined) life.impactAt += pause;
        if (life.breathLockUntil !== undefined) life.breathLockUntil += pause;
        life.biteAt += pause;
        life.motion = { ...motion, stamina: life.motion.stamina };
        life.input = neutral(motion.yaw);
        life.ack = 0;
        life.seenAt = this.tick;
        life.strikeAt = -1;
        life.rest = false;
        life.idleSince = undefined;
        life.breathCharge = 0;
        life.flightQueued = false;
      }
      if (replacement) {
        this.players.delete(replacement.id);
        this.stats.replacements++;
      }
      this.players.set(id, life);
      return region;
    }
    return false;
  }

  setInput(id: string, input: Input) {
    const player = this.players.get(id);
    if (!player || input.seq <= player.input.seq) return false;
    if ((input.buttons & ACTION.flight) && !(player.input.buttons & ACTION.flight)) player.flightQueued = true;
    player.strikeQueued = (player.strikeQueued ?? 0) | (input.buttons & ~player.input.buttons & (ACTION.melee | ACTION.tail | ACTION.buffet));
    player.utilityQueued = (player.utilityQueued ?? 0) | (input.buttons & ~player.input.buttons & utility);
    player.input = input;
    player.seenAt = this.tick;
    return true;
  }

  private damage(target: Entity, amount: number, source: Pick<Entity, 'id' | 'name' | 'palette'>, attack?: Attack, point?: Point, zone: HitZone = 'body', lingering = false) {
    if (target.health <= 0) return;
    const applied = Math.min(target.health, amount);
    target.health -= applied;
    target.lastHitBy = source.name;
    target.hit = 1;
    const victim = this.players.get(target.id);
    if (victim) {
      victim.cause = 'combat';
      if (!lingering) {
        victim.combatAt = this.time;
        victim.rest = false;
        victim.idleSince = undefined;
      }
      if (attack) wound(victim.injuries ??= freshInjuries(), zone, attack, applied, victim.healthMax, this.time, source);
      if (applied > 3 || victim.health <= 0) this.drop(victim);
    }
    const attacker = this.players.get(source.id);
    if (attacker) {
      if (!lingering) attacker.combatAt = this.time;
      if (!target.health && target.kind !== 'effigy') {
        attacker.kills++;
        if (attacker.brain) this.stats.botKills++;
      }
      if (attack) {
        const meter = attack === 'breath' ? 'breath' : 'bite';
        attacker.damageDone[meter] += applied;
        const contact = point ?? { ...target.motion, y: target.motion.y + target.scale * 1.34 };
        attacker.lastHit = { total: attacker.damageDone[meter], target: target.name, attack, point: contact };
        if (!attacker.brain) {
          const hits = this.recentHits.get(attacker.id) ?? [];
          hits.push({ id: ++this.nextHit, victim: target.id, tick: this.tick, amount: applied, point: contact, attack });
          if (hits.length > 18) hits.shift();
          this.recentHits.set(attacker.id, hits);
        }
      }
    }
  }

  private canAttack(player: Life) {
    return !player.carried && player.motion.mode !== 'swim' && !evading(player.motion, this.tick);
  }

  private breathing(player: Life, input: Input, actors: Entity[]) {
    if (!this.canAttack(player)) {
      player.breath = false;
      player.breathCharge = 0;
      player.breathLength = 0;
      player.breathEnergy = Math.min(C.breathMax, player.breathEnergy + C.breathRecovery * STEP);
      return;
    }
    const gone = this.ecosystem.gone;
    const traits = SPECIES[player.palette];
    const power = Math.pow(growth(player.nutrition).ratio, .27);
    const breathCost = C.breathDrain * STEP * traits.cost;
    if (player.overheated && player.breathEnergy >= C.breathRestart) player.overheated = false;
    const wantsBreath = Boolean(input.buttons & ACTION.breath) && !player.overheated
      && player.breathEnergy >= breathCost && this.time >= (player.breathLockUntil ?? 0);
    const charged = (player.breathCharge ?? 0) >= C.breathWindup;
    player.breath = wantsBreath && charged;
    player.breathCharge = wantsBreath ? Math.min(C.breathWindup, (player.breathCharge ?? 0) + 1) : 0;
    player.breathLength = 0;
    if (wantsBreath) {
      const ray = attackRay(player, input, false, gone);
      player.breathPitch = ray.pitch;
      player.breathOrigin = ray.origin;
      player.breathDirection = ray.direction;
      const range = breathRange(player.scale, player.palette);
      if (player.breath) {
        player.breathLength = clearReach(ray, range, gone);
        if (ray.clear) this.ecosystem.scorch(ray.origin, ray.direction, Math.min(range, player.breathLength + 2), this.time, 19 * power * STEP);
        player.breathEnergy -= breathCost;
        if (player.breathEnergy < breathCost) player.overheated = true;
      }
      for (const hit of contacts(player, actors, 'breath', ray, range, gone)) {
        const victim = this.players.get(hit.target.id);
        if (victim && !victim.brain) {
          const state = player.breath ? 'fire' : 'aim';
          const prior = this.threats.get(victim.id);
          if (!prior || (state === 'fire' && prior.state === 'aim') || (prior.state === state && hit.distance < prior.distance)) {
            this.threats.set(victim.id, { origin: ray.origin, state, distance: hit.distance });
          }
        }
        if (!player.breath) continue;
        const defense = victim ? C.dragonBreathDamage * (evading(victim.motion, this.tick) ? EVASION.breathDamage : 1) : 1;
        this.damage(hit.target, C.breathDps * STEP * power * traits.fire * defense, player, 'breath', hit.point, hit.zone);
      }
    } else {
      player.breathEnergy = Math.min(C.breathMax, player.breathEnergy + C.breathRecovery * STEP);
    }
  }

  private strikes(player: Life, input: Input, actors: Entity[]) {
    if (!this.canAttack(player)) {
      player.strikeAt = -1;
      return;
    }
    const gone = this.ecosystem.gone;
    const traits = SPECIES[player.palette];
    const power = Math.pow(growth(player.nutrition).ratio, .27);
    const kind = input.buttons & ACTION.tail ? 'tail' : input.buttons & ACTION.buffet ? 'buffet'
      : input.buttons & ACTION.melee ? diveReady(player.motion) ? 'dive' : 'bite' : null;
    if (kind && this.time >= (player.strikeUnlockedAt ?? player.biteAt + C.meleeCooldown)) {
      const tuning = strikeTuning(kind);
      if (player.motion.stamina >= tuning.cost) {
        player.strike = kind;
        player.strikeYaw = player.motion.yaw;
        player.strikePitch = input.pitch;
        player.biteAt = this.time;
        player.strikeAt = this.tick + Math.ceil(tuning.windup / STEP);
        player.strikeUnlockedAt = this.time + tuning.cooldown;
        player.motion.stamina -= tuning.cost;
      }
    }
    if (player.strikeAt !== this.tick) return;
    const strike = player.strike ?? 'bite';
    if (strike === 'dive' && !diveReady(player.motion)) return;
    const tuning = strikeTuning(strike);
    const ray = this.strikeRay(player, input, strike, true);
    const speed = Math.hypot(player.motion.vx, player.motion.vz, player.motion.vy);
    const momentum = strike === 'dive' ? clamp(speed / 26, .82, 1.40) : 1;
    for (const hit of contacts(player, actors, strike, ray, tuning.range * player.scale, gone)) {
      const damage = tuning.damage * power * traits.bite * momentum;
      const amount = hit.target.kind === 'dragon' ? Math.min(hit.target.healthMax * .68, damage) : damage;
      this.damage(hit.target, amount, player, strike, hit.point, hit.zone);
      const pursuer = strike === 'tail' ? this.players.get(hit.target.id) : undefined;
      if (pursuer && (pursuer.breath || pursuer.breathCharge || pursuer.input.buttons & ACTION.breath)) {
        pursuer.breath = false;
        pursuer.breathCharge = 0;
        pursuer.breathLength = 0;
        pursuer.breathLockUntil = this.time + C.breathInterruptSeconds;
      }
      if (strike === 'buffet' && hit.target.kind !== 'effigy' && hit.target.scale < player.scale * .94) {
        const push = clamp((player.scale / hit.target.scale - .94) * 7, 0, 9);
        const direction = Math.atan2(hit.target.motion.x - player.motion.x, player.motion.z - hit.target.motion.z);
        hit.target.motion.vx += Math.sin(direction) * push;
        hit.target.motion.vz -= Math.cos(direction) * push;
      }
    }
  }

  private strikeRay(player: Life, input: Input, kind: Strike, committed: boolean) {
    const aimed = committed ? { ...player, motion: { ...player.motion, yaw: player.strikeYaw ?? player.motion.yaw } } : player;
    return attackRay(aimed, committed ? { ...input, pitch: player.strikePitch ?? input.pitch } : input, true, this.ecosystem.gone, kind);
  }

  private interaction(player: Life) {
    const s = player.motion;
    if ((s.mode !== 'ground' && s.mode !== 'swim') || player.carried) return null;
    const water = s.mode === 'swim' || Math.hypot(s.vx, s.vz) <= NEEDS.interactionSpeed
      ? shoreWater(s, player.scale, this.ecosystem.gone) : null;
    const drink = water ? { kind: 'drink' as const, name: water.name, at: { x: water.x, y: water.level + .07, z: water.z } } : null;
    if (drink && player.drinking) return drink;
    if (Math.hypot(s.vx, s.vz) > NEEDS.interactionSpeed) return drink;
    let selected: { food: Food; at: Point } | undefined;
    let nearest = C.meleeRange * player.scale;
    for (const food of this.food.values()) {
      const bite = foodContact(s, player.scale, food);
      if (!bite || bite.distance > nearest || !lineClear(bite.origin, bite.at, .045, false, this.ecosystem.gone)) continue;
      nearest = bite.distance;
      selected = { food, at: bite.at };
    }
    return selected ? { kind: 'feed' as const, name: selected.food.name, ...selected } : drink;
  }

  drop(player: Life) {
    if (!player.carried) return;
    const food = this.food.get(player.carried);
    player.carried = undefined;
    if (!food) return;
    const { x, z, yaw } = player.motion;
    const forward = heading(yaw);
    const dx = x + forward.x * player.scale * 1.35, dz = z + forward.z * player.scale * 1.35;
    const ground = nearbyGround(dx, dz, food.scale * .4, 8);
    Object.assign(food, ground ?? { x, z, y: Math.max(terrainHeight(x, z), waterLevel(x, z)) }, { carrier: undefined });
  }

  private utility(player: Life, input: Input) {
    const pressed = player.utilityQueued ?? 0, p = player.motion;
    player.utilityQueued = 0;
    const moves = Math.abs(input.forward) + Math.abs(input.side) > .05;
    const action = Boolean(input.buttons & (ACTION.breath | ACTION.melee | ACTION.tail | ACTION.buffet | ACTION.interact | ACTION.flight | ACTION.evade));
    const idle = p.mode === 'ground' && !moves && !action && !player.carried && !evading(p, this.tick)
      && Math.hypot(p.vx, p.vz) < .65 && this.time - player.combatAt >= NEEDS.recoveryDelaySeconds;
    player.idleSince = idle ? player.idleSince ?? this.tick : undefined;
    player.rest = this.tick - (player.idleSince ?? this.tick) >= ENV.autoRestTicks;
    if (pressed & ACTION.carry) {
      if (player.carried) this.drop(player);
      else {
        const near = this.interaction(player);
        if (near?.kind === 'feed' && near.food.kind !== 'forage' && near.food.scale <= player.scale * 1.08) {
          near.food.carrier = player.id;
          player.carried = near.food.id;
          player.rest = false;
        }
      }
    }
    if (pressed & ACTION.scent && this.time - (player.scentAt ?? -Infinity) >= ENV.scentCooldown) {
      player.scentAt = this.time;
      player.senses = this.ecosystem.scent(p, Array.from(this.animals.values()).filter(a => a.health > 0 && a.kind !== 'wolf' && a.kind !== 'drake' && a.kind !== 'wyvern').map(a => a.motion), this.food.values());
    }
    if (pressed & ACTION.roar && this.time - (player.roarAt ?? -Infinity) >= ENV.roarCooldown && p.mode !== 'swim') {
      player.roarAt = this.time;
      this.ecosystem.roar(player.id, p, player.scale, this.time);
    }
  }

  private survive(player: Life, input: Input) {
    this.updateInjuries(player);
    if (player.health <= 0) return;
    const moving = Math.hypot(player.motion.vx, player.motion.vz) > MOTION.walkSpeed || player.motion.mode !== 'ground';
    const traits = SPECIES[player.palette];
    const size = Math.log(growth(player.nutrition).ratio);
    const demand = 1 + size * NEEDS.growthHungerDemand;
    const thirstDemand = 1 + size * NEEDS.growthThirstDemand;
    const exertion = player.rest ? .67 : moving ? NEEDS.activityDrain : 1;
    player.hunger = Math.max(0, player.hunger - NEEDS.hungerPerSecond * STEP * traits.metabolism * demand * exertion);
    player.hydration = Math.max(0, player.hydration - NEEDS.thirstPerSecond * STEP * traits.metabolism * thirstDemand * exertion);
    const using = Boolean(input.buttons & ACTION.interact) && !evading(player.motion, this.tick) && !player.breath && !player.breathCharge && !(input.buttons & (ACTION.melee | ACTION.tail | ACTION.buffet));
    const context = using ? this.interaction(player) : null;
    player.feeding = false;
    player.drinking = false;
    if (context?.kind === 'drink') {
      if (player.brain && player.hydration < NEEDS.reserve - 1) this.stats.botDrinks++;
      player.hydration = Math.min(NEEDS.reserve, player.hydration + NEEDS.drinkPerSecond * STEP);
      player.drinking = true;
    } else if (context?.kind === 'feed') {
      const { food } = context;
      const amount = Math.min(food.amount, NEEDS.nutritionPerSecond * Math.pow(player.scale / GROWTH.hatchScale, .52) * STEP);
      const next = growth(player.nutrition + amount);
      const { x, y, z } = player.motion;
      if (!blocked(x, y + .06, z, MOTION.bodyRadius * next.scale, next.scale * 1.35, false, this.ecosystem.gone)) {
        food.amount -= amount;
        player.nutrition += amount;
        if (player.brain) this.stats.botNutrition += amount;
        player.hunger = Math.min(NEEDS.reserve, player.hunger + amount * NEEDS.hungerFromNutrition / demand);
        const max = C.healthMax * traits.health * Math.pow(next.ratio, .55);
        player.health *= max / player.healthMax;
        player.healthMax = max;
        player.scale = next.scale;
        player.feeding = true;
        if (food.amount <= 1e-8) {
          this.ecosystem.consumed(food, this.time);
          this.food.delete(food.id);
        }
      }
    }
    if (player.hydration === 0 || player.hunger === 0) {
      const loss = (player.hunger === 0 ? NEEDS.starveDamagePerSecond : 0)
        + (player.hydration === 0 ? NEEDS.dehydrationDamagePerSecond : 0);
      player.health = Math.max(0, player.health - loss * STEP * Math.sqrt(player.scale / GROWTH.hatchScale));
      if (!player.health) {
        player.cause = player.hydration === 0 ? 'dehydration' : 'starvation';
        player.lastHitBy = '';
      }
    } else if (Math.min(player.hunger, player.hydration) >= NEEDS.recoveryMinReserve
      && this.time - player.combatAt >= NEEDS.recoveryDelaySeconds) {
      const shelter = player.rest ? shelterAt(player.motion, player.scale, this.ecosystem.gone) : null;
      const recovery = player.rest ? (shelter ? ENV.nestRecovery : ENV.restRecovery) : 1;
      player.health = Math.min(player.healthMax, player.health + player.healthMax * NEEDS.recoveryFractionPerSecond * STEP * recovery);
      if (player.rest) player.motion.stamina = Math.min(MOTION.staminaMax, player.motion.stamina + 7.8 * STEP);
    }
  }

  private updateInjuries(player: Life) {
    const state = player.injuries;
    if (!state) return;
    for (const type of ['burn', 'bleed'] as const) {
      const effect = state[type];
      if (!effect) continue;
      if (this.time >= effect.until) { delete state[type]; continue; }
      const attacker = this.players.get(effect.source);
      const source = attacker ?? { id: effect.source, name: effect.name, palette: 'ash' as const };
      this.damage(player, effect.dps * STEP * (type === 'bleed' && player.rest ? .45 : 1), source, undefined, undefined, 'body', true);
    }
    if ((state.shock ?? 0) > this.time) player.motion.stamina = Math.max(0, player.motion.stamina - 3 * STEP);
    if (Math.min(player.hunger, player.hydration) > NEEDS.recoveryMinReserve) {
      const recover = C.wingRecovery * STEP * (player.rest ? 2.3 : 1);
      state.left = Math.max(0, state.left - recover);
      state.right = Math.max(0, state.right - recover);
    }
  }

  private terrainImpact(player: Life, prev: Motion) {
    const s = player.motion;
    if (prev.mode === 'ground' || prev.mode === 'swim' || prev.mode === 'landing'
      || this.time - (player.impactAt ?? -Infinity) < C.impactCooldown) return;
    const horizontal = Math.hypot(prev.vx, prev.vz);
    const obstruction = horizontal > C.impactSpeed && Math.hypot(s.x - prev.x, s.z - prev.z) < horizontal * STEP * .38;
    const vertical = prev.vy < -C.terrainImpactSpeed && s.vy > prev.vy * .33
      && s.y - Math.max(terrainHeight(s.x, s.z), waterLevel(s.x, s.z)) < 1.8 * player.scale;
    if (!obstruction && !vertical) return;
    const force = obstruction ? horizontal - C.impactSpeed : -prev.vy - C.terrainImpactSpeed;
    const zone = player.motion.bank < -.19 ? 'left' : player.motion.bank > .19 ? 'right' : 'body';
    this.damage(player, player.healthMax * clamp(.03 + force * .0055, .03, C.impactMaxHealth),
      { id: '', name: 'Impact', palette: 'ash' }, 'impact', undefined, zone);
    player.cause = player.health <= 0 ? 'hazard' : 'combat';
    player.impactAt = this.time;
  }

  private creatureImpacts(before: ReadonlyMap<string, Motion>, nearby: LocalIndex<Entity>) {
    for (const player of this.players.values()) {
      const current = player.motion, old = before.get(player.id);
      if (!old || player.health <= 0 || current.mode === 'swim' || this.time - (player.impactAt ?? -Infinity) < C.impactCooldown
        || Math.hypot(old.vx, old.vy, old.vz) < C.impactSpeed * .8) continue;
      for (const other of nearby.nearby(current, 3 + 1.05 * player.scale + 6)) {
        const prior = before.get(other.id);
        if (!prior || other === player || other.health <= 0 || other.motion.mode === 'swim'
          || this.time - (other.impactAt ?? -Infinity) < C.impactCooldown) continue;
        const x = old.x - prior.x, y = old.y - prior.y, z = old.z - prior.z;
        const vx = (current.x - other.motion.x) - x, vy = (current.y - other.motion.y) - y, vz = (current.z - other.motion.z) - z;
        const delta = vx * vx + vy * vy + vz * vz;
        const radius = .72 * (other.scale + player.scale);
        const approaching = x * vx + y * vy + z * vz;
        if (delta < STEP * STEP * C.impactSpeed ** 2 || approaching >= 0 || x * x + y * y + z * z < radius ** 2 * .76) continue;
        const t = clamp(-approaching / delta, 0, 1);
        if (Math.hypot(x + vx * t, y + vy * t, z + vz * t) > radius) continue;
        const from = { ...current, y: current.y + player.scale }, to = { ...other.motion, y: other.motion.y + other.scale };
        if (!lineClear(from, to, .11, false, this.ecosystem.gone)) continue;
        const force = Math.sqrt(delta) / STEP;
        const fraction = clamp(.035 + (force - C.impactSpeed) * .006, .035, C.impactMaxHealth);
        const massShare = other.scale ** 3 / (other.scale ** 3 + player.scale ** 3);
        const hit = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 };
        const shell = (body: Entity, side: Point): HitZone => {
          const local = (side.x - body.motion.x) * Math.cos(body.motion.yaw) + (side.z - body.motion.z) * Math.sin(body.motion.yaw);
          return Math.abs(local) < body.scale * .56 ? 'body' : local < 0 ? 'left' : 'right';
        };
        this.damage(player, player.healthMax * fraction * massShare, other, 'impact', hit, shell(player, hit));
        this.damage(other, other.healthMax * fraction * (1 - massShare), player, 'impact', hit, shell(other, hit));
        const length = Math.max(.01, Math.hypot(x, z));
        current.vx = current.vx * .48 + x / length * (2 + massShare * 5);
        current.vz = current.vz * .48 + z / length * (2 + massShare * 5);
        other.motion.vx -= x / length * (1 - massShare) * 6;
        other.motion.vz -= z / length * (1 - massShare) * 6;
        player.impactAt = other.impactAt = this.time;
        break;
      }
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
      return { id: p.id, name: p.name, palette: p.palette, kg, stage, ai: Boolean(p.brain) };
    });
  }

  step() {
    this.tick++;
    this.threats.clear();
    const defeats: { id: string; recap: Recap; lookout: { x: number; y: number; z: number } }[] = [];
    const intents = new Map<Life, Input>();
    const before = new Map<string, Motion>();
    for (const actor of [...this.players.values(), ...this.animals.values()]) before.set(actor.id, { ...actor.motion });
    if (this.population) {
      const nearby = new LocalIndex<Creature>([...this.players.values(), ...this.animals.values()], e => e.motion);
      const food = new LocalIndex<Food>(this.food.values(), f => f);
      let index = 0;
      for (const player of this.players.values()) {
        if (!player.brain || (index++ + this.tick) % AI.decisionTicks !== 0) continue;
        this.setInput(player.id, decide({ ...player, brain: player.brain }, nearby, food, this.time, this.ecosystem.gone, this.ecosystem.heard(player.motion, this.time, player.id)));
      }
    }
    for (const player of this.players.values()) {
      if (player.carried && !this.food.has(player.carried)) player.carried = undefined;
      const fresh = this.tick - player.seenAt <= NETWORK.staleTicks;
      let input = fresh ? player.input : neutral(player.motion.yaw, player.motion.pitch, player.input.seq);
      if (fresh && player.flightQueued) {
        input = { ...input, buttons: input.buttons | ACTION.flight };
        player.motion.flightHeld = false;
      }
      player.flightQueued = false;
      if (fresh && player.strikeQueued) input = { ...input, buttons: input.buttons | player.strikeQueued };
      player.strikeQueued = 0;
      const evade = fresh ? (player.utilityQueued ?? 0) & ACTION.evade : 0;
      const suppressed = ACTION.evade | (input.buttons & ACTION.sprint ? ACTION.breath : 0);
      input = { ...input, buttons: (input.buttons & ~suppressed) | evade };
      this.utility(player, input);
      const previous = player.motion;
      const grounded = previous.mode === 'ground';
      player.motion = move(player.motion, input, player.scale, STEP, player.palette,
        { tick: this.tick, carried: Boolean(player.carried), gone: this.ecosystem.gone,
          flatten: plant => this.ecosystem.flatten(plant, this.time),
          wing: severity(player.injuries), chill: (player.injuries?.chill ?? 0) > this.time ? .14 : 0 });
      this.terrainImpact(player, previous);
      if (player.carried) {
        const item = this.food.get(player.carried);
        if (item) {
          const dir = heading(player.motion.yaw, player.motion.pitch);
          item.x = player.motion.x + dir.x * player.scale * 2.1;
          item.y = player.motion.y + (2.1 + dir.y * 2.1) * player.scale;
          item.z = player.motion.z + dir.z * player.scale * 2.1;
        }
      }
      if (this.tick % 15 === 0 && player.motion.mode === 'ground' && Math.hypot(player.motion.vx, player.motion.vz) > 2)
        this.ecosystem.mark(player.id, player.motion, player.motion.yaw, player.scale, this.time);
      if (player.brain && grounded && player.motion.mode !== 'ground') this.stats.botTakeoffs++;
      player.ack = input.seq;
      intents.set(player, input);
    }
    for (const [id, food] of this.food) if (food.expires <= this.time) this.food.delete(id);
    const actors = [...this.players.values(), ...this.effigies, ...this.animals.values()];
    for (const actor of actors) {
      actor.hit = Math.max(0, actor.hit - STEP * 2.8);
      if (actor.kind === 'effigy' && actor.health === 0 && this.time >= actor.resetsAt) actor.health = C.dummyHealth;
    }
    const living = new LocalIndex(actors, actor => actor.motion);
    const sky = skyAt(this.tick);
    for (const slot of this.ranges) {
      const animal = this.animals.get(slot.id);
      if (!animal || animal.health <= 0) continue;
      const nearby = living.nearby(animal.motion, WILDLIFE[slot.kind].notice + 2);
      const victim = wildlifeMotion(animal, slot, sky, nearby, this.ecosystem.gone,
        this.ecosystem.heard(animal.motion, this.time, animal.id));
      if (this.tick % 15 === slot.id % 15 && animal.motion.mode === 'ground' && Math.hypot(animal.motion.vx, animal.motion.vz) > 2)
        this.ecosystem.mark(animal.id, animal.motion, animal.motion.yaw, animal.scale, this.time);
      if (victim && this.time >= animal.biteAt + 1.14) {
        animal.biteAt = this.time;
        this.damage(victim, animal.kind === 'wolf' ? 15 : animal.kind === 'drake' || animal.kind === 'wyvern' ? 22 : 18, animal);
      }
    }
    this.creatureImpacts(before, new LocalIndex(actors, actor => actor.motion));
    for (const [player, input] of intents) if (player.health > 0) this.strikes(player, input, actors);
    for (const [player, input] of intents) if (player.health > 0) this.breathing(player, input, actors);
    for (const slot of this.ranges) {
      const animal = this.animals.get(slot.id);
      if (animal && animal.health <= 0) {
        this.carcass(animal, WILDLIFE[slot.kind].nutrition, slot.kind);
        this.animals.delete(slot.id);
        this.wildlifeDeaths++;
        slot.nextAt = this.time + WILDLIFE[slot.kind].respawn * (this.population ? AI.wildlifeRespawnFactor : 1);
      }
    }
    for (const [player, input] of intents) {
      if (player.health > 0) this.survive(player, input);
      const p = player.motion;
      if (player.health > 0 && Math.hypot(p.x - LAVA.x, p.z - LAVA.z) < LAVA.radius
        && p.y - terrainHeight(p.x, p.z) < 3.7) {
        player.health = Math.max(0, player.health - ENV.volcanicDamage * STEP);
        player.rest = false;
        player.combatAt = this.time;
        if (!player.health) {
          player.cause = 'hazard';
          player.lastHitBy = LAVA.name;
        }
      }
      if (player.health > 0) continue;
      this.drop(player);
      const { kg, stage } = growth(player.nutrition);
      const { x, z } = player.motion;
      defeats.push({ id: player.id, lookout: { x, z, y: terrainHeight(x, z) }, recap: { cause: player.cause, by: player.lastHitBy, seconds: this.time - player.bornAt,
        kg, stage, peakRank: player.peakRank, kills: player.kills } });
      this.carcass(player, player.nutrition * NEEDS.dragonNutritionFraction, 'dragon');
      this.players.delete(player.id);
      this.recentHits.delete(player.id);
      if (player.brain) this.stats.botDeaths++;
    }
    for (const effigy of this.effigies) {
      if (effigy.health <= 0 && effigy.resetsAt <= this.time) effigy.resetsAt = this.time + C.dummyReset;
    }
    this.rank().forEach(({ id }, i) => {
      const player = this.players.get(id)!;
      player.peakRank = Math.min(player.peakRank, i + 1);
    });
    if (this.tick % NETWORK.tickHz === 0) {
      for (const [id, hits] of this.recentHits) if (this.tick - (hits.at(-1)?.tick ?? 0) > NETWORK.tickHz) this.recentHits.delete(id);
      this.replenish();
      this.ecosystem.refresh(this.time, this.food, tree =>
        [...this.players.values(), ...this.animals.values()].some(actor =>
          Math.hypot(tree.x - actor.motion.x, tree.z - actor.motion.z) < tree.radius + actor.scale + .6
          && Math.abs(tree.y - actor.motion.y) < tree.height + 2));
    }
    if (this.population && this.tick % AI.spawnIntervalTicks === 0 && this.players.size < this.capacity) this.spawnBot();
    return defeats;
  }

  ecologyMetrics() {
    const species: Partial<Record<Wildlife, number>> = {};
    for (const animal of this.animals.values()) {
      if (animal.kind === 'dragon' || animal.kind === 'effigy') continue;
      species[animal.kind] = (species[animal.kind] ?? 0) + 1;
    }
    let carcasses = 0, forage = 0, nutrition = 0;
    for (const food of this.food.values()) {
      if (food.kind === 'forage') forage++;
      else carcasses++;
      nutrition += food.amount;
    }
    return { wildlife: this.animals.size, carcasses, ecology: { species, forage, nutrition: Math.round(nutrition * 100) / 100,
      habitatSlots: this.ranges.length, wildlifeBirths: this.wildlifeBirths, wildlifeDeaths: this.wildlifeDeaths, ...this.ecosystem.counts } };
  }

  snapshot(id: string) {
    const player = this.players.get(id);
    if (!player) return null;
    const { kg, stage, nextStage, progress } = growth(player.nutrition);
    const context = this.interaction(player);
    const targets = [...this.players.values(), ...this.effigies, ...this.animals.values()];
    const evasive = evading(player.motion, this.tick);
    const combatAvailable = this.canAttack(player);
    const eye = { ...player.motion, y: player.motion.y + player.scale * 1.75 };
    const committed = player.strikeAt >= 0 && this.tick - player.strikeAt <= 2;
    const strike = committed ? player.strike ?? 'bite' : player.input.buttons & ACTION.tail ? 'tail'
      : player.input.buttons & ACTION.buffet ? 'buffet' : diveReady(player.motion) ? 'dive' : 'bite';
    const tuning = strikeTuning(strike);
    const biteRecovery = clamp((this.time - player.biteAt) / strikeTuning(player.strike ?? 'bite').cooldown, 0, 1);
    const biteReady = combatAvailable && player.motion.stamina >= tuning.cost && biteRecovery === 1;
    const biteState = biteReady ? 'ready' : player.strikeAt > this.tick ? 'windup'
      : this.tick - player.strikeAt < 3 ? 'snap' : 'recovery';
    const breathReady = combatAvailable && !player.overheated && !(player.input.buttons & ACTION.sprint)
      && this.time >= (player.breathLockUntil ?? 0) && player.breathEnergy >= C.breathDrain * SPECIES[player.palette].cost * STEP;
    const ray = attackRay(player, player.input, false, this.ecosystem.gone);
    const range = breathRange(player.scale, player.palette);
    const breath = aimGuide(player, targets, ray, 'breath', combatAvailable ? range : 0, this.ecosystem.gone);
    const bite = aimGuide(player, targets, this.strikeRay(player, player.input, strike, committed),
      strike, combatAvailable ? tuning.range * player.scale : 0, this.ecosystem.gone);
    const danger = this.threats.get(id);
    const threat = danger ? { state: danger.state, bearing: Math.atan2(danger.origin.x - player.motion.x, player.motion.z - danger.origin.z) } : undefined;
    const evade = { active: evasive, ready: evadeReady(player.motion, this.tick, player.scale, Boolean(player.carried), this.ecosystem.gone),
      recharge: clamp(1 - ((player.motion.evadeReadyAt ?? this.tick) - this.tick) / EVASION.cooldown, 0, 1) };
    const own: Own = { id, motion: player.motion, scale: player.scale, ack: player.ack, health: player.health,
      healthMax: player.healthMax, breathEnergy: player.breathEnergy, hunger: player.hunger, hydration: player.hydration,
      nutrition: player.nutrition, kg, stage, nextStage, progress,
      resting: Boolean(player.rest), carrying: Boolean(player.carried), thermal: liftAt(player.motion, this.tick),
      shelter: shelterAt(player.motion, player.scale, this.ecosystem.gone),
      scent: this.time - (player.scentAt ?? -Infinity) < ENV.scentSeconds ? player.senses ?? [] : [],
      injuries: injuryDisplay(player.injuries, this.time), drinking: Boolean(player.drinking), feeding: player.feeding,
      fight: { breath, bite, strike, breathReady, evade, threat, hits: (this.recentHits.get(id) ?? []).filter(hit => this.tick - hit.tick < 9), lastHit: player.lastHit, damageDone: { ...player.damageDone },
        biteReady, biteState, biteRecovery },
      interaction: context?.kind === 'feed' ? { kind: 'feed', name: context.name, at: context.at, id: context.food.id,
        amount: context.food.amount, initial: context.food.initial } : context };
    const near = (x: number, z: number) => Math.hypot(x - player.motion.x, z - player.motion.z) <= NETWORK.interestMeters;
    const actors = [...this.players.values(), ...this.effigies, ...this.animals.values()]
      .filter(a => near(a.motion.x, a.motion.z))
      .map(a => {
        const life = this.players.get(a.id);
        const body = { ...a.motion, y: a.motion.y + a.scale * (a.kind === 'dragon' ? 1.44 : 1.35) };
        const hp = Math.hypot(a.motion.x - eye.x, a.motion.z - eye.z) < 125
          && lineClear(eye, body, .06, true, this.ecosystem.gone) ? Math.round(a.health / a.healthMax * 255) / 255 : undefined;
        const activeStrike = life?.strike && this.time - life.biteAt < .58 ? life.strike : undefined;
        return { ...serialize(a, this.time, life?.feeding ?? false), hp, cosmetic: life?.cosmetic,
          breathCharging: Boolean(!a.breath && life?.breathCharge),
          evading: life ? evading(life.motion, this.tick) : undefined,
          breathOrigin: a.breath || life?.breathCharge ? a.breathOrigin : undefined,
          breathDirection: a.breath || life?.breathCharge ? a.breathDirection : undefined,
          injuries: hp !== undefined && life ? injuryDisplay(life.injuries, this.time) : undefined, strike: activeStrike,
          drinking: Boolean(life?.drinking), resting: Boolean(life?.rest), carrying: Boolean(life?.carried) };
      });
    const food = [...this.food.values()].filter(f => near(f.x, f.z)).map(({ expires: _expires, ...f }) => f);
    return { type: 'snapshot' as const, tick: this.tick, own, actors, players: this.humanCount, bots: this.players.size - this.humanCount, island: this.ecosystem.view(id, player.motion, this.tick), food, ranks: this.rank() };
  }
}

