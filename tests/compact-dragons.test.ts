import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { IslandLife } from '../apps/server/src/simulation/island-life.ts';
import { ENV } from '../packages/shared/src/environment.ts';
import { move, onGround, STEP } from '../packages/shared/src/movement.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { GROWTH, growth, WILDLIFE } from '../packages/shared/src/survival.ts';
import { COMBAT } from '../packages/shared/src/tuning.ts';
import { blocked, foliageHeight, obstacles, terrainHeight } from '../packages/shared/src/world.ts';

test('old checkpoints restore compact dragon bodies while preserving mass, health and food budgets', () => {
  const original = new Arena();
  assert(original.join('a', 'Hunter', 'ember'));
  const body = original.players.get('a')!;
  const look = original.snapshot('a')!.own;
  body.scale = 1;
  original.food.set('old-meal', { id: 'old-meal', kind: 'dragon', scale: 4, x: 1, z: 90, y: terrainHeight(1, 90),
    palette: 'ash', name: 'Dragon', amount: 170, initial: 190, expires: 90 });
  const before = structuredClone(original.exportState());
  delete before.hatchScale;
  const restored = new Arena();
  restored.restore(before);
  assert.equal(restored.snapshot('a')!.own.scale, GROWTH.hatchScale);
  assert.equal(restored.snapshot('a')!.own.kg, look.kg);
  assert.equal(restored.snapshot('a')!.own.health, look.health);
  assert.equal(restored.food.get('old-meal')!.scale, 4 * GROWTH.hatchScale);
  assert.equal(restored.food.get('old-meal')!.amount, 170);
});

test('a hatchling eats within bite reach of the surface of a large carcass at 1.5x rate', () => {
  const world = new Arena();
  assert(world.join('a', 'Hunter', 'ember'));
  const dragon = world.players.get('a')!;
  const size = WILDLIFE.cattle.scale;
  const x = 1 + COMBAT.meleeRange * GROWTH.hatchScale + size * 1.08 - .23;
  const food = { id: 'meal', kind: 'cattle', scale: size, x, z: 90, y: terrainHeight(x, 90),
    palette: 'ash', name: 'Cattle', amount: 162, initial: 180, expires: 100 } as const;
  world.food.clear();
  world.food.set(food.id, { ...food });
  dragon.motion = onGround(0, 90);
  assert.equal(world.snapshot('a')!.own.interaction, null);
  dragon.motion = onGround(1, 90);
  const before = world.snapshot('a')!.own.interaction;
  assert.equal(before?.kind, 'feed');
  assert.equal(before.amount, 162);
  assert(world.setInput('a', { ...neutral(0, 0, 1), buttons: ACTION.interact }));
  world.step();
  assert.equal(dragon.nutrition, 7.5 * 1.5 * STEP);
  assert.equal(world.food.get(food.id)!.amount, 162 - dragon.nutrition);
});

test('only tall enough moving dragons flatten plants during a legal step, and plants regrow', () => {
  const life = new IslandLife();
  for (const kind of ['brush', 'pine'] as const) {
    const large = growth(23000).scale;
    const plants = obstacles.filter(plant => plant.kind === kind && Math.abs(plant.x) < 100
      && Math.abs(plant.z - 90) < 100 && foliageHeight(plant) < large * 2.7 - .3);
    const stepToward = (x: number, z: number, radius: number, scale: number) => {
      let motion = onGround(x, z + radius + .82 * scale + .25);
      for (let tick = 1; tick <= 10; tick++) motion = move(motion, { ...neutral(), forward: 1 }, scale, STEP, 'ember',
        { tick, gone: life.gone, flatten: plant => life.flatten(plant, 1) });
      return motion;
    };
    const candidate = plants.find(plant => {
      const { x, z, radius } = plant, motion = stepToward(x, z, radius, large);
      return life.gone.has(plant.id) && motion.z < z + radius + large * .82;
    });
    assert(candidate, 'found a plant flattened while walking');
    life.refresh(ENV.vegetationRegrow + 2, new Map(), () => false);
    assert(!life.gone.has(candidate.id));
    assert(blocked(candidate.x, candidate.y + .06, candidate.z, .1, 1, true));
    stepToward(candidate.x, candidate.z, candidate.radius, GROWTH.hatchScale);
    assert(!life.gone.has(candidate.id), 'hatchlings cannot flatten that plant');
  }
});
