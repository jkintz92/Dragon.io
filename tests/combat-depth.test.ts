import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { contacts, attackRay, diveReady } from '../apps/server/src/simulation/combat.ts';
import { freshInjuries, injuryDisplay, wound } from '../apps/server/src/simulation/injuries.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { COMBAT, ISLAND } from '../packages/shared/src/tuning.ts';
import { onGround, move, STEP } from '../packages/shared/src/movement.ts';
import { SHELTERS } from '../packages/shared/src/environment.ts';
import { surfaceWater, terrainHeight } from '../packages/shared/src/world.ts';

test('visible health is normalized, impacts are correlated with applied damage, and cover hides health', () => {
  const arena = new Arena();
  assert(arena.join('a', 'Hunter', 'ember'));
  assert(arena.join('b', 'Prey', 'frost'));
  const a = arena.players.get('a')!, b = arena.players.get('b')!;
  a.motion = onGround(1, 90);
  b.motion = onGround(1, 88);
  const fresh = arena.snapshot('a')!;
  assert.equal(fresh.actors.find(actor => actor.id === b.id)?.hp, 1);
  assert.equal(fresh.own.fight.bite.targetId, b.id);
  assert(fresh.own.fight.breath.edge.length > 0);
  arena.setInput(a.id, { ...neutral(0, 0, 1), buttons: ACTION.melee });
  for (let i = 0; i < 6; i++) arena.step();
  const hit = arena.snapshot('a')!;
  assert.equal(hit.own.fight.hits.length, 1);
  assert.equal(hit.own.fight.hits[0].victim, b.id);
  assert.equal(hit.own.fight.hits[0].amount, COMBAT.meleeDamage * 1.05);
  assert(hit.actors.find(actor => actor.id === b.id)!.hp! < 1);
  assert(arena.snapshot('b')?.own.injuries.bleed);
  const shelter = SHELTERS[0];
  const floor = terrainHeight(shelter.x, shelter.z);
  a.motion = { ...onGround(shelter.x - 11, shelter.z, Math.PI / 2), y: floor };
  b.motion = onGround(shelter.x, shelter.z);
  assert.equal(arena.snapshot('a')?.actors.find(actor => actor.id === b.id)?.hp, undefined);
});

test('breath wing zones, bounded elemental status, and gliding with an injured wing', () => {
  const arm = { scale: 1, health: 100, kind: 'dragon', motion: { ...onGround(0, 90), y: 52, mode: 'flight' as const, pitch: 0 } };
  const enemy = { ...arm, motion: { ...arm.motion, x: 2.65, z: 87 } };
  const cone = attackRay(arm, neutral(), false);
  const hit = contacts(arm, [enemy], 'breath', cone, COMBAT.breathRange)[0];
  assert.equal(hit.zone, 'left');
  const state = freshInjuries();
  for (let i = 0; i < 14; i++) wound(state, hit.zone, 'bite', 16, 100, i * .05, { id: 'a', name: 'A', palette: 'ember' });
  assert.equal(state.left, COMBAT.wingLimit);
  assert.equal(state.right, 0);
  assert(injuryDisplay(state, 1).bleed);
  assert(!injuryDisplay(state, 5).bleed);
  wound(state, 'body', 'breath', 1.5, 100, 2, { id: 'a', name: 'A', palette: 'frost' });
  assert(injuryDisplay(state, 2.2).chill > 0);
  assert.equal(injuryDisplay(state, 4).chill, 0);
  const start = { ...arm.motion, y: 70, stamina: 0, vx: 0, vz: -18 };
  const glider = move(start, neutral(.25), 1, STEP, 'ember', { tick: 20, wing: state.left });
  assert.equal(glider.mode, 'glide');
  assert(glider.y > 69 && glider.z < start.z);
  assert(diveReady({ ...arm.motion, vy: -8, pitch: -.50, vz: -24 }));
  assert(!diveReady({ ...arm.motion, vy: -3, pitch: -.50, vz: -24 }));
});

