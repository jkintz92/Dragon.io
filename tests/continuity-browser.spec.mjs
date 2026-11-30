import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../dist/apps/server/src/net/server.js';

const browserPath = process.env.DRAGON_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(existsSync);
const wait = ms => new Promise(done => setTimeout(done, ms));
async function eventually(check, message) {
  for (let i = 0; i < 100; i++) {
    const result = check();
    if (result) return result;
    await wait(65);
  }
  throw new Error(message);
}

test('the browser restores the same saved dragon and preferences after restart', { timeout: 125000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'dragon-browser-'));
  const options = { port: 0, capacity: 2, storage: join(directory, 'island.sqlite'), staticRoot: resolve('apps/client/dist'),
    rules: { logoutSeconds: 3, combatSeconds: 2, reconnectSeconds: 16, checkpointSeconds: 2 } };
  let server = await serve(options);
  t.after(async () => {
    await server.close();
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  });
  assert(browserPath);
  let browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  t.after(() => browser.close());
  let origin = 'http://127.0.0.1:' + server.port;
  let context = await browser.newContext({ viewport: { width: 920, height: 690 } });
  const errors = [];
  async function observe(profile) {
    const page = await profile.newPage();
    await page.addInitScript(() => localStorage.setItem('dragon-controls-v1', '{"shadows":false,"resolution":"reduced"}'));
    await page.addInitScript(() => localStorage.setItem('dragon-keymap-v1',
      JSON.stringify({ flight: 'KeyF', breath: 'Space', evade: 'KeyX', scent: 'KeyJ' })));
    const snapshots = [], events = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
      const event = JSON.parse(String(payload));
      if (event.type === 'snapshot') snapshots.push(event);
      else events.push(event);
    }));
    await page.goto(origin);
    return { page, snapshots, events };
  }

  const first = await observe(context);
  await first.page.locator('#name').fill('Marshlight');
  await first.page.getByRole('button', { name: 'Hatch on the island' }).click();
  const initial = await eventually(() => first.snapshots.at(-1), 'initial life');
  assert.equal(initial.own.kg, 12);
  for (const [action, label] of [['flight', 'Space'], ['breath', 'LMB'], ['evade', 'Left Ctrl'], ['scent', 'J']]) {
    assert.equal(await first.page.locator('#hud [data-key="' + action + '"]').textContent(), label);
  }
  const cookie = (await context.cookies(origin)).find(c => c.name === 'dragon_guest');
  assert(cookie?.httpOnly && cookie.sameSite === 'Strict');
  assert(!await first.page.evaluate(() => document.cookie.includes('dragon_guest')));

  const sameGuest = await observe(context);
  await sameGuest.page.locator('#continue-dragon').click();
  await sameGuest.page.getByRole('status').filter({ hasText: /another tab/ }).waitFor({ state: 'visible' });
  assert(!sameGuest.snapshots.length);
  await sameGuest.page.close();

  await first.page.bringToFront();
  if (!(await first.page.locator('#pause').isVisible())) await first.page.keyboard.press('Escape');
  await first.page.locator('#open-map').click();
  await first.page.locator('#travel-map').waitFor({ state: 'visible' });
  mkdirSync('artifacts', { recursive: true });
  await first.page.screenshot({ path: 'artifacts/dragon-travel-map.png' });
  await first.page.locator('#close-map').click();
  await first.page.keyboard.press('Escape');
  await first.page.locator('#key-settings summary').click();
  await first.page.getByRole('button', { name: 'Rebind Takeoff / land' }).click();
  await first.page.keyboard.press('w');
  assert.match(await first.page.locator('#key-status').innerText(), /already used/);
  await first.page.keyboard.press('t');
  assert.match(await first.page.locator('#key-status').innerText(), /bound to T/);
  await first.page.locator('#key-settings summary').click();
  await first.page.locator('#safe-logout').click();
  await eventually(() => first.snapshots.at(-1)?.own.logoutSeconds !== undefined, 'logout countdown');
  await first.page.locator('#resume').click();
  await first.page.keyboard.down('w');
  await eventually(() => first.events.findLast(m => m.type === 'logout-denied'), 'movement cancelled logout');
  await first.page.keyboard.up('w');
  await wait(450);

  await first.page.keyboard.press('Escape');
  await first.page.locator('#safe-logout').click();
  await first.page.locator('#continue-dragon').waitFor({ state: 'visible' });
  assert(first.events.some(m => m.type === 'saved'));
  const newProfile = await context.storageState();
  const last = first.snapshots.at(-1).own;
  // Stop and reopen both the actual browser and the standalone server.
  await browser.close();
  const port = server.port;
  await server.close();
  server = await serve({ ...options, port });
  origin = 'http://127.0.0.1:' + server.port;
  browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding'] });
  context = await browser.newContext({ storageState: newProfile });
  const restored = await observe(context);
  await restored.page.locator('#continue-dragon').click();
  const resumed = await eventually(() => restored.snapshots[0], 'continued life after both restarts');
  assert.equal(resumed.own.id, initial.own.id);
  assert.equal(resumed.own.kg, last.kg);
  assert.equal(await restored.page.locator('#hud [data-key=flight]').innerText(), 'T');
  await restored.page.bringToFront();
  await restored.page.locator('#hud').waitFor({ state: 'visible' }).catch(async error => {
    throw new Error('Restored HUD hidden. Notice: ' + await restored.page.locator('#notice').textContent()
      + ' Recent events: ' + JSON.stringify(restored.events.slice(-3).map(event => [event.type, event.code, event.message, event.recap?.cause]))
      + ' Browser errors: ' + errors.join(', '), { cause: error });
  });
  if (await restored.page.locator('#pause').isVisible()) await restored.page.locator('#resume').click();
  await restored.page.keyboard.down('t');
  await eventually(() => restored.snapshots.some(frame => frame.own.motion.mode === 'flight'), 'rebound flight action');
  await restored.page.keyboard.up('t');
  await restored.page.close();
  const reconnect = await observe(context);
  await reconnect.page.getByRole('button', { name: 'Reconnect to your dragon' }).click();
  const reattached = await eventually(() => reconnect.snapshots[0], 'reconnected life');
  assert.equal(reattached.own.id, initial.own.id);
  assert.deepEqual(errors, []);
});
