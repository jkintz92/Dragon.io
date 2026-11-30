import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { safeGround, shoreWater } from '../apps/server/src/simulation/ecology.ts';
import { ACTION, neutral, parseClient } from '../packages/shared/src/protocol.ts';
import { onGround, STEP } from '../packages/shared/src/movement.ts';
import { growth, GROWTH, LAKES, NEEDS, REGION_IDS, REGIONS, SPECIES, STAGES, WILDLIFE } from '../packages/shared/src/survival.ts';
import { PALETTES, VERSION } from '../packages/shared/src/tuning.ts';
import { dryLand, terrainHeight } from '../packages/shared/src/world.ts';

function input(arena: Arena, id: string, buttons: number, yaw = 0, pitch = 0) {
  const seq = (arena.players.get(id)?.input.seq ?? 0) + 1;
  assert(arena.setInput(id, { ...neutral(yaw, pitch, seq), buttons }));
}

function forageNear(arena: Arena, id: string, food: string) {
  const item = arena.food.get(food)!;
  arena.players.get(id)!.motion = onGround(item.x, item.z + 1);
}

test('all five species and six broad regions admit legal hatchlings and reject invalid requests', () => {
  const world = new Arena();
  for (const [i, region] of REGION_IDS.entries()) {
    const palette = PALETTES[i % PALETTES.length];
    const request = { type: 'join', version: VERSION, name: 'Dragon', palette, region };
    assert(parseClient(request));
    assert(!parseClient({ ...request, region: 'unknown' }));
    assert(!parseClient({ ...request, x: 750 }));
    const id = String(i);
    const admitted = world.join(id, 'Dragon', palette, region);
    assert.equal(admitted, region);
    const life = world.players.get(id)!;
    assert(safeGround(life.motion.x, life.motion.z, life.scale));
    assert(Math.hypot(life.motion.x - REGIONS[region].x, life.motion.z - REGIONS[region].z) <= REGIONS[region].radius);
    assert.equal(life.healthMax, 100 * SPECIES[palette].health);
    assert.equal(world.snapshot(id)?.own.kg, GROWTH.hatchKg);
  }
  assert.deepEqual(new Set([...world.animals.values()].map(a => a.kind)), new Set(Object.keys(WILDLIFE)));
  const inCombat = world.players.get('0')!;
  inCombat.combatAt = 0;
  assert(world.join('late', 'Late', 'frost', 'coast'));
  const late = world.players.get('late')!;
  assert(Math.hypot(late.motion.x - inCombat.motion.x, late.motion.z - inCombat.motion.z) >= NEEDS.spawnCombatClearance);
});

test('a true kill creates one finite carcass and two simultaneous feeders conserve its remaining budget', () => {
  const world = new Arena();
  world.join('a', 'First', 'ember');
  world.join('b', 'Second', 'jade');
  const rabbit = world.animals.get(-1)!;
  const spot = rabbit.motion;
  world.players.get('a')!.motion = onGround(spot.x, spot.z + 5);
  for (let i = 0; i < 56 && !world.food.has('remains:' + rabbit.id); i++) {
    const a = world.players.get('a')!;
    const x = rabbit.motion.x - a.motion.x, z = rabbit.motion.z - a.motion.z;
    input(world, 'a', ACTION.breath, Math.atan2(x, -z), -.25);
    world.step();
  }
  const id = 'remains:' + rabbit.id;
  assert(world.food.has(id), 'breath killed the real rabbit');
  assert.equal(world.players.get('a')!.kills, 1);
  assert.equal(world.snapshot('a')!.own.nutrition, 0, 'killing grants no growth');
  assert.equal(world.food.get(id)!.initial, WILDLIFE.rabbit.nutrition);
  forageNear(world, 'a', id);
  forageNear(world, 'b', id);
  const a = world.players.get('a')!, b = world.players.get('b')!;
  a.health = 51;
  a.hunger = NEEDS.reserve;
  b.hunger = 41;
  for (let i = 0; i < 45; i++) {
    input(world, 'a', ACTION.interact);
    input(world, 'b', ACTION.interact);
    world.step();
  }
  assert.equal(world.food.has(id), false);
  assert(Math.abs(a.nutrition + b.nutrition - WILDLIFE.rabbit.nutrition) < 1e-7);
  assert(a.nutrition > 0 && b.nutrition > 0);
  assert(a.hunger > 99 && b.hunger > 41);
  assert(Math.abs(a.health / a.healthMax - .51) < .001);
  assert(a.scale > GROWTH.hatchScale && a.scale === growth(a.nutrition).scale);
  assert.deepEqual(world.snapshot('a')!.ranks, world.snapshot('b')!.ranks);
  const earned = a.nutrition;
  for (let i = 0; i < 40; i++) world.step();
  assert.equal(a.nutrition, earned);
});

