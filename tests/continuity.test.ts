import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../packages/shared/src/protocol.ts';
import { VERSION } from '../packages/shared/src/tuning.ts';
import { onGround } from '../packages/shared/src/movement.ts';
import { Guests } from '../apps/server/src/net/guests.ts';
import type { ContinuityRules, Seat, Store } from '../apps/server/src/net/guests.ts';
import { sqlite } from '../apps/server/src/net/store.ts';
import { Arena } from '../apps/server/src/simulation/arena.ts';

const rules: ContinuityRules = { logoutSeconds: 1, combatSeconds: 2, reconnectSeconds: 1, checkpointSeconds: 1 };
function testGuests(capacity = 4) {
  let saved: string | null = null;
  const store: Store = { load: () => saved, save: value => { saved = value; } };
  return new Guests(new Arena(capacity), store, rules);
}
const joins = { type: 'join', version: VERSION, name: 'Ashwing', palette: 'ember', region: 'coast' } as const;
const fresh = (tick: number, buttons: number, forward = 0) => ({ type: 'input' as const, ...neutral(0, 0, tick), buttons, forward });
const step = (island: Guests, ticks: number) => { for (let i = 0; i < ticks; i++) island.step(); };
async function hatch(island: Guests) {
  const visit = await island.visit(null, false);
  const cookie = visit.cookie!.split(';')[0];
  const key = (await island.authenticate(cookie))!;
  const messages: ServerMessage[] = [];
  const seat = island.attach(key, value => messages.push(structuredClone(value)));
  island.receive(seat, joins);
  assert(seat.id);
  return { seat, cookie, key, messages };
}

test('SQLite saves the same fed dragon, kills, cosmetics and world across restart without a carcass', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dragon-db-'));
  const path = join(directory, 'island.sqlite');
  let storage = sqlite(path);
  try {
    const first = new Guests(new Arena(4), storage, rules);
    const { seat, cookie, messages } = await hatch(first);
    const id = seat.id!;
    const life = first.arena.players.get(id)!;
    const { x, y, z } = life.motion;
    first.arena.food.set('fixture', { id: 'fixture', kind: 'rabbit', name: 'Test prey', palette: 'ash',
      x, y, z, amount: 70, initial: 70, scale: .3, expires: 100 });
    for (let seq = 1; seq <= 26; seq++) { first.receive(seat, fresh(seq, ACTION.interact)); first.step(); }
    life.kills = 1;
    step(first, 11);
    first.receive(seat, { type: 'logout' });
    step(first, 22);
    assert(!first.arena.players.has(id));
    assert(!first.arena.food.has('remains:' + id));
    assert(messages.some(message => message.type === 'saved'));
    first.receive(seat, { type: 'cosmetic', value: 'gilt' });
    const before = first.arena.exportState();
    const beforeFood = before.food.find(([id]) => id === 'fixture')![1].amount;
    storage.close();

    storage = sqlite(path);
    const restored = new Guests(new Arena(4), storage, rules);
    assert.equal(restored.arena.tick, before.tick);
    assert.equal(restored.arena.food.get('fixture')!.amount, beforeFood);
    assert.equal(restored.arena.animals.size, before.animals.length);
    assert.equal(await restored.authenticate(cookie + '0'), null);
    const key = (await restored.authenticate(cookie))!;
    const profile = (await restored.visit(cookie, false)).profile;
    assert.equal(profile.state, 'saved');
    assert.equal(profile.records.kills, 1);
    assert.equal(profile.cosmetic, 'gilt');
    const newSeat = restored.attach(key, () => {});
    restored.receive(newSeat, { type: 'resume' });
    assert.equal(newSeat.id, id);
    const continued = restored.arena.players.get(id)!;
    assert.equal(continued.nutrition, life.nutrition);
    assert.equal(continued.health, life.health);
    assert.equal(continued.hunger, life.hunger);
    assert.equal(continued.cosmetic, 'gilt');
    assert.deepEqual([continued.motion.x, continued.motion.z], [life.motion.x, life.motion.z]);
  } finally {
    storage.close();
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});

test('combat rejects logout and a disconnected life remains damageable until safely resumed', async () => {
  const game = testGuests();
  const a = await hatch(game), b = await hatch(game);
  const victim = game.arena.players.get(b.seat.id!)!;
  game.arena.players.get(a.seat.id!)!.motion = onGround(1, 90);
  victim.motion = onGround(1, 82);
  for (let seq = 1; seq < 12; seq++) { game.receive(a.seat, fresh(seq, ACTION.breath)); game.step(); }
  game.receive(b.seat, { type: 'logout' });
  assert(b.messages.some(m => m.type === 'logout-denied' && m.message.includes('combat')));
  const id = b.seat.id!;
  game.disconnect(b.seat);
  const before = victim.health;
  for (let seq = 12; seq < 31; seq++) { game.receive(a.seat, fresh(seq, ACTION.breath)); game.step(); }
  assert(game.arena.players.has(id));
  assert(victim.health < before);
  const first = game.attach(b.key, () => {});
  game.receive(first, { type: 'resume' });
  assert.equal(first.id, id);
  const messages: ServerMessage[] = [];
  const duplicate = game.attach(b.key, message => messages.push(message));
  game.receive(duplicate, { type: 'resume' });
  assert.equal(duplicate.id, null);
  assert(messages.some(message => message.type === 'error' && message.message.includes('another tab')));
  assert.equal(game.arena.players.size, 2);
});

test('moving cancels a pending logout; death records and skills survive an immediate new life', async () => {
  const game = testGuests();
  const player = await hatch(game);
  const old = player.seat.id!;
  const life = game.arena.players.get(old)!;
  game.receive(player.seat, { type: 'logout' });
  game.receive(player.seat, fresh(1, 0, 1));
  game.step();
  assert(player.messages.some(message => message.type === 'logout-denied' && message.message.includes('still')));
  assert(game.arena.players.has(old));
  life.kills = 2;
  life.nutrition = 155;
  life.health = 0;
  game.step();
  assert.equal(game.arena.food.get('remains:' + old)?.kind, 'dragon');
  const profile = (await game.visit(player.cookie, false)).profile;
  assert.equal(profile.records.deaths, 1);
  assert(profile.records.mass > 36);
  assert.equal(profile.records.kills, 2);
  assert(profile.unlocked.includes('runes'));
  assert(profile.recap);
  game.receive(player.seat, { type: 'cosmetic', value: 'runes' });
  game.receive(player.seat, joins);
  assert.notEqual(player.seat.id, old);
  assert.equal(game.arena.snapshot(player.seat.id!)?.own.kg, 12);
  assert.equal(game.arena.players.get(player.seat.id!)?.cosmetic, 'runes');
  assert.equal((await game.visit(player.cookie, false)).profile.records.deaths, 1);
});

test('simultaneous defeats publish a consistent atomic checkpoint', async () => {
  let saved = '';
  const storage: Store = { load: () => saved || null, save: data => { saved = data; } };
  const game = new Guests(new Arena(4), storage, rules);
  const a = await hatch(game), b = await hatch(game);
  for (const peer of [a, b]) game.arena.players.get(peer.seat.id!)!.health = 0;
  game.step();
  const restored = new Guests(new Arena(4), storage, rules);
  assert.equal(restored.arena.players.size, 0);
  assert.equal([...restored.arena.food.values()].filter(f => f.kind !== 'forage').length, 2);
  for (const peer of [a, b]) assert.equal((await restored.visit(peer.cookie, false)).profile.records.deaths, 1);
});
