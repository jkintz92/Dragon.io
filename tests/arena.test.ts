import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTION, neutral, parseClient } from '../packages/shared/src/protocol.ts';
import { move, onGround } from '../packages/shared/src/movement.ts';
import { SPECIES } from '../packages/shared/src/survival.ts';
import { COMBAT, ISLAND, MOTION } from '../packages/shared/src/tuning.ts';
import { blocked, obstacles, terrainHeight, terrainSlope } from '../packages/shared/src/world.ts';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { attackContacts } from '../apps/server/src/simulation/combat.ts';

test('ground sprint, takeoff, glide, landing and speed-limit safeguards', () => {
  let s = onGround(1, 90);
  const input = neutral();
  for (let i = 0; i < 20; i++) s = move(s, { ...input, forward: 1, buttons: ACTION.sprint }, 1);
  assert(s.z < 82);
  assert(s.stamina < MOTION.staminaMax);
  assert.equal(s.y, terrainHeight(s.x, s.z));
  s = move(s, { ...input, pitch: .4, buttons: ACTION.flight }, 1);
  assert.equal(s.mode, 'flight');
  for (let i = 0; i < 28; i++) s = move(s, { ...input, pitch: .5, forward: 1 }, 1);
  const altitude = s.y;
  assert(altitude - terrainHeight(s.x, s.z) > 5);
  s.stamina = 0;
  for (let i = 0; i < 30; i++) s = move(s, input, 1);
  assert.equal(s.mode, 'glide');
  assert(s.vy < -1);
  assert(s.y < altitude + 3);
  assert(s.stamina === 0);
  s = move(s, { ...input, buttons: ACTION.flight }, 1);
  assert.equal(s.mode, 'landing');
  for (let i = 0; i < 120 && s.mode !== 'ground'; i++) s = move(s, input, 1);
  assert.equal(s.mode, 'ground');
  assert.equal(s.y, terrainHeight(s.x, s.z));
});

test('coast and static collider prevent ground penetration', () => {
  let coast = onGround(1, 195, Math.PI);
  const south = { ...neutral(Math.PI), forward: 1, buttons: ACTION.sprint };
  for (let i = 0; i < 200; i++) {
    coast = move(coast, south, 1);
    assert(coast.y >= ISLAND.shoreFloor);
  }
  const tree = obstacles.find(o => o.kind === 'pine' && terrainSlope(o.x, o.z) < .2)!;
  let s = onGround(tree.x, tree.z + tree.radius + 2);
  for (let i = 0; i < 50; i++) s = move(s, { ...neutral(), forward: 1 }, 1);
  assert(s.z - tree.z >= tree.radius + MOTION.bodyRadius - .002);
  const approach = { ...onGround(tree.x, tree.z + .4), y: tree.y + tree.height + .3, vy: -6, mode: 'landing' as const };
  const first = move(approach, neutral(), 1);
  assert(first.y >= tree.y + tree.height);
  assert.equal(first.mode, 'landing');
  let landing = first;
  for (let i = 0; i < 100; i++) {
    landing = move(landing, neutral(), 1);
    assert(!blocked(landing.x, landing.y + .12, landing.z, MOTION.bodyRadius, 1.35));
  }
  assert.equal(landing.mode, 'ground');
});

const at = (x: number, z: number) => ({ motion: onGround(x, z), health: 100, scale: 1 });

test('combat tests range, facing, height and terrain occlusion', () => {
  const a = at(1, 90), near = at(1, 84), far = at(1, 69), veryFar = at(1, 60), behind = at(1, 94);
  const above = at(1, 83);
  above.motion.y += 27;
  assert.deepEqual(attackContacts(a, neutral(), [far, near, above, behind, veryFar, a], false), [near, far]);
  assert.deepEqual(attackContacts(a, neutral(), [far, near, behind], true), [near]);

  const ridgeX = -65, ridgeZ = -130;
  const b = at(ridgeX, ridgeZ + 9), hidden = at(ridgeX, ridgeZ - 8);
  const mid = terrainHeight(ridgeX, ridgeZ);
  b.motion.y = hidden.motion.y = mid - 4;
  assert.deepEqual(attackContacts(b, neutral(), [hidden], false), []);
});

test('server stamina, melee cadence, duplicate inputs and breath depletion', () => {
  const arena = new Arena();
  assert(arena.join('a', 'Ember', 'ember'));
  assert(arena.join('b', 'Jade', 'jade'));
  assert(!arena.join('a', 'Duplicate', 'ash'));
  arena.players.get('b')!.motion = onGround(1, 84);
  const melee = { ...neutral(0, 0, 1), buttons: ACTION.melee };
  assert(arena.setInput('a', melee));
  assert(!arena.setInput('a', melee));
  for (let i = 0; i < 14; i++) arena.step();
  assert.equal(arena.snapshot('a')!.own.fight.damageDone.bite, COMBAT.meleeDamage * SPECIES.ember.bite);
  const afterFirstHit = arena.players.get('b')!.health;
  assert(afterFirstHit < 100 * SPECIES.jade.health);
  let overheated = false;
  for (let i = 2; i < 102; i++) {
    arena.setInput('a', { ...neutral(Math.PI, 0, i), buttons: ACTION.breath });
    arena.step();
    overheated ||= arena.players.get('a')!.overheated;
  }
  assert(overheated);
  assert(arena.players.get('a')!.breathEnergy < 100);
  assert.equal(arena.snapshot('a')!.own.fight.damageDone.bite, COMBAT.meleeDamage * SPECIES.ember.bite);
  assert(arena.players.get('b')!.health < afterFirstHit && arena.players.get('b')!.health > afterFirstHit - 9);
});

test('strict protocol rejects unknown fields and invalid values', () => {
  const input = { type: 'input', ...neutral(0, 0, 1) };
  assert(parseClient(input));
  for (const bad of [null, [], { ...input, yaw: Infinity }, { ...input, seq: 0 }, { ...input, buttons: 4096 },
    { ...input, x: 9000 }, { ...input, health: 10000 }, { ...input, mass: 10000 }, { ...input, damage: 10000 }]) {
    assert.equal(parseClient(bad), null);
  }
});

