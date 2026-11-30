import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { IslandLife } from '../apps/server/src/simulation/island-life.ts';
import { ENV, LAVA, SHELTERS, THERMALS, skyAt } from '../packages/shared/src/environment.ts';
import { move, onGround, STEP } from '../packages/shared/src/movement.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { LAKES } from '../packages/shared/src/survival.ts';
import { NETWORK } from '../packages/shared/src/tuning.ts';
import { blocked, dryLand, freshwater, obstacles, terrainHeight } from '../packages/shared/src/world.ts';

test('rivers, size-limited shelter, swimming and updrafts agree with shared collision', () => {
  const river = freshwater(273, 222)!;
  assert.equal(river.name, 'Glasswater');
  assert(!dryLand(273, 222));
  const arch = SHELTERS[0];
  const floor = terrainHeight(arch.x, arch.z);
  assert(!blocked(arch.x, floor + .06, arch.z, .82, 1.35));
  assert(blocked(arch.x + arch.width, floor + .06, arch.z, .82, 1.35));
  assert(blocked(arch.x, floor + .06, arch.z, 2.7, 5));
  assert(blocked(arch.x, arch.base + arch.height, arch.z, .82, 1.35));

  const lake = LAKES[0];
  const yaw = Math.PI / 2;
  let state = onGround(lake.x - lake.radius * 1.35, lake.z, yaw);
  let swam = false;
  for (let tick = 1; tick <= 380; tick++) {
    state = move(state, { ...neutral(yaw), forward: 1 }, 1, STEP, 'ember', { tick });
    if (state.mode === 'swim') swam = true;
    if (swam && state.mode === 'ground') break;
  }
  assert(swam, 'entered deep water by walking');
  assert.equal(state.mode, 'ground', 'exited by swimming toward the opposite bank');
  assert(state.x > lake.x);
  assert(state.stamina < 100);

  const thermal = THERMALS[2];
  const glider = { ...onGround(thermal.x, thermal.z), y: terrainHeight(thermal.x, thermal.z) + 45,
    mode: 'glide' as const, stamina: 53 };
  const intent = { ...neutral(0), buttons: ACTION.glide };
  let warm = glider, cool = { ...glider, x: thermal.x + thermal.radius * 2 };
  for (let i = 0; i < 24; i++) {
    warm = move(warm, intent, 1, STEP, 'ember', { tick: i }) as typeof warm;
    cool = move(cool, intent, 1, STEP, 'ember', { tick: i }) as typeof cool;
  }
  assert(warm.y > glider.y + 3);
  assert(cool.y < glider.y);
  assert(warm.stamina > cool.stamina + 3);
});

test('ecological signals are short-lived and bounded to local observations', () => {
  const life = new IslandLife(), at = { x: 0, z: 83, y: terrainHeight(0, 83) };
  const close = { ...at, x: 9 };
  life.mark('source', at, 0, 2, 1);
  life.mark('source', at, 0, 2, 1.1);
  life.roar('source', close, 2, 1);
  const frame = life.view('observer', at, 2 * NETWORK.tickHz);
  assert.equal(frame.tracks.length, 1);
  assert.equal(frame.roars.length, 1);
  assert(life.heard(at, 2, 'observer'));
  assert(!('source' in frame.tracks[0]));
  const near = life.scent(at, [close], []);
  assert.deepEqual(near.find(blip => blip.kind === 'prey'), { kind: 'prey', octant: 2, strong: true });
  assert(!life.scent(at, [{ ...at, x: 800 }], []).some(blip => blip.kind === 'prey'));
  assert.equal(life.view('far', { ...at, x: 1000 }, 40).roars.length, 0);
  assert.equal(life.view('source', at, 40).tracks.length, 0);
  const expiry = (1 + Math.max(ENV.printSeconds, ENV.roarSeconds) + 1) * NETWORK.tickHz;
  assert.equal(life.view('observer', at, expiry).tracks.length, 0);
  assert.equal(life.view('observer', at, expiry).roars.length, 0);
  assert.notDeepEqual(skyAt(0), skyAt(ENV.weatherSeconds * NETWORK.tickHz));
  assert.equal(skyAt(0).phase.toFixed(2), skyAt(ENV.daySeconds * NETWORK.tickHz).phase.toFixed(2));
});

