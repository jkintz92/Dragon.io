import { COMBAT, ISLAND, MOTION } from '../../../packages/shared/src/tuning.ts';
import { NEEDS, REGION_IDS, REGIONS, SPECIES } from '../../../packages/shared/src/survival.ts';
import type { Region } from '../../../packages/shared/src/survival.ts';
import type { Rank, Recap } from '../../../packages/shared/src/protocol.ts';
import type { Palette } from '../../../packages/shared/src/tuning.ts';
import { terrainHeight, waterLevel } from '../../../packages/shared/src/world.ts';
import { STEP } from '../../../packages/shared/src/movement.ts';
import { Controls, loadSettings } from './game/controls.ts';
import { View } from './game/view.ts';
import { WorldClient } from './net/world-client.ts';
import './style.css';

function element<T extends HTMLElement>(id: string) { return document.getElementById(id) as T; }
const canvas = element<HTMLCanvasElement>('world');
const lobby = element('lobby'), hud = element('hud'), pause = element('pause'), notice = element('notice');
const resume = element<HTMLButtonElement>('resume');
const join = element<HTMLButtonElement>('join-button');
const form = element<HTMLFormElement>('join');
const picker = element<HTMLSelectElement>('region');
const recapPanel = element('recap');
const rehatch = element<HTMLButtonElement>('rehatch');
const rankList = element('ranking');
let latestRanks: Rank[] = [], ownId = '', rankOpen = false, rankingKey = '';
let hatchChoice: { name: string; palette: Palette; region: Region } | null = null;
let noticeTimer: number | undefined;
const kg = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
for (const key of REGION_IDS) picker.add(new Option(REGIONS[key].name, key));
const map = element<HTMLCanvasElement>('region-map');
const mapContext = map.getContext('2d');
const terrain = mapContext?.createImageData(map.width, map.height);
const mapScale = 4.15, mapCenterX = map.width / 2, mapCenterZ = map.height / 2;
if (terrain) {
  for (let row = 0; row < map.height; row++) for (let column = 0; column < map.width; column++) {
    const x = (column - mapCenterX) * mapScale, z = (row - mapCenterZ) * mapScale;
    const height = terrainHeight(x, z), water = waterLevel(x, z);
    const index = (row * map.width + column) * 4;
    const shade = Math.max(0, Math.min(height, 94)) * .66;
    const gradient = (terrainHeight(x + 2, z + 2) - height) * 1.7;
    const color = height < water ? [39, 77, 78]
      : height < water + 2 ? [183, 163, 116] : [79 + shade + gradient, 103 + shade * .65 + gradient, 66 + shade * .68 + gradient];
    terrain.data.set([...color, 255], index);
  }
}
function drawRegion(selected: Region) {
  element('region-map-caption').textContent = REGIONS[selected].name;
  if (!mapContext || !terrain) return;
  mapContext.putImageData(terrain, 0, 0);
  for (const region of REGION_IDS) {
    const site = REGIONS[region];
    mapContext.beginPath();
    mapContext.arc(mapCenterX + site.x / mapScale, mapCenterZ + site.z / mapScale, region === selected ? 6 : 3, 0, Math.PI * 2);
    mapContext.lineWidth = region === selected ? 2 : 1;
    mapContext.fillStyle = region === selected ? '#f4cf91' : '#d8d3b1';
    mapContext.strokeStyle = '#282c23';
    mapContext.fill();
    mapContext.stroke();
  }
}
function describeChoices() {
  const selected = new FormData(form);
  element('species-trait').textContent = SPECIES[selected.get('palette') as Palette].trait;
  element('region-detail').textContent = REGIONS[picker.value as Region].description;
  drawRegion(picker.value as Region);
}
form.addEventListener('change', describeChoices);
describeChoices();

