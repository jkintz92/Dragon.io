import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../dist/apps/server/src/net/server.js';
import { safeGround, shoreWater } from '../dist/apps/server/src/simulation/ecology.js';
import { LAKES } from '../dist/packages/shared/src/survival.js';
import { angleDelta, terrainHeight } from '../dist/packages/shared/src/world.js';

const browserPath = process.env.DRAGON_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(path => existsSync(path));
const sleep = ms => new Promise(done => setTimeout(done, ms));

async function until(read, description, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const result = read();
    if (result) return result;
    await sleep(45);
  }
  throw new Error('Timed out: ' + description);
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('two browser guests hunt, share food, drink, grow, rank, die and rehatch', { timeout: 145000 }, async t => {
  const external = process.env.DRAGON_TEST_URL;
  const server = external ? null : await serve({ port: 0, staticRoot: resolve('apps/client/dist') });
  if (server) t.after(() => server.close());
  assert(browserPath, 'Set DRAGON_BROWSER to an installed Chromium executable');
  const software = process.env.DRAGON_SOFTWARE_RENDERER === '1';
  const browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ['--enable-unsafe-swiftshader', ...(software ? ['--use-angle=swiftshader'] : []),
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  t.after(() => browser.close());
  const errors = [], endpoint = external ?? 'http://127.0.0.1:' + server?.port;
  mkdirSync('artifacts', { recursive: true });

  async function prepare(name, species) {
    const context = await browser.newContext({ viewport: { width: 900, height: 650 } });
    await context.addInitScript(() => localStorage.setItem('dragon-controls-v1', '{"shadows":false,"resolution":"reduced"}'));
    const page = await context.newPage();
    const messages = [], sent = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('404')) errors.push(msg.text()); });
    page.on('websocket', ws => {
      if (!ws.url().endsWith('/world')) return;
      ws.on('framereceived', ({ payload }) => messages.push(JSON.parse(String(payload))));
      ws.on('framesent', ({ payload }) => sent.push(JSON.parse(String(payload))));
    });
    await page.goto(endpoint);
    assert.equal(await page.locator('input[name=palette]').count(), 5);
    assert.equal(await page.locator('#region option').count(), 6);
    await page.locator('#name').fill(name);
    await page.locator('label').filter({ hasText: species }).click();
    return { page, messages, sent };
  }

  async function hatch({ page, messages, sent }) {
    await page.bringToFront();
    await page.getByRole('button', { name: 'Hatch on the island' }).click();
    await page.locator('#hud').waitFor({ state: 'visible' });
    const welcome = await until(() => messages.find(m => m.type === 'welcome'), 'guest admitted');
    return { page, messages, id: welcome.id,
      last: () => messages.findLast(m => m.type === 'snapshot'),
      input: () => sent.findLast(m => m.type === 'input') ?? { yaw: welcome.yaw, pitch: .01, seq: 0 } };
  }

  async function focus(guest) {
    await guest.page.bringToFront();
    await sleep(140);
    if (await guest.page.locator('#pause').isVisible()) await guest.page.locator('#resume').click();
  }

  async function aim(guest, target, pitch = .01) {
    const motion = guest.last().own.motion;
    const yaw = Math.atan2(target.x - motion.x, motion.z - target.z);
    const previous = guest.input();
    const dx = Math.round(angleDelta(previous.yaw, yaw) / .00225);
    const dy = Math.round((previous.pitch - pitch) / .00225);
    if (!dx && !dy) return;
    await guest.page.evaluate(([x, y]) => {
      const canvas = document.querySelector('#world');
      if (document.pointerLockElement !== canvas) canvas.dispatchEvent(new MouseEvent('mousedown', { button: 1 }));
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y }));
      window.dispatchEvent(new MouseEvent('mouseup', { button: 1 }));
    }, [dx, dy]);
    await until(() => guest.input().seq > previous.seq, 'mouse intent sampled');
  }

  async function walk(guest, point, margin = 2) {
    const end = Date.now() + 18000;
    await guest.page.keyboard.down('w');
    try {
      while (distance(guest.last().own.motion, point) > margin) {
        if (Date.now() >= end) throw new Error('Unable to navigate to ' + JSON.stringify(point)
          + ' from ' + JSON.stringify(guest.last().own.motion));
        await aim(guest, point);
        await sleep(120);
      }
    } finally { await guest.page.keyboard.up('w'); }
    await until(() => Math.hypot(guest.last().own.motion.vx, guest.last().own.motion.vz) < .4, 'dragon came to a stop');
  }

  function seen(guest, tick) {
    return until(() => guest.messages.find(m => m.type === 'snapshot' && m.tick === tick), 'matching authority snapshot');
  }

  const first = await prepare('Aster', 'Inferno');
  const second = await prepare('Fern', 'Verdant');
  const a = await hatch(first);
  const b = await hatch(second);
  assert.notEqual(a.id, b.id);
  await until(() => a.last()?.players === 2 && b.last()?.players === 2, 'both dragons in the arena');
  assert.deepEqual(a.last().ranks, b.last().ranks);
  assert.equal(a.last().own.kg, 12);
  await focus(b);
  if (b.last().own.motion.x < -25) {
    // Use the clear north approach from the western South Coast hatch site.
    await walk(b, { x: -34, z: 87 }, .7);
    await walk(b, { x: -13, z: 87 }, 1.2);
  }
  await walk(b, { x: 8, z: 94 }, 1.7);
  await focus(a);
  const rabbit = a.last().actors.filter(x => x.kind === 'rabbit').sort((x, y) =>
    distance(x, a.last().own.motion) - distance(y, a.last().own.motion))[0];
  assert(rabbit);
  await a.page.keyboard.down('w');
  await a.page.keyboard.down('Shift');
  let firing = false;
  const remainsId = 'remains:' + rabbit.id;
  const deadline = Date.now() + 12500;
  try {
    while (!a.last().food.some(f => f.id === remainsId)) {
      assert(Date.now() < deadline, 'rabbit hunt ended with a kill');
      const target = a.last().actors.find(x => x.id === rabbit.id);
      if (!target) { await sleep(90); continue; }
      const p = a.last().own.motion;
      const d = distance(target, p);
      const scale = a.last().own.scale;
      await aim(a, target, Math.atan2(target.y + target.scale * 1.1 - p.y - 2.42 * scale, Math.max(1, d - 2.24 * scale)));
      if (d < 14 && !firing) {
        await a.page.keyboard.up('Shift');
        await a.page.mouse.down();
        firing = true;
      }
      await sleep(115);
    }
  } finally {
    await a.page.mouse.up();
    await a.page.keyboard.up('w');
    await a.page.keyboard.up('Shift');
  }
  assert.equal(a.last().own.nutrition, 0, 'kill itself gave no growth');
  const corpse = a.last().food.find(f => f.id === remainsId);
  const mirrored = await until(() => b.messages.find(m => m.type === 'snapshot'
    && m.food.some(f => f.id === remainsId) && a.messages.some(frame => frame.type === 'snapshot' && frame.tick === m.tick)), 'both guests observed the freshly hunted remains')
    .catch(error => { throw new Error(error.message + '. Observer events: ' + JSON.stringify(b.messages.filter(m => m.type !== 'snapshot').slice(-4)), { cause: error }); });
  assert.deepEqual(mirrored.food.find(f => f.id === remainsId), corpse);
  await walk(a, corpse, 2);
  await a.page.locator('#interaction').waitFor({ state: 'visible' });
  assert.match(await a.page.locator('#interaction').innerText(), /Feed on Rabbit/);
  assert.equal(await a.page.locator('#meal-left-text').innerText(), '100% left');
  await a.page.keyboard.down('e');
  await until(() => a.last().own.nutrition >= 2, 'first dragon ate from real carcass');
  await a.page.keyboard.up('e');
  const after = await until(() => a.last().own.nutrition > 0 && !a.last().actors.find(actor => actor.id === a.id)?.feeding
    && a.last().food.some(f => f.id === remainsId) && a.last(), 'partly eaten carcass after release');
  assert(after.own.kg > 12 && after.own.hunger > 98);
  await a.page.waitForFunction(() => document.querySelector('#meal-left').value < 100);
  await a.page.screenshot({ path: 'artifacts/dragon-feeding-meter.png' });
  assert.equal(after.ranks[0].id, a.id);
  const shared = await seen(b, after.tick);
  assert.deepEqual(shared.ranks, after.ranks);
  assert.deepEqual(shared.food, after.food);
  console.log('Hunted a live rabbit and replicated partial feeding, growth, and rank');

  await a.page.keyboard.press('g');
  const picked = await until(() => a.last().own.carrying && a.last().food.find(f => f.id === remainsId)?.carrier === a.id && a.last(), 'first dragon picked up the carcass');
  assert.equal((await seen(b, picked.tick)).food.find(f => f.id === remainsId).carrier, a.id);
  assert.equal(picked.food.find(f => f.id === remainsId).amount, after.food.find(f => f.id === remainsId).amount);
  assert.equal(picked.own.fight.breath.range, 0);
  await a.page.keyboard.press('g');
  const dropped = await until(() => !a.last().own.carrying && a.last().food.find(f => f.id === remainsId), 'first dragon dropped the carcass');
  assert.equal(dropped.amount, picked.food.find(f => f.id === remainsId).amount);
  await focus(b);
  await walk(b, dropped, 1.95);
  await b.page.keyboard.down('e');
  await until(() => b.last().own.nutrition > 0 && !b.last().food.some(f => f.id === remainsId), 'second dragon exhausted the food');
  await b.page.keyboard.up('e');
  assert(Math.abs(a.last().own.nutrition + b.last().own.nutrition - corpse.initial) < .001);

  const lake = LAKES[0];
  const banks = [];
  for (let x = lake.x - 18; x <= lake.x - 7; x++) for (let z = lake.z - 6; z <= lake.z + 6; z++) {
    const point = { x, z, y: terrainHeight(x, z) };
    if (!safeGround(x, z, b.last().own.scale) || !shoreWater(point)) continue;
    const margin = [-.75, 0, .75].flatMap(dx => [-.75, 0, .75].map(dz => ({ x: x + dx, z: z + dz })));
    const clearance = margin.filter(({ x, z }) => safeGround(x, z, b.last().own.scale)
      && shoreWater({ x, z, y: terrainHeight(x, z) })).length;
    banks.push({ ...point, clearance });
  }
  const nearBank = { x: 25, z: 110 };
  const bank = banks.sort((l, r) => r.clearance - l.clearance || distance(l, nearBank) - distance(r, nearBank))[0];
  assert(bank);
  await walk(b, { x: 5, z: 94 }, 3);
  await walk(b, { x: 17, z: 105 }, 2);
  await walk(b, bank, .85);
  await until(() => b.last().own.interaction?.kind === 'drink', 'server identified freshwater bank');
  await b.page.screenshot({ path: 'artifacts/dragon-freshwater.png' });
  const thirst = b.last().own.hydration;
  await b.page.keyboard.down('e');
  await until(() => b.last().own.hydration > Math.min(99, thirst + 3), 'water reserve replenished');
  await b.page.keyboard.up('e');
  console.log('Second dragon finished the carcass and drank by Coastwater');

  // Fight on the meadow so the lake bank cannot occlude the test.
  await walk(b, { x: 17, z: 105 }, 1);
  await aim(b, { x: 29, z: 118 });
  await focus(a);
  await walk(a, { x: 6, z: 93 }, 3);
  await walk(a, { x: 14, z: 102 }, .9);
  const bMotion = b.last().own.motion;
  const aMotion = a.last().own.motion, scale = a.last().own.scale;
  await aim(a, bMotion, Math.atan2(bMotion.y + b.last().own.scale * 1.25 - aMotion.y - scale * 2.42,
    Math.max(2, distance(aMotion, bMotion) - scale * 2.24)));
  await until(() => a.last().own.fight.breath.targetId === b.id, 'closer dragon is in breath reach');
  const deadlineAttack = Date.now() + 14000;
  const beforeAttack = b.last();
  await a.page.mouse.down();
  try {
    const warning = await until(() => b.messages.find(m => m.tick > beforeAttack.tick && m.own?.fight.threat?.state === 'aim'), 'target gets a warning during windup');
    assert.equal(warning.own.health, beforeAttack.own.health);
    assert(Math.abs(angleDelta(warning.own.motion.yaw, warning.own.fight.threat.bearing)) > 2.2);
    await b.page.locator('#threat-cue[data-state=fire]').waitFor({ state: 'visible' });
    await b.page.screenshot({ path: 'artifacts/dragon-breath-warning.png' });
    while (!b.messages.some(m => m.type === 'defeat')) {
      assert(Date.now() < deadlineAttack, 'fire defeated the other dragon');
      await sleep(115);
    }
  } finally { await a.page.mouse.up(); }
  const defeated = b.messages.find(m => m.type === 'defeat').recap;
  assert.equal(defeated.cause, 'combat');
  assert.equal(defeated.by, 'Aster');
  assert(defeated.kg > 12);
  const reflected = await until(() => a.last().food.some(f => f.id === 'remains:' + b.id) && a.last(), 'defeat created one dragon carcass');
  assert.equal(reflected.food.filter(f => f.id === 'remains:' + b.id).length, 1);
  assert(!reflected.ranks.some(row => row.id === b.id));
  await b.page.bringToFront();
  await b.page.locator('#recap').waitFor({ state: 'visible', timeout: 10000 }).catch(async error => {
    const notice = await b.page.locator('#notice').textContent();
    const messages = b.messages.filter(m => m.type !== 'snapshot').slice(-6);
    throw new Error('Defeat recap hidden. Lobby notice: ' + notice + '; events: ' + JSON.stringify(messages), { cause: error });
  });
  assert.match(await b.page.locator('#recap').innerText(), /Defeated by Aster/);
  await b.page.screenshot({ path: 'artifacts/dragon-recap.png' });
  await b.page.locator('#spectate').click();
  await b.page.locator('#lookout-controls').waitFor({ state: 'visible' });
  const watching = b.messages.filter(message => message.type === 'snapshot').length;
  await sleep(380);
  assert.equal(b.messages.filter(message => message.type === 'snapshot').length, watching, 'lookout receives no live snapshots');
  const n = b.messages.length;
  await b.page.locator('#lookout-hatch').click();
  const reborn = await until(() => b.messages.slice(n).find(m => m.type === 'snapshot'), 'new life after recap');
  assert.notEqual(reborn.own.id, b.id);
  assert.equal(reborn.own.kg, 12);
  assert.equal(reborn.own.stage, 'Hatchling');
  assert.equal(reborn.own.nutrition, 0);
  assert.equal(reborn.own.health, reborn.own.healthMax);
  await focus(a);
  await walk(a, { x: 39, z: 112 }, 2.2);
  const swimming = await until(() => a.last().own.motion.mode === 'swim' && a.last(), 'dragon entered freshwater');
  assert.equal((await seen(b, swimming.tick)).actors.find(actor => actor.id === a.id).mode, 'swim');
  await walk(a, { x: 71, z: 118 }, 2);
  await until(() => a.last().own.interaction?.name === 'Glasswater', 'river water is in reach while swimming');
  await a.page.locator('#interaction[data-kind="drink"]').waitFor({ state: 'visible' });
  const beforeRiver = a.last().own.hydration;
  await a.page.keyboard.down('e');
  const drink = await until(() => a.last().own.drinking && a.last().own.hydration > Math.min(99, beforeRiver + 1) && a.last(), 'river hydration increased');
  assert((await seen(b, drink.tick)).actors.find(actor => actor.id === a.id)?.drinking);
  await a.page.screenshot({ path: 'artifacts/dragon-river-drinking.png' });
  await a.page.keyboard.up('e');
  await walk(a, bank, 1.3);
  await until(() => a.last().own.motion.mode === 'ground', 'dragon walked out of freshwater');
  assert.deepEqual(errors, []);
});