test('shore drinking, regeneration and depletion produce the right recap and one corpse', () => {
  const world = new Arena();
  const lake = LAKES[0];
  let bank: [number, number] | undefined;
  for (let x = lake.x - 17; x <= lake.x + 17 && !bank; x++) for (let z = lake.z - 17; z <= lake.z + 17; z++) {
    if (safeGround(x, z, 1) && shoreWater({ x, z, y: terrainHeight(x, z) })) { bank = [x, z]; break; }
  }
  assert(bank);
  assert(!dryLand(lake.x, lake.z));
  assert(!shoreWater({ x: 0, z: 280, y: 0 }));
  world.join('a', 'First', 'ash');
  const life = world.players.get('a')!;
  life.motion = onGround(...bank);
  life.hunger = 75;
  life.hydration = 48;
  life.health = 70;
  for (let i = 0; i < 40; i++) { input(world, 'a', ACTION.interact); world.step(); }
  assert(life.health > 70);
  assert(life.hydration > 99);
  assert.equal(life.nutrition, 0);
  for (const [id, depleted, cause] of [['a', 'hydration', 'dehydration'], ['b', 'hunger', 'starvation']] as const) {
    if (id === 'b') world.join('b', 'Second', 'frost');
    const current = world.players.get(id)!;
    current[depleted] = 0;
    current.health = .1;
    input(world, id, 0);
    const outcome = world.step();
    assert.equal(outcome[0]?.recap.cause, cause);
    assert.equal(outcome[0].recap.kg, GROWTH.hatchKg);
    assert.equal(world.players.has(id), false);
    assert.equal(world.food.get('remains:' + id)?.amount, 0);
    assert.equal(world.step().length, 0);
  }
  world.join('c', 'Reborn', 'ash', 'valley');
  assert.equal(world.snapshot('c')!.own.hydration, NEEDS.initialHydration);
  assert.equal(world.snapshot('c')!.own.stage, 'Hatchling');
  assert.equal(world.snapshot('c')!.own.health, world.snapshot('c')!.own.healthMax);
});

test('growth stages are continuous, sublinear, and progress beyond elder', () => {
  for (const stage of STAGES) {
    const threshold = GROWTH.nutritionK * (stage.ratio ** (1 / GROWTH.exponent) - 1);
    const above = growth(threshold + .001);
    assert.equal(above.stage, stage.name);
    assert(Math.abs(above.scale - GROWTH.hatchScale * Math.cbrt(stage.ratio)) < .001);
  }
  assert(growth(5001).kg > growth(5000).kg);
  assert(growth(5001).kg - growth(5000).kg < growth(1).kg - growth(0).kg);
});

test('corpse decay and population replacement preserve a finite budget', () => {
  const world = new Arena();
  const count = world.animals.size;
  const first = world.animals.get(-1)!;
  first.health = 0;
  world.step();
  assert(world.food.has('remains:' + first.id));
  assert.equal(world.animals.size, count - 1);
  for (let i = 0; i <= NEEDS.carcassSeconds / STEP + 20; i++) world.step();
  assert(!world.food.has('remains:' + first.id));
  assert(world.animals.size > count * .65);
  assert(world.animals.size <= count);
  assert.notEqual(world.animals.get(-1)!.id, first.id);
});


test('wider hatch spacing preserves an arena of fifty stationary guests', () => {
  const arena = new Arena(50);
  const regions = new Set();
  for (let i = 0; i < 50; i++) {
    const id = 'hatch-' + i;
    const region = arena.join(id, id, 'ember');
    assert(region, 'no legal hatch site for guest ' + i);
    regions.add(region);
    const at = arena.players.get(id)!.motion;
    for (const [otherId, other] of arena.players) {
      if (otherId !== id) assert(Math.hypot(at.x - other.motion.x, at.z - other.motion.z) >= NEEDS.spawnPlayerSeparation);
    }
  }
  assert(regions.size > 1, 'a crowded requested region falls back to other safe regions');
});