function showRanks() {
  const rows = latestRanks.slice(0, rankOpen ? latestRanks.length : 10);
  const index = latestRanks.findIndex(row => row.id === ownId);
  const key = JSON.stringify(rows.map(row => [row.id, kg.format(row.kg), row.stage])) + index + ownId;
  if (key === rankingKey) return;
  rankingKey = key;
  rankList.replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = row.name + ' · ' + SPECIES[row.palette].name;
    const score = document.createElement('small');
    score.textContent = kg.format(row.kg) + ' kg · ' + row.stage;
    item.classList.toggle('you', row.id === ownId);
    item.append(name, score);
    return item;
  }));
  element('personal-rank').textContent = index >= 0 ? 'Your rank · #' + (index + 1) + ' of ' + latestRanks.length : '';
}
function expandRanks(open: boolean) {
  rankOpen = open;
  element('leaderboard').classList.toggle('expanded', open);
  showRanks();
}
window.addEventListener('keydown', event => {
  if (event.code !== 'Tab' || !ready || !controls.active) return;
  event.preventDefault();
  if (!event.repeat) expandRanks(true);
});
window.addEventListener('keyup', event => { if (event.code === 'Tab') expandRanks(false); });
window.addEventListener('blur', () => expandRanks(false));
const settings = loadSettings();
const health = element<HTMLProgressElement>('health'), stamina = element<HTMLProgressElement>('stamina');
const breath = element<HTMLProgressElement>('breath');
health.max = COMBAT.healthMax;
stamina.max = MOTION.staminaMax;
element<HTMLProgressElement>('hunger').max = NEEDS.reserve;
element<HTMLProgressElement>('hydration').max = NEEDS.reserve;
breath.max = COMBAT.breathMax;
const hit = element('hit');
let flash = 0;
let ready = false;
let previousHealth: number | null = null;
const network = new WorldClient({
  connection(state, welcome) {
    if (state === 'connecting') {
      join.disabled = true;
      notice.textContent = 'Connecting to the island…';
    } else if (state === 'ready') {
      ready = true;
      previousHealth = null;
      controls.yaw = welcome?.yaw ?? 0;
      controls.pitch = .01;
      controls.clear();
      lobby.hidden = true;
      recapPanel.hidden = true;
      const spawn = element('spawn-notice');
      spawn.hidden = welcome?.region === hatchChoice?.region;
      if (!spawn.hidden && welcome) {
        spawn.textContent = 'Hatched in ' + REGIONS[welcome.region].name + ' while your chosen region was unsafe.';
        clearTimeout(noticeTimer);
        noticeTimer = window.setTimeout(() => { spawn.hidden = true; }, 7500);
      }
      hud.hidden = false;
      pause.hidden = controls.active;
      if (!controls.active) resume.focus();
      notice.textContent = '';
    } else {
      returnToLobby('Connection closed. Enter the island to try again.');
    }
  },
  snapshot({ own, players, ranks }) {
    health.max = own.healthMax;
    health.value = own.health;
    element<HTMLProgressElement>('hunger').value = own.hunger;
    element<HTMLProgressElement>('hydration').value = own.hydration;
    const meter = element<HTMLProgressElement>('growth');
    meter.value = own.progress;
    meter.title = own.nextStage ? 'Progress to ' + own.nextStage : 'Elder growth continues';
    element('growth-stage').textContent = own.stage + ' · ' + kg.format(own.kg) + ' kg';
    const hint = element('interaction');
    hint.hidden = !own.interaction;
    if (own.interaction) element('interaction-text').textContent =
      (own.interaction.kind === 'feed' ? 'Feed on ' : 'Drink at ') + own.interaction.name;
    ownId = own.id;
    latestRanks = ranks;
    showRanks();
    stamina.value = own.motion.stamina;
    breath.value = own.breathEnergy;
    if (previousHealth !== null && own.health < previousHealth - .5) flash = .65;
    previousHealth = own.health;
    const mode = own.motion.mode;
    element('mode').textContent = { ground: 'Grounded', flight: 'Powered flight', glide: 'Gliding', landing: 'Assisted landing' }[mode];
    element('flight-hint').textContent = { ground: 'Take off', flight: 'Land', glide: 'Land', landing: 'Cancel landing' }[mode];
    element('players').textContent = players + (players === 1 ? ' dragon online' : ' dragons online');
    element('edge').hidden = Math.hypot(own.motion.x, own.motion.z) < ISLAND.oceanLimit - 43;
  },
  defeat(recap) { showRecap(recap); },
  error(message) { if (!ready) returnToLobby(message); }
});
const controls = new Controls(canvas, settings, () => {
  pause.hidden = !ready;
  expandRanks(false);
  if (ready) resume.focus();
}, () => { network.send({ yaw: controls.yaw, pitch: controls.pitch, forward: 0, side: 0, buttons: 0 }); });

