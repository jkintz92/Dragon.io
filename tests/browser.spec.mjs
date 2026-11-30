import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../dist/apps/server/src/net/server.js';

const browserPath = process.env.DRAGON_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(path => existsSync(path));

async function until(read, timeout = 12000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    const result = read();
    if (result) return result;
    await new Promise(done => setTimeout(done, 35));
  }
  throw new Error('Timed out waiting for the expected gameplay state: ' + read);
}

test('two browser guests render and play the same island', { timeout: 220000 }, async t => {
  assert(browserPath, 'Set DRAGON_BROWSER to the path of a Chromium browser executable.');
  const server = await serve({ port: 0, staticRoot: resolve('apps/client/dist') });
  t.after(() => server.close());
  const software = process.env.DRAGON_SOFTWARE_RENDERER === '1';
  const browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ['--enable-unsafe-swiftshader', ...(software ? ['--use-angle=swiftshader'] : []), '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  t.after(() => browser.close());
  const errors = [];
  const out = resolve('artifacts');
  mkdirSync(out, { recursive: true });

  async function guest(name, color, screenshot) {
    const context = await browser.newContext({ viewport: { width: 800, height: 550 } });
    await context.addInitScript(({ software, screenshot }) => localStorage.setItem('dragon-controls-v1', JSON.stringify({
      shadows: !software, damageNumbers: screenshot
    })), { software, screenshot });
    const page = await context.newPage();
    const messages = [], inputs = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('404')) errors.push(msg.text()); });
    page.on('websocket', ws => {
      if (!ws.url().endsWith('/world')) return;
      ws.on('framereceived', ({ payload }) => messages.push(JSON.parse(String(payload))));
      ws.on('framesent', ({ payload }) => inputs.push(JSON.parse(String(payload))));
    });
    await page.goto('http://127.0.0.1:' + server.port, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#world').evaluate(canvas => new Promise((ready, reject) => {
      if (!canvas.getContext('webgl2')) { reject(new Error('No WebGL 2 rendering context')); return; }
      requestAnimationFrame(() => requestAnimationFrame(ready));
    }));
    if (screenshot) await page.screenshot({ path: resolve(out, 'dragon-lobby.png') });
    await page.locator('#name').fill(name);
    await page.locator('label').filter({ hasText: color }).click();
    await page.getByRole('button', { name: 'Hatch on the island' }).click();
    await page.locator('#hud').waitFor({ state: 'visible' });
    const welcome = await until(() => messages.find(m => m.type === 'welcome'));
    return { context, page, messages, inputs, id: welcome.id,
      last: () => messages.findLast(m => m.type === 'snapshot') };
  }
  const a = await guest('Juniper', 'Inferno', true);
  console.log('First browser guest joined');
  const b = await guest('Rowan', 'Verdant', false);
  console.log('Second browser guest joined');
  assert.notEqual(a.id, b.id);
  await until(() => a.last()?.players === 2 && b.last()?.players === 2);
  await a.page.bringToFront();
  if (await a.page.locator('#pause').isVisible()) await a.page.locator('#resume').click();
  const firstSky = a.last();
  assert(Math.hypot(firstSky.own.motion.x - b.last().own.motion.x, firstSky.own.motion.z - b.last().own.motion.z) >= 36);
  const mini = a.page.locator('#minimap');
  await mini.waitFor({ state: 'visible' });
  assert((await mini.boundingBox()).width <= 110);
  assert.equal(await a.page.locator('#mode').count(), 0);
  const beforeMap = await mini.evaluate(canvas => canvas.toDataURL());
  assert.equal(await a.page.locator('#players').count(), 0);
  assert.deepEqual(await a.page.locator('#ranking li small').allTextContents(), ['12 kg', '12 kg']);
  const colors = await a.page.locator('#ranking li span').evaluateAll(names => names.map(name => getComputedStyle(name).color));
  assert.notEqual(colors[0], colors[1]);
  assert.deepEqual(firstSky.island.sky, (await until(() => b.messages.find(m => m.type === 'snapshot' && m.tick === firstSky.tick))).island.sky);
  const rested = await until(() => a.last().own.resting && a.last());
  assert(!((await a.page.locator('#field-signals').textContent()) ?? '').includes('Resting'));
  const watchingRest = await until(() => b.messages.find(m => m.type === 'snapshot' && m.tick === rested.tick));
  assert(watchingRest.actors.find(actor => actor.id === a.id)?.resting);
  await a.page.keyboard.press('q');
  await until(() => a.last().own.scent.length > 0);
  await a.page.locator('#scent-wheel').waitFor({ state: 'visible' });
  await a.page.keyboard.press('r');
  await until(() => b.last().island.roars.length > 0);
  const baseline = a.last().own.motion;
  await a.page.locator('#breath-marker').waitFor({ state: 'visible' });
  await a.page.locator('#bite-marker').waitFor({ state: 'visible' });
  assert.equal(await a.page.locator('#attack-panel').count(), 0);
  const effigyBar = a.page.locator('.creature-health[data-actor="effigy-a"]');
  await effigyBar.waitFor({ state: 'visible' });
  assert.equal(await effigyBar.getAttribute('aria-valuenow'), '100');
  assert(await a.page.locator('#impact').isHidden());
  assert.equal(a.last().own.fight.breath.targetId, 'effigy-a');
  await a.page.screenshot({ path: resolve(out, 'dragon-combat-aim.png') });
  await a.page.mouse.down();
  const fired = await until(() => {
    const m = a.last();
    return m.own.breathEnergy < 95 && m.actors.find(actor => actor.id === a.id)?.breath
      && m.actors.find(actor => actor.id === 'effigy-a')?.hit > 0
      && m.own.fight.hits.some(hit => hit.victim === 'effigy-a' && hit.attack === 'breath') && m;
  });
  await a.page.locator('#impact[data-attack=breath]').waitFor({ state: 'visible' });
  await effigyBar.locator('.floating-damage').waitFor({ state: 'visible' });
  assert(Number(await effigyBar.getAttribute('aria-valuenow')) < 100);
  assert(fired.own.fight.hits.some(hit => hit.attack === 'breath' && hit.victim === 'effigy-a' && hit.amount > 0));
  console.log('Breath contact replicated and shown on the combat HUD');
  await a.page.screenshot({ path: resolve(out, 'dragon-breath.png') });
  await a.page.mouse.up();
  const mirrored = await until(() => b.messages.find(m => m.type === 'snapshot' && m.tick === fired.tick));
  assert(mirrored.actors.find(actor => actor.id === a.id)?.breath);
  assert(mirrored.actors.find(actor => actor.id === 'effigy-a')?.hit > 0);
  assert.equal(mirrored.actors.find(actor => actor.id === 'effigy-a')?.hp, fired.actors.find(actor => actor.id === 'effigy-a')?.hp);

  await a.page.keyboard.down('w');
  await until(() => a.last().own.fight.bite.targetId === 'effigy-a');
  await a.page.keyboard.up('w');
  const walked = await until(() => {
    const m = a.last();
    return m.own.motion.vz === 0 && m.own.motion.z < baseline.z - 8 && m;
  });
  assert.notEqual(await mini.evaluate(canvas => canvas.toDataURL()), beforeMap);
  const seen = await until(() => b.messages.find(m => m.type === 'snapshot' && m.tick === walked.tick));
  assert.equal(seen.actors.find(actor => actor.id === a.id)?.z, walked.own.motion.z);
  await a.page.keyboard.down('v');
  await until(() => a.last().actors.find(actor => actor.id === a.id)?.bite > .45);
  await until(() => a.last().own.fight.hits.some(hit => hit.attack === 'bite' && hit.victim === 'effigy-a'));
  await a.page.locator('#impact[data-attack=bite]').waitFor({ state: 'visible' });
  await a.page.keyboard.up('v');
  console.log('Ground movement and melee verified');

  await a.page.keyboard.press('Space');
  const launched = await until(() => a.last().own.motion.mode === 'flight' && a.last());
  await a.page.keyboard.down('c');
  const glided = await until(() => a.last().own.motion.mode === 'glide' && a.last());
  assert(glided.tick > launched.tick);
  const remoteGlide = await until(() => b.messages.find(m => m.type === 'snapshot' && m.tick === glided.tick));
  assert.equal(remoteGlide.actors.find(actor => actor.id === a.id)?.mode, 'glide');
  await a.page.screenshot({ path: resolve(out, 'dragon-flight.png') });
  await a.page.keyboard.up('c');
  if (a.last().own.motion.mode !== 'ground') {
    await a.page.keyboard.press('Space');
    await until(() => ['landing', 'ground'].includes(a.last().own.motion.mode));
    await until(() => a.last().own.motion.mode === 'ground');
  }
  await a.page.keyboard.down('s');
  await until(() => a.last().own.motion.vz > 1);
  await a.page.keyboard.press('Escape');
  await a.page.locator('#pause').waitFor({ state: 'visible' });
  const pauseTick = a.last().tick;
  await until(() => a.last().tick > pauseTick + 6 && a.last().own.motion.vz === 0);
  assert.equal(await a.page.evaluate(() => document.pointerLockElement), null);
  await a.page.keyboard.up('s');
  await a.page.locator('#invert').check();
  assert.equal(await a.page.evaluate(() => JSON.parse(localStorage.getItem('dragon-controls-v1')).invert), true);
  await a.page.getByRole('button', { name: 'Resume flight' }).click();
  await a.page.keyboard.down('ArrowRight');
  await until(() => a.last().own.motion.vx > .35);
  await a.page.evaluate(() => dispatchEvent(new Event('blur')));
  await until(() => Math.abs(a.last().own.motion.vx) < .05);
  await a.page.keyboard.up('ArrowRight');

  const dodgeStart = a.last();
  await a.page.keyboard.down('d');
  await a.page.keyboard.press('ControlLeft');
  const dodge = await until(() => a.messages.find(m => m.tick > dodgeStart.tick && m.own?.fight.evade.active));
  await a.page.keyboard.up('d');
  assert(dodge.own.motion.vx > 3, 'side input directed the dodge');
  const dodgeRemote = await until(() => b.messages.find(m => m.tick === dodge.tick));
  assert(dodgeRemote.actors.find(actor => actor.id === a.id)?.evading);
  await a.page.locator('#evade-recharge[data-state=recovering]').waitFor({ state: 'visible' });
  await a.page.locator('#evade-recharge[data-state=ready]').waitFor({ state: 'visible' });

  await b.page.bringToFront();
  if (await b.page.locator('#pause').isVisible()) await b.page.locator('#resume').click();
  const second = b.last().own.motion.z;
  await b.page.keyboard.down('ArrowUp');
  await until(() => b.last().own.motion.z < second - 3);
  await b.page.keyboard.up('ArrowUp');
  console.log('Flight, landing, Escape and blur verified');
  const secondMove = b.last();
  const otherView = await until(() => a.messages.find(m => m.type === 'snapshot' && m.tick === secondMove.tick));
  assert.equal(otherView.actors.find(actor => actor.id === b.id)?.z, secondMove.own.motion.z);
  await b.page.keyboard.press('Space');
  await until(() => b.last().own.motion.mode === 'flight');
  await b.page.keyboard.down('c');
  await until(() => b.last().own.motion.mode === 'glide');
  await b.page.keyboard.up('c');
  if (b.last().own.motion.mode !== 'ground') {
    await b.page.keyboard.press('Space');
    await until(() => b.last().own.motion.mode === 'ground');
  }

  const yaw = b.last().own.motion.yaw;
  await b.page.evaluate(() => {
    const canvas = document.querySelector('#world');
    if (document.pointerLockElement !== canvas) {
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 1, bubbles: true }));
    }
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 82, movementY: -30 }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 1 }));
  });
  await until(() => Math.abs(b.last().own.motion.yaw - yaw) > .09);
  const frames = await b.page.evaluate(async () => {
    const deltas = [];
    let past = await new Promise(requestAnimationFrame);
    for (let i = 0; i < 50; i++) {
      const now = await new Promise(requestAnimationFrame);
      deltas.push(now - past);
      past = now;
    }
    return deltas;
  });
  frames.sort((x, y) => x - y);
  const graphics = await b.page.locator('#world').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { pixels: canvas.width + 'x' + canvas.height,
      renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) };
  });
  const serverMetrics = await (await fetch('http://127.0.0.1:' + server.port + '/health')).json();
  console.log(JSON.stringify({ chromium: browser.version(), viewport: '800x550', ...graphics, samples: frames.length,
    medianFrameMs: frames[25], p95FrameMs: frames[47], serverMetrics }));
  assert.deepEqual(errors, []);
});

