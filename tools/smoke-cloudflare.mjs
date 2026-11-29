import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const origin = new URL(process.argv[2]).origin;
const browserPath = process.env.DRAGON_BROWSER ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome'
].find(existsSync);
const health = await fetch(origin + '/health');
assert(health.ok);
assert.equal((await health.json()).protocol, 2);
const browser = await chromium.launch({ executablePath: browserPath, headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read) {
  for (let i = 0; i < 160; i++) {
    const value = read();
    if (value) return value;
    await sleep(60);
  }
  throw new Error('Timed out: ' + read);
}
async function join(name) {
  const context = await browser.newContext({ viewport: { width: 850, height: 620 } });
  const page = await context.newPage();
  const snapshots = [];
  let id;
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/world')) return;
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(String(payload));
      if (message.type === 'welcome') id = message.id;
      if (message.type === 'snapshot') snapshots.push(message);
    });
  });
  await page.goto(origin);
  await page.locator('#name').fill(name);
  await page.getByRole('button', { name: 'Hatch on the island' }).click();
  await page.locator('#hud').waitFor({ state: 'visible' });
  await until(() => id && snapshots.length);
  return { id, page, snapshots };
}
try {
  const a = await join('Deploy test A');
  const b = await join('Deploy test B');
  assert.notEqual(a.id, b.id);
  await until(() => a.snapshots.at(-1)?.actors.some(actor => actor.id === b.id)
    && b.snapshots.at(-1)?.actors.some(actor => actor.id === a.id));
  await a.page.bringToFront();
  await sleep(160);
  if (await a.page.locator('#pause').isVisible()) await a.page.locator('#resume').click();
  const start = a.snapshots.at(-1).own.motion;
  await a.page.keyboard.down('w');
  const moved = await until(() => {
    const state = a.snapshots.at(-1);
    return Math.hypot(state.own.motion.x - start.x, state.own.motion.z - start.z) > 1.5 && state;
  });
  await a.page.keyboard.up('w');
  const mirror = await until(() => b.snapshots.find(frame => frame.tick === moved.tick));
  const actor = mirror.actors.find(entry => entry.id === a.id);
  assert.equal(actor?.x, moved.own.motion.x);
  assert.equal(actor?.z, moved.own.motion.z);
  console.log('Two browser guests joined ' + origin + ' and saw identical movement on tick ' + moved.tick);
} finally {
  await browser.close();
}
