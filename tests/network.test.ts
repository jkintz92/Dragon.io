import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { VERSION } from '../packages/shared/src/tuning.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../packages/shared/src/protocol.ts';
import { serve } from '../apps/server/src/net/server.ts';

test('independent WebSocket clients share one authority and cleanly free slots', { timeout: 12000 }, async t => {
  const server = await serve({ port: 0, capacity: 2, rules: { logoutSeconds: 1, combatSeconds: 1, reconnectSeconds: 1, checkpointSeconds: 1 } });
  t.after(() => server.close());
  const base = '127.0.0.1:' + server.port;
  const origin = 'http://' + base;
  async function peer() {
    const guest = await fetch(origin + '/guest', { method: 'POST', headers: { origin } });
    assert(guest.ok);
    const cookie = guest.headers.get('set-cookie')!.split(';')[0];
    const socket = new WebSocket('ws://' + base + '/world', { origin, headers: { cookie } });
    const messages: ServerMessage[] = [];
    socket.on('message', raw => messages.push(JSON.parse(raw.toString()) as ServerMessage));
    await once(socket, 'open');
    return {
      socket, messages,
      send(body: unknown) { socket.send(JSON.stringify(body)); },
      async until(predicate: (msg: ServerMessage) => boolean) {
        for (let i = 0; i < 120; i++) {
          const message = messages.find(predicate);
          if (message) return message;
          await new Promise(done => setTimeout(done, 20));
        }
        throw new Error('Missing expected server message');
      }
    };
  }
  const a = await peer(), b = await peer(), extra = await peer();
  a.send({ type: 'input', ...neutral(0, 0, 1) });
  await a.until(m => m.type === 'error' && m.message.includes('Join'));
  const join = (p: Awaited<ReturnType<typeof peer>>, name: string) =>
    p.send({ type: 'join', name, version: VERSION, palette: 'jade', region: 'coast' });
  join(a, 'First'); join(b, 'Second');
  const wa = await a.until(m => m.type === 'welcome'), wb = await b.until(m => m.type === 'welcome');
  assert(wa.type === 'welcome' && wb.type === 'welcome' && wa.id !== wb.id);
  join(extra, 'Extra');
  await extra.until(m => m.type === 'error' && m.message.includes('full'));
  a.socket.send('malformed');
  a.send({ type: 'input', ...neutral(0, 0, 99), id: wb.id, x: 1000, health: 1000 });
  await a.until(m => m.type === 'error' && m.message.includes('Invalid'));

  for (let seq = 1; seq <= 13; seq++) {
    a.send({ type: 'input', ...neutral(0, 0, seq), forward: 1, buttons: ACTION.breath });
    await new Promise(done => setTimeout(done, 50));
  }
  const ma = await a.until(m => m.type === 'snapshot' && m.own.ack >= 12 && m.own.breathEnergy < 95);
  assert(ma.type === 'snapshot' && ma.own.motion.z < 89);
  const same = await b.until(m => m.type === 'snapshot' && m.tick === ma.tick);
  assert(same.type === 'snapshot');
  const actor = same.actors.find(actor => actor.id === wa.id);
  assert.equal(actor?.z, ma.own.motion.z);
  assert.equal(actor?.breath, true);

  a.send({ type: 'input', ...neutral(0, 0, 1), forward: -1 });
  const stale = await a.until(m => m.type === 'snapshot' && m.tick > ma.tick + 12 && m.own.motion.vz === 0
    && m.actors.find(actor => actor.id === wa.id)?.breath === false);
  assert(stale.type === 'snapshot' && stale.own.ack === 13);
  const health = await (await fetch(origin + '/health')).json() as { players: number; tick: number };
  assert.equal(health.players, 2);
  assert(health.tick >= stale.tick);
  const close = once(a.socket, 'close');
  a.socket.send('x'.repeat(513));
  assert.equal((await close)[0], 1009);
  const retained = await (await fetch(origin + '/health')).json() as { players: number };
  assert.equal(retained.players, 2);
  const deadline = performance.now() + 4000;
  while (performance.now() < deadline) {
    const current = await (await fetch(origin + '/health')).json() as { players: number };
    if (current.players === 1) break;
    await new Promise(done => setTimeout(done, 35));
  }
  join(extra, 'Third');
  await extra.until(m => m.type === 'welcome');
});