function showRecap(recap: Recap) {
  ready = false;
  controls.pause();
  hud.hidden = true;
  lobby.hidden = true;
  recapPanel.hidden = false;
  rehatch.disabled = false;
  element('recap-cause').textContent = recap.cause === 'combat' ? 'Defeated by ' + recap.by
    : recap.cause === 'starvation' ? 'You starved.' : 'You died of dehydration.';
  const duration = Math.floor(recap.seconds);
  const values = [
    ['Life span', Math.floor(duration / 60) + 'm ' + (duration % 60) + 's'],
    ['Final mass', kg.format(recap.kg) + ' kg'],
    ['Growth stage', recap.stage], ['Peak rank', '#' + recap.peakRank], ['Kills', String(recap.kills)]
  ];
  element('recap-stats').replaceChildren(...values.flatMap(([key, value]) => {
    const label = document.createElement('dt'), text = document.createElement('dd');
    label.textContent = key;
    text.textContent = value;
    return [label, text];
  }));
  rehatch.focus();
}

function returnToLobby(message: string) {
  ready = false;
  controls.pause();
  lobby.hidden = false;
  recapPanel.hidden = true;
  hud.hidden = true;
  join.disabled = false;
  notice.textContent = message;
  join.focus();
}
form.addEventListener('submit', e => {
  e.preventDefault();
  if (join.disabled) return;
  const values = new FormData(form);
  join.disabled = true;
  notice.textContent = 'Hatching…';
  controls.enable();
  hatchChoice = { name: String(values.get('name') ?? ''), palette: values.get('palette') as Palette, region: picker.value as Region };
  network.connect(hatchChoice.name, hatchChoice.palette, hatchChoice.region);
});
rehatch.addEventListener('click', () => {
  if (!hatchChoice || rehatch.disabled) return;
  rehatch.disabled = true;
  controls.enable();
  network.connect(hatchChoice.name, hatchChoice.palette, hatchChoice.region);
});
element('change').addEventListener('click', () => returnToLobby(''));
resume.addEventListener('click', () => {
  pause.hidden = true;
  controls.enable();
});
const sense = element<HTMLInputElement>('sense'), fov = element<HTMLInputElement>('fov');
const invert = element<HTMLInputElement>('invert'), shadows = element<HTMLInputElement>('shadows');
const resolution = element<HTMLSelectElement>('resolution');
sense.value = String(settings.sensitivity);
fov.value = String(settings.fov);
invert.checked = settings.invert;
shadows.checked = settings.shadows;
resolution.value = settings.resolution;
for (const setting of [sense, fov, invert, shadows, resolution]) {
  setting.addEventListener('input', () => {
    Object.assign(settings, { sensitivity: +sense.value, fov: +fov.value, invert: invert.checked, shadows: shadows.checked,
      resolution: resolution.value as typeof settings.resolution });
    try { localStorage.setItem('dragon-controls-v1', JSON.stringify(settings)); } catch { /* Optional storage. */ }
  });
}

try {
  const view = new View(canvas);
  let last = performance.now(), lastDraw = 0;
  setInterval(() => {
    if (ready) network.send(controls.read());
  }, STEP * 1000);
  function frame(now: number) {
    const dt = Math.min(.075, Math.max(0, (now - last) / 1000));
    last = now;
    flash = Math.max(0, flash - dt * 2.4);
    hit.style.opacity = String(flash);
    const drawInterval = document.hasFocus() && ready ? 0 : 1000 / 24;
    if (now - lastDraw >= drawInterval) {
      const renderDt = Math.min(.1, (now - lastDraw) / 1000);
      view.draw(network.sample(now), network.food, network.own?.id, controls, renderDt, now / 1000);
      lastDraw = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  notice.textContent = 'This game needs a desktop browser with WebGL 2 and hardware acceleration enabled.';
  join.disabled = true;
}

