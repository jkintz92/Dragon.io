import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../dist/apps/server/src/net/server.js';
import { sqlite } from '../dist/apps/server/src/net/store.js';
import { Arena } from '../dist/apps/server/src/simulation/arena.js';
import { ENV } from '../dist/packages/shared/src/environment.js';
import { NETWORK } from '../dist/packages/shared/src/tuning.js';

const browserPath = process.env.DRAGON_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(path => existsSync(path));

async function until(read) {
  for (let i = 0; i < 140; i++) {
    const result = read();
    if (result) return result;
    await new Promise(done => setTimeout(done, 60));
  }
  throw new Error('Timed out waiting for ' + read);
}

test('two browser guests hatch in Frostpeak and see the same night, rain and static island map', { timeout: 70000 }, async () => {
  assert(browserPath, 'Set DRAGON_BROWSER to an installed Chromium executable');
  const directory = mkdtempSync(join(tmpdir(), 'dragon-weather-'));
  const path = join(directory, 'island.sqlite');
  const arena = new Arena();
  arena.tick = (10 * ENV.weatherSeconds + 18) * NETWORK.tickHz;
  const store = sqlite(path);
  store.save(JSON.stringify({ version: 1, world: arena.exportState(), guests: [] }));
  store.close();
  const server = await serve({ port: 0, staticRoot: resolve('apps/client/dist'), storage: path });
  const software = process.env.DRAGON_SOFTWARE_RENDERER === '1';
  const browser = await chromium.launch({ executablePath: browserPath, headless: true,
    args: ['--enable-unsafe-swiftshader', ...(software ? ['--use-angle=swiftshader'] : []),
      '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  try {
    const errors = [];
    async function hatch(name) {
      const context = await browser.newContext({ viewport: { width: 900, height: 650 } });
      if (software) await context.addInitScript(() => localStorage.setItem('dragon-controls-v1', '{"shadows":false}'));
      const page = await context.newPage(), snapshots = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text());
      });
      page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
        const message = JSON.parse(String(payload));
        if (message.type === 'snapshot') snapshots.push(message);
        if (message.type === 'welcome') assert.equal(message.region, 'frostpeak');
      }));
      await page.goto('http://127.0.0.1:' + server.port);
      await page.locator('#region').selectOption('frostpeak');
      await page.locator('#name').fill(name);
      await page.getByRole('button', { name: 'Hatch on the island' }).click();
      await page.locator('#weather-indicator[aria-label=rain]').waitFor();
      return { page, snapshots };
    }
    const first = await hatch('Rill'), second = await hatch('Cloud');
    const frame = await until(() => first.snapshots.find(s => s.players === 2));
    const matching = await until(() => second.snapshots.find(s => s.tick === frame.tick));
    assert.deepEqual(matching.island.sky, frame.island.sky);
    assert(frame.island.sky.phase > .82);
    assert.equal(frame.island.sky.weather, 'rain');
    assert.notEqual(frame.own.id, matching.own.id);

    mkdirSync('artifacts', { recursive: true });
    await first.page.bringToFront();
    if (await first.page.locator('#pause').isVisible()) await first.page.locator('#resume').click();
    await first.page.evaluate(() => new Promise(done => {
      let frames = 0;
      const draw = () => ++frames >= 45 ? done() : requestAnimationFrame(draw);
      requestAnimationFrame(draw);
    }));
    await first.page.screenshot({ path: 'artifacts/dragon-frostpeak-at-night.png' });
    await first.page.keyboard.press('m');
    const map = first.page.locator('#travel-map');
    await map.waitFor({ state: 'visible' });
    const beforeZoom = await map.evaluate(canvas => canvas.toDataURL());
    await first.page.getByRole('button', { name: 'Center on dragon' }).click();
    assert.notEqual(await map.evaluate(canvas => canvas.toDataURL()), beforeZoom);
    await first.page.screenshot({ path: 'artifacts/dragon-frostpeak-map.png' });
    await first.page.getByRole('button', { name: 'Return to flight' }).click();
    await first.page.keyboard.down('w');
    try {
      const moving = await until(() => first.snapshots.find(s => Math.hypot(s.own.motion.vx, s.own.motion.vz) > 3));
      const observer = await until(() => second.snapshots.find(s => s.tick === moving.tick));
      assert.equal(observer.actors.find(actor => actor.id === moving.own.id)?.z, moving.own.motion.z);
    } finally { await first.page.keyboard.up('w'); }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await server.close();
    for (const suffix of ['', '-shm', '-wal']) rmSync(path + suffix, { force: true });
    rmdirSync(directory);
  }
});