test('scorched cover loses collision, survives a checkpoint, sprouts and regrows safely', () => {
  const life = new IslandLife();
  const tree = obstacles.find(o => o.kind === 'pine' && Math.abs(o.z - 90) < 35 && Math.abs(o.x) < 35)!;
  assert(tree);
  const origin = { x: tree.x - tree.radius - .9, y: tree.y + 1, z: tree.z };
  const hit = { x: 1, y: 0, z: 0 };
  life.scorch(origin, hit, tree.radius + 3, 1, 2);
  assert.equal(life.view('local', origin, 20).vegetation.find(o => o.id === tree.id)?.phase, 'scorched');
  const healed = new IslandLife();
  healed.restore(life.exportState());
  healed.refresh(1 + ENV.scorchFade, new Map(), () => false);
  assert.equal(healed.view('local', origin, 20).vegetation.length, 0);
  life.scorch(origin, hit, tree.radius + 3, 2, 200);
  assert(life.gone.has(tree.id));
  const restored = new IslandLife();
  restored.restore(JSON.parse(JSON.stringify(life.exportState())));
  assert(blocked(tree.x, tree.y + 1, tree.z, .14));
  assert(!blocked(tree.x, tree.y + 1, tree.z, .14, .14, false, restored.gone));
  const sprouting = Math.ceil((2 + ENV.vegetationRegrow * .85) * NETWORK.tickHz);
  assert.equal(restored.view('local', origin, sprouting).vegetation.find(o => o.id === tree.id)?.phase, 'sprout');
  restored.refresh(2 + ENV.vegetationRegrow, new Map(), item => item.id === tree.id);
  assert(restored.gone.has(tree.id));
  restored.refresh(3 + ENV.vegetationRegrow, new Map(), () => false);
  assert(!restored.gone.has(tree.id));
});

test('an active nest speeds up recovery, while cinder vents deal localized authoritative damage', () => {
  const arena = new Arena();
  assert(arena.join('guest', 'Restful', 'ember'));
  const player = arena.players.get('guest')!;
  const nest = SHELTERS[0];
  player.motion = onGround(nest.x, nest.z);
  player.health = 45;
  for (let i = 0; i <= ENV.autoRestTicks; i++) arena.step();
  const snapshot = arena.snapshot('guest')!;
  assert(snapshot.own.resting);
  assert.equal(snapshot.own.shelter, nest.name);
  assert(snapshot.own.health > 45);
  assert(snapshot.own.fight.bite.range > 0, 'an idle dragon can attack immediately');
  arena.setInput('guest', { ...neutral(.75, .24, 2) });
  arena.step();
  assert(arena.snapshot('guest')?.own.resting, 'the camera can turn while resting');
  player.motion = onGround(LAVA.x + 1, LAVA.z);
  player.health = .1;
  assert.equal(arena.step().find(d => d.id === 'guest')?.recap.cause, 'hazard');
});

test('wildlife and forage stay within habitat and nutrition limits over repeated cycles', () => {
  const arena = new Arena();
  const initial = arena.ecologyMetrics();
  assert(initial.ecology.species.goat && initial.ecology.species.deer && initial.ecology.species.boar
    && initial.ecology.species.drake && initial.ecology.species.wyvern);
  const patch = [...arena.food.values()].find(f => f.kind === 'forage')!;
  arena.ecosystem.consumed(patch, 0);
  arena.food.delete(patch.id);
  for (let i = 0; i < 20 * 140; i++) {
    arena.step();
    assert(arena.animals.size <= initial.ecology.habitatSlots);
  }
  const end = arena.ecologyMetrics();
  assert(arena.food.has(patch.id));
  assert.equal(arena.food.get(patch.id)?.amount, patch.initial);
  assert(end.wildlife > initial.wildlife * .65);
  assert(end.ecology.wildlifeDeaths > 0);
  assert(end.ecology.wildlifeBirths > initial.ecology.wildlifeBirths);
  assert(end.ecology.forage <= initial.ecology.forage);
  for (const item of arena.food.values()) assert(item.amount > 0 && item.amount <= item.initial);
  assert(arena.rank().every(r => !r.id.startsWith('wild-')));
});