test('tail reaches behind, buffet displaces a smaller target, and fast overlap has a cooldown', () => {
  const arena = new Arena();
  assert(arena.join('a', 'Larger', 'ash'));
  assert(arena.join('b', 'Smaller', 'jade'));
  const a = arena.players.get('a')!, b = arena.players.get('b')!;
  a.motion = onGround(1, 88);
  b.motion = onGround(1, 90);
  arena.setInput(a.id, { ...neutral(0, 0, 1), buttons: ACTION.tail });
  for (let i = 0; i < 9; i++) arena.step();
  assert(a.lastHit?.attack === 'tail');
  assert(b.health < b.healthMax);
  a.scale = 2;
  a.strikeUnlockedAt = 0;
  b.motion = onGround(1, 84);
  arena.setInput(a.id, { ...neutral(0, 0, 2), buttons: ACTION.buffet });
  for (let i = 0; i < 8; i++) arena.step();
  assert.equal(arena.snapshot(a.id)?.own.fight.lastHit?.attack, 'buffet');
  assert(b.motion.vz < -3);

  a.injuries = undefined;
  b.injuries = undefined;
  a.scale = 1;
  const setup = (direction: number) => ({
    ...onGround(direction * -1.7, 91, direction * Math.PI / 2), mode: 'flight' as const, y: 74, vx: direction * 29
  });
  a.motion = setup(1); b.motion = setup(-1);
  arena.setInput(a.id, neutral(Math.PI / 2, 0, 3));
  arena.setInput(b.id, neutral(-Math.PI / 2, 0, 1));
  const before = a.health + b.health;
  arena.step();
  const after = a.health + b.health;
  assert(after < before && before - after < .25 * b.healthMax);
  const contactTick = [a.impactAt, b.impactAt];
  const damage = a.damageDone.bite;
  a.motion = setup(1); b.motion = setup(-1);
  arena.step();
  assert.deepEqual([a.impactAt, b.impactAt], contactTick);
  assert.equal(a.damageDone.bite, damage);
});

test('a committed dive converts speed into one confirmed strike', () => {
  const arena = new Arena();
  assert(arena.join('a', 'Diver', 'storm'));
  const a = arena.players.get('a')!, target = arena.effigies[0];
  a.motion = { ...onGround(1, 90), y: 60, mode: 'flight', pitch: -.45, vz: -24, vy: -8 };
  target.motion = { ...onGround(1, 79), y: 55.9 };
  for (let tick = 1; tick <= 9; tick++) {
    arena.setInput(a.id, { ...neutral(0, -.45, tick), buttons: ACTION.melee });
    arena.step();
  }
  assert.equal(a.lastHit?.attack, 'dive');
  assert(target.health < target.healthMax);
  assert.equal(arena.snapshot(a.id)?.own.fight.hits.filter(hit => hit.victim === target.id).length, 1);
});

test('a lake, wide river and open ocean hydrate while swimming, with a surface cue', () => {
  const arena = new Arena();
  assert(arena.join('a', 'Swimmer', 'ember'));
  const a = arena.players.get('a')!;
  const samples = [
    { x: 39, z: 112, name: 'Coastwater' },
    { x: 273, z: 222, name: 'Glasswater' },
    { x: 0, z: ISLAND.oceanLimit - 5, name: 'Open ocean' }
  ];
  for (const [i, site] of samples.entries()) {
    const water = surfaceWater(site.x, site.z)!;
    assert(water && water.name === site.name);
    a.motion = { ...onGround(site.x, site.z), mode: 'swim', y: water.level - .14 };
    a.hydration = 21;
    arena.setInput(a.id, { ...neutral(0, 0, i + 1), buttons: ACTION.interact, forward: 1 });
    arena.step();
    const own = arena.snapshot(a.id)!.own;
    assert(own.drinking && own.hydration > 21);
    assert.equal(own.interaction?.name, site.name);
    assert(Math.abs(own.interaction.at.y - water.level) < .2);
  }
});
