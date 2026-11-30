import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { onGround } from '../packages/shared/src/movement.ts';

test('50-slot island starts with mixed ranks and replaces the smallest safe AI atomically', () => {
  const arena = new Arena(50, true);
  assert.equal(arena.players.size, 50);
  assert.equal(arena.humanCount, 0);
  assert.deepEqual(new Set(arena.rank().map(life => life.stage)), new Set(['Hatchling', 'Juvenile', 'Subadult', 'Adult', 'Elder']));
  const smallest = arena.rank().filter(life => life.kg === 12).sort((a, b) => a.id.localeCompare(b.id))[0];
  assert(arena.join('human-a', 'First', 'ember'));
  assert(!arena.players.has(smallest.id));
  assert.equal(arena.players.size, 50);
  assert.equal([...arena.food.values()].filter(f => f.kind !== 'forage').length, 0);
  assert(arena.join('human-b', 'Second', 'frost', 'valley'));
  assert.equal(arena.humanCount, 2);
  assert.equal(arena.snapshot('human-a')!.bots, 48);
  assert(arena.rank()[0].ai);
  assert.equal(arena.rank().filter(row => row.ai).length, 48);
  arena.players.delete('human-a');
  for (let tick = 0; tick < 40; tick++) arena.step();
  assert.equal(arena.players.size, 50);
  assert.equal(arena.humanCount, 1);
  assert.equal(arena.food.has('remains:human-a'), false);
});

test('no safe AI replacement leaves all existing slots untouched', () => {
  const arena = new Arena(4, true);
  for (const bot of arena.players.values()) bot.combatAt = 0;
  const original = [...arena.players.keys()];
  assert.equal(arena.join('waiting', 'Waiting', 'ash'), false);
  assert.deepEqual([...arena.players.keys()], original);
  assert.equal([...arena.food.values()].filter(f => f.kind !== 'forage').length, 0);
  const humans = new Arena(1);
  assert(humans.join('owner', 'Owner', 'jade'));
  assert.equal(humans.join('extra', 'Extra', 'frost'), false);
});

test('an unattended island produces fighting, food-based growth, drinking, flight and deaths', () => {
  const arena = new Arena(50, true);
  const initialFood = [...arena.players.values()].reduce((sum, life) => sum + life.nutrition, 0);
  for (let tick = 0; tick < 2400; tick++) {
    arena.step();
    assert(arena.players.size <= 50);
  }
  assert(arena.stats.botNutrition > 50);
  assert(arena.stats.botKills > 5);
  assert(arena.stats.botDeaths > 0);
  assert(arena.stats.botTakeoffs > 0);
  assert(arena.stats.botDrinks > 0);
  assert(arena.stats.births > 50);
  assert(initialFood > 0);
  assert(arena.rank()[0]?.ai);
});

test('attack guides distinguish max range, confirmed contacts and cooldown', () => {
  const arena = new Arena(2);
  arena.join('a', 'First', 'ember');
  arena.join('b', 'Second', 'frost');
  arena.players.get('a')!.motion = onGround(1, 90);
  arena.players.get('b')!.motion = onGround(1, 88);
  const initial = arena.snapshot('a')!.own.fight;
  assert(initial.breath.range > initial.bite.range);
  assert(initial.bite.target && initial.biteReady);
  assert.equal(initial.damageDone.bite, 0);
  for (let i = 1; i <= 9; i++) {
    arena.setInput('a', { ...neutral(0, 0, i), buttons: ACTION.melee });
    arena.step();
  }
  const hit = arena.snapshot('a')!.own.fight;
  assert(!hit.biteReady);
  assert(hit.damageDone.bite > 0);
  assert.equal(hit.damageDone.breath, 0);
  assert.equal(hit.lastHit?.target, 'Second');
});
