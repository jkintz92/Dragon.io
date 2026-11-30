import { ENV, NESTS, skyAt, thermalLift, weatherLift } from '../../../../packages/shared/src/environment.ts';
import { NETWORK, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import { LAKES, REGIONS } from '../../../../packages/shared/src/survival.ts';
import type { Food, Greenery, IslandView, Roar, ScentBlip, Track } from '../../../../packages/shared/src/protocol.ts';
import { angleDelta, blocked, clamp, dryLand, freshwater, heading, hiddenAt, lineClear, obstacles, obstaclesNear, randomFrom, terrainHeight, waterLevel } from '../../../../packages/shared/src/world.ts';
import type { Obstacle, Point } from '../../../../packages/shared/src/world.ts';

interface FloraState { damage: number; touchedAt: number; destroyedAt: number | null }
interface Signal extends Point { at: number }
interface RoarSignal extends Signal { id: number; source: string; scale: number }
interface Print extends Signal { source: string; yaw: number; weight: number }
export interface IslandLifeState { flora: [number, FloraState][]; forage: [string, number][] }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const forageRefill = 95;

const patches = (() => {
  const result: Food[] = [];
  const random = randomFrom(WORLD_SEED ^ 917384);
  for (const region of Object.values(REGIONS)) {
    for (let i = 0; i < 6; i++) {
      const angle = random() * Math.PI * 2;
      const d = 13 + random() * Math.max(25, region.radius);
      const x = region.x + Math.sin(angle) * d, z = region.z + Math.cos(angle) * d;
      const y = terrainHeight(x, z);
      if (!dryLand(x, z, y) || blocked(x, y + .1, z, .7, .6)) continue;
      const amount = 4.6 + Math.round(random() * 2);
      result.push({ id: 'forage-' + result.length, name: 'Wild forage', kind: 'forage', palette: 'jade',
        x, y, z, scale: .34, amount, initial: amount });
    }
  }
  return result;
})();

export class IslandLife {
  readonly gone = new Set<number>();
  private readonly flora = new Map<number, FloraState>();
  private readonly forage = new Map<string, number>();
  private readonly prints: Print[] = [];
  private readonly roars: RoarSignal[] = [];
  private nextRoar = 1;
  readonly counts = { forageRefills: 0, fallenTrees: 0, regeneratedTrees: 0, tracks: 0, roars: 0, scentPulses: 0 };

  exportState(): IslandLifeState { return { flora: [...this.flora], forage: [...this.forage] }; }

  restore(state: IslandLifeState) {
    for (const [id, value] of state.flora) {
      if (!byId.has(id)) continue;
      this.flora.set(id, value);
      if (value.destroyedAt !== null) this.gone.add(id);
    }
    for (const [id, time] of state.forage) this.forage.set(id, time);
  }

  refresh(time: number, food: Map<string, Food & { expires: number }>, occupied: (obstacle: Obstacle) => boolean) {
    for (const patch of patches) {
      if (food.has(patch.id) || (this.forage.get(patch.id) ?? 0) > time) continue;
      food.set(patch.id, { ...patch, expires: 9e12 });
      this.forage.delete(patch.id);
      this.counts.forageRefills++;
    }
    for (const [id, state] of this.flora) {
      if (state.destroyedAt === null) {
        if (time - (state.touchedAt ?? 0) >= ENV.scorchFade) this.flora.delete(id);
        continue;
      }
      if (time - state.destroyedAt < ENV.vegetationRegrow) continue;
      const obstacle = byId.get(id);
      if (obstacle && occupied(obstacle)) continue;
      this.gone.delete(id);
      this.flora.delete(id);
      this.counts.regeneratedTrees++;
    }
  }

  consumed(food: Food, now: number) {
    if (food.kind === 'forage') this.forage.set(food.id, now + forageRefill);
  }

  scorch(origin: Point, direction: Point, range: number, time: number, damage: number) {
    if (range <= 0) return;
    const middle = { x: origin.x + direction.x * range * .5, z: origin.z + direction.z * range * .5 };
    for (const tree of obstaclesNear(middle.x, middle.z, range * .64 + 1)) {
      if (tree.kind === 'rock' || this.gone.has(tree.id)) continue;
      const dx = tree.x - origin.x, dz = tree.z - origin.z;
      const along = dx * direction.x + dz * direction.z;
      if (along < 0 || along > range + tree.radius) continue;
      const cross = Math.abs(dx * direction.z - dz * direction.x);
      if (cross > tree.radius + .15 * along) continue;
      const y = origin.y + direction.y * along;
      if (y < tree.y - .25 || y > tree.y + tree.height + .35) continue;
      const factor = clamp((along - tree.radius - 1) / Math.max(.1, along), 0, .96);
      const before = { x: origin.x + dx * factor, y: origin.y + (y - origin.y) * factor, z: origin.z + dz * factor };
      if (lineClear(origin, before, .06, false, this.gone)) this.damage(tree, damage, time);
    }
  }

  strikeVegetation(position: Point, yaw: number, scale: number, time: number) {
    const forward = heading(yaw);
    for (const plant of obstaclesNear(position.x, position.z, 2 + scale * 1.3)) {
      if (plant.kind === 'rock' || this.gone.has(plant.id) || Math.abs(plant.y - position.y) > 2.6) continue;
      const dx = plant.x - position.x, dz = plant.z - position.z;
      if (dx * forward.x + dz * forward.z < -.1 || Math.hypot(dx, dz) > plant.radius + scale * .96 + 1.1) continue;
      if (scale >= Math.max(2.1, plant.size * .55)) this.damage(plant, scale * 1.85, time);
    }
  }

  private damage(tree: Obstacle, amount: number, time: number) {
    const state = this.flora.get(tree.id) ?? { damage: 0, touchedAt: time, destroyedAt: null };
    state.damage += amount;
    state.touchedAt = time;
    if (state.damage >= ENV.vegetationHealth * (tree.kind === 'brush' ? .46 : .74 + tree.size * .09)) {
      state.destroyedAt = time;
      this.gone.add(tree.id);
      this.counts.fallenTrees++;
    }
    this.flora.set(tree.id, state);
  }

  mark(id: string, p: Point, yaw: number, scale: number, time: number) {
    const last = this.prints.findLast(print => print.source === id);
    if (last && (time - last.at < ENV.printInterval || distance(last, p) < 1.9)) return;
    const x = Math.round(p.x * 2) / 2, z = Math.round(p.z * 2) / 2;
    this.prints.push({ x, y: terrainHeight(x, z), z, at: time, source: id,
      yaw: Math.round(yaw / (Math.PI / 8)) * Math.PI / 8, weight: Math.min(3, scale) });
    if (this.prints.length > ENV.maxPrints) this.prints.shift();
    this.counts.tracks++;
  }

  roar(id: string, p: Point, scale: number, time: number) {
    this.roars.push({ ...p, id: this.nextRoar++, source: id, at: time, scale });
    if (this.roars.length > ENV.maxRoars) this.roars.shift();
    this.counts.roars++;
  }

  heard(position: Point, time: number, ignore: string) {
    return this.roars.findLast(signal => signal.source !== ignore && time - signal.at < ENV.roarSeconds
      && Math.abs(signal.y - position.y) < 31 && distance(position, signal) < roarDistance(signal.scale) * .78);
  }

  scent(origin: Point, live: Iterable<Point>, remains: Iterable<Food>): ScentBlip[] {
    this.counts.scentPulses++;
    const options: [ScentBlip['kind'], Iterable<Point>][] = [
      ['prey', live],
      ['food', Array.from(remains).filter(f => f.amount > 0 && !f.carrier && f.kind !== 'forage')],
      ['water', [...LAKES.map(l => ({ x: l.x, y: l.level, z: l.z })), ...this.nearWater(origin)]]
    ];
    const result: ScentBlip[] = [];
    for (const [kind, points] of options) {
      let best: Point | undefined, closest: number = ENV.scentsRange;
      for (const p of points) {
        const d = distance(origin, p);
        if (Math.abs(p.y - origin.y) > 42 || d > closest || d < 2) continue;
        best = p;
        closest = d;
      }
      if (!best) continue;
      const angle = angleDelta(0, Math.atan2(best.x - origin.x, origin.z - best.z));
      result.push({ kind, octant: (Math.round(angle / (Math.PI / 4)) + 8) % 8, strong: closest < 32 });
    }
    return result;
  }

  private nearWater(origin: Point) {
    const samples: Point[] = [];
    for (const radius of [12, 32, 56, 80]) {
      for (let direction = 0; direction < 12; direction++) {
        const vector = heading(direction * Math.PI / 6);
        const site = freshwater(origin.x + vector.x * radius, origin.z + vector.z * radius);
        if (site) samples.push({ x: site.x, y: site.level, z: site.z });
      }
    }
    return samples;
  }

  view(id: string, position: Point, tick: number): IslandView {
    const time = tick / NETWORK.tickHz;
    while (this.prints[0] && time - this.prints[0].at > ENV.printSeconds) this.prints.shift();
    while (this.roars[0] && time - this.roars[0].at > ENV.roarSeconds) this.roars.shift();
    const tracks: Track[] = this.prints.filter(p => p.source !== id && distance(p, position) <= ENV.printRadius
      && Math.abs(p.y - position.y) < 11 && lineClear({ ...position, y: position.y + 1.38 }, { ...p, y: p.y + .16 }, .04, false, this.gone))
      .slice(-36).map(({ x, y, z, yaw, weight, at }) => ({ x, y, z, yaw, weight, age: time - at }));
    const roars: Roar[] = this.roars.filter(p => distance(p, position) < roarDistance(p.scale) && Math.abs(p.y - position.y) < 40)
      .map(({ x, y, z, id: eventId, at, scale }) => ({
        x: Math.round(x / 3) * 3, y: Math.round(y / 3) * 3, z: Math.round(z / 3) * 3,
        id: eventId, scale, age: time - at
      }));
    const vegetation: Greenery[] = [];
    for (const [id, state] of this.flora) {
      const plant = byId.get(id);
      if (!plant || distance(plant, position) > NETWORK.interestMeters) continue;
      vegetation.push({ id, phase: state.destroyedAt === null ? 'scorched'
        : time - state.destroyedAt > ENV.vegetationRegrow * .72 ? 'sprout' : 'fallen' });
    }
    return { sky: skyAt(tick), weatherTick: tick, tracks, roars, vegetation };
  }
}

const byId = new Map(obstacles.map(o => [o.id, o]));
export function shelterAt(p: Point, scale: number, gone?: ReadonlySet<number>) {
  const nest = NESTS.find(s => Math.hypot(s.x - p.x, s.z - p.z) < s.radius && Math.abs(p.y - terrainHeight(s.x, s.z)) < 4);
  return nest?.name ?? (hiddenAt(p.x, p.y, p.z, scale, gone) ? 'Cover' : null);
}
const roarDistance = (scale: number) => ENV.roarRadius * clamp(.6 + scale * .22, .8, 1.45);
export function liftAt(p: Point, tick: number) {
  return thermalLift(p.x, p.z, p.y - Math.max(terrainHeight(p.x, p.z), waterLevel(p.x, p.z))) * weatherLift(skyAt(tick));
}
