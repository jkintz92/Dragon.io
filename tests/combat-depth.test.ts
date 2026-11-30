import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena } from '../apps/server/src/simulation/arena.ts';
import { contacts, attackRay, diveReady } from '../apps/server/src/simulation/combat.ts';
import { freshInjuries, injuryDisplay, wound } from '../apps/server/src/simulation/injuries.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { COMBAT, EVASION, ISLAND, MOTION } from '../packages/shared/src/tuning.ts';
import { onGround, move, STEP } from '../packages/shared/src/movement.ts';
import { SHELTERS } from '../packages/shared/src/environment.ts';
import { GROWTH } from '../packages/shared/src/survival.ts';
import { obstacles, surfaceWater, terrainHeight, terrainSlope } from '../packages/shared/src/world.ts';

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

test('rear breath warns before damage, and a tail hit interrupts it on the impact tick', () => {
  const arena = new Arena();
  assert(arena.join('attacker', 'Pursuer', 'ember'));
  assert(arena.join('defender', 'Defender', 'ember'));
  const attacker = arena.players.get('attacker')!, defender = arena.players.get('defender')!;
  attacker.motion = onGround(1, 92.5);
  defender.motion = onGround(1, 90);
  const update = (defense = 0, offense: number = ACTION.breath) => {
    arena.setInput(attacker.id, { ...neutral(0, -.1, arena.tick + 1), buttons: offense });
    arena.setInput(defender.id, { ...neutral(0, 0, arena.tick + 1), buttons: defense });
    arena.step();
    return arena.snapshot(defender.id)!;
  };
  assert.equal(update(0, 0).own.fight.threat, undefined);
  for (let i = 0; i < COMBAT.breathWindup; i++) {
    const { own, actors } = update();
    assert.equal(own.fight.threat?.state, 'aim');
    assert(Math.abs(own.fight.threat!.bearing) > 3, 'warning points behind the defender');
    assert.equal(own.health, own.healthMax);
    assert(actors.find(actor => actor.id === attacker.id)?.breathCharging);
  }
  assert.equal(update(ACTION.tail).own.fight.threat?.state, 'fire');
  assert(defender.health < defender.healthMax);
  while (arena.tick < defender.strikeAt) update();
  assert.equal(defender.lastHit?.attack, 'tail');
  assert(attacker.health < attacker.healthMax);
  assert(!attacker.breath);
  assert(attacker.breathLockUntil! > arena.time);
  assert.equal(update().own.fight.threat, undefined);
  assert(!arena.snapshot(attacker.id)?.own.fight.breathReady);

  const shelter = SHELTERS[0];
  attacker.motion = onGround(shelter.x - 11, shelter.z, Math.PI / 2);
  defender.motion = onGround(shelter.x, shelter.z);
  attacker.breathLockUntil = 0;
  for (let i = 0; i < COMBAT.breathWindup + 2; i++) {
    arena.setInput(attacker.id, { ...neutral(Math.PI / 2, 0, arena.tick + 1), buttons: ACTION.breath });
    arena.step();
    assert.equal(arena.snapshot(defender.id)?.own.fight.threat, undefined, 'a rock wall blocks the warning');
  }
});

test('an authoritative sidestep reduces direct breath damage, then clears the cone and consumes one charge', () => {
  const arena = new Arena();
  assert(arena.join('attacker', 'Pursuer', 'ember'));
  assert(arena.join('defender', 'Defender', 'ember'));
  const attacker = arena.players.get('attacker')!, defender = arena.players.get('defender')!;
  attacker.motion = onGround(1, 94.25);
  defender.motion = onGround(1, 90);
  const update = (defense = 0) => {
    arena.setInput(attacker.id, { ...neutral(0, -.1, arena.tick + 1), buttons: ACTION.breath });
    arena.setInput(defender.id, { ...neutral(0, 0, arena.tick + 1), buttons: defense, side: defense ? 1 : 0 });
    arena.step();
    const next = arena.snapshot(attacker.id)!;
    return next.own.fight.hits.find(hit => hit.tick === next.tick && hit.victim === defender.id)?.amount ?? 0;
  };
  let fullHit = 0;
  for (let i = 0; i <= COMBAT.breathWindup; i++) fullHit = update();
  assert(fullHit > 0);
  const reduced = update(ACTION.evade);
  assert(Math.abs(reduced / fullHit - EVASION.breathDamage) < .001);
  const readyAt = defender.motion.evadeReadyAt;
  assert.equal(defender.motion.stamina, MOTION.staminaMax - EVASION.cost);
  const moving = arena.snapshot(defender.id)!;
  assert(moving.own.fight.evade.active);
  assert.equal(moving.own.fight.bite.range, 0);
  let direct = 0;
  for (let i = 0; i < EVASION.duration; i++) direct = update(ACTION.evade);
  assert.equal(direct, 0);
  assert.equal(arena.snapshot(defender.id)?.own.fight.threat, undefined);
  assert(defender.motion.x > 5);

  // A client holding the same bit cannot retrigger it after the cooldown.
  for (let i = 0; i < EVASION.cooldown; i++) {
    arena.setInput(defender.id, { ...neutral(0, 0, arena.tick + 1), buttons: ACTION.evade });
    arena.step();
  }
  assert.equal(defender.motion.evadeReadyAt, readyAt);
  assert(arena.snapshot(defender.id)?.own.fight.evade.ready);
});

test('ground sprint and air boost open distance, and an evade still respects obstacle collision', () => {
  const start = onGround(1, 90);
  const air = { ...start, mode: 'flight' as const, y: start.y + 40, vz: -17 };
  const run = (state: typeof start, buttons: number, ticks: number) => {
    for (let tick = 1; tick <= ticks; tick++) {
      state = move(state, { ...neutral(), forward: 1, buttons }, GROWTH.hatchScale, STEP, 'ember', { tick });
    }
    return state;
  };
  const groundEscape = run(start, ACTION.sprint | ACTION.breath, 20);
  const breathChase = run(start, ACTION.breath, 20);
  assert(groundEscape.z < breathChase.z - 8);
  assert(groundEscape.stamina < breathChase.stamina);
  assert(run(air, ACTION.sprint | ACTION.breath, 20).z < run(air, ACTION.breath, 20).z - 9);
  const jink = move(air, { ...neutral(), side: -1, buttons: ACTION.evade }, GROWTH.hatchScale, STEP, 'ember', { tick: 1 });
  assert(jink.vx < -5 && jink.mode === 'flight');
  assert(jink.stamina < air.stamina);

  const tree = obstacles.find(o => o.kind === 'pine' && terrainSlope(o.x, o.z) < .2)!;
  const near = onGround(tree.x, tree.z + tree.radius + .93);
  const stopped = run(near, ACTION.evade, EVASION.duration);
  assert(stopped.z < near.z);
  assert(stopped.z >= tree.z + tree.radius + MOTION.bodyRadius * GROWTH.hatchScale - .002);
});
