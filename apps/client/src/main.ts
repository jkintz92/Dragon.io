import { COMBAT, ISLAND, MOTION } from '../../../packages/shared/src/tuning.ts';
import { LAVA, RIVERS, SHELTERS, THERMALS } from '../../../packages/shared/src/environment.ts';
import { LAKES, NEEDS, REGION_IDS, REGIONS, SPECIES } from '../../../packages/shared/src/survival.ts';
import type { Region } from '../../../packages/shared/src/survival.ts';
import type { Cosmetic, GuestProfile, Motion, Rank, Recap } from '../../../packages/shared/src/protocol.ts';
import type { Palette } from '../../../packages/shared/src/tuning.ts';
import type { Point } from '../../../packages/shared/src/world.ts';
import { angleDelta, clamp, terrainHeight, waterLevel } from '../../../packages/shared/src/world.ts';
import { STEP } from '../../../packages/shared/src/movement.ts';
import { canBind, Controls, defaultBindings, keyName, loadSettings } from './game/controls.ts';
import type { ControlAction } from './game/controls.ts';
import { IslandAudio } from './game/audio.ts';
import { View } from './game/view.ts';
import { WorldClient } from './net/world-client.ts';
import './style.css';

function element<T extends HTMLElement>(id: string) { return document.getElementById(id) as T; }
const canvas = element<HTMLCanvasElement>('world');
const lobby = element('lobby'), hud = element('hud'), pause = element('pause'), notice = element('notice');
const resume = element<HTMLButtonElement>('resume');
const join = element<HTMLButtonElement>('join-button');
const form = element<HTMLFormElement>('join');
const continueDragon = element<HTMLButtonElement>('continue-dragon');
const cosmetic = element<HTMLSelectElement>('cosmetic');
const sound = new IslandAudio();
const mapPanel = element('map-panel');
const lookoutControls = element('lookout-controls');
const logoutMeter = element<HTMLProgressElement>('logout-meter');
const threatCue = element('threat-cue'), recharge = element('evade-recharge');
let guest: GuestProfile | undefined;
let lastLookout: Point | undefined;
let lastAudio = { breath: 0, bite: 0 };
let waitingToLogout = false;
let firing = false;
let previousRoar = 0;
let lastMotionCue = -Infinity;
const sounding = new Set<string>();
let scentKey = '';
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
const mapBase = document.createElement('canvas');
mapBase.width = map.width;
mapBase.height = map.height;
const terrain = mapContext?.createImageData(map.width, map.height);
const mapScale = ISLAND.extent * 2 / map.height, mapCenterX = map.width / 2, mapCenterZ = map.height / 2;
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
if (terrain) mapBase.getContext('2d')?.putImageData(terrain, 0, 0);
const minimap = element<HTMLCanvasElement>('minimap');
const mini = minimap.getContext('2d');
function drawMinimap(position: Motion) {
  if (!mini) return;
  const center = minimap.width / 2;
  const zoom = minimap.width / 380;
  const xAt = (x: number) => center + (x - position.x) * zoom;
  const zAt = (z: number) => center + (z - position.z) * zoom;
  mini.fillStyle = '#274d4e';
  mini.fillRect(0, 0, minimap.width, minimap.height);
  mini.drawImage(mapBase, xAt(-mapCenterX * mapScale), zAt(-mapCenterZ * mapScale),
    map.width * mapScale * zoom, map.height * mapScale * zoom);
  mini.strokeStyle = '#75abb0';
  mini.lineCap = 'round';
  mini.lineWidth = 2;
  for (const river of RIVERS) {
    mini.beginPath();
    river.points.forEach(([x, z], i) => i ? mini.lineTo(xAt(x), zAt(z)) : mini.moveTo(xAt(x), zAt(z)));
    mini.stroke();
  }
  for (const lake of LAKES) {
    mini.beginPath();
    mini.arc(xAt(lake.x), zAt(lake.z), 2.6, 0, Math.PI * 2);
    mini.fillStyle = '#9ad9d7';
    mini.fill();
  }
  mini.save();
  mini.translate(center, center);
  mini.rotate(position.yaw);
  mini.beginPath();
  mini.moveTo(0, -10);
  mini.lineTo(6, 7);
  mini.lineTo(0, 4);
  mini.lineTo(-6, 7);
  mini.closePath();
  mini.fillStyle = '#fff0c5';
  mini.strokeStyle = '#243229';
  mini.lineWidth = 2;
  mini.stroke();
  mini.fill();
  mini.restore();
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

const rankColors: Record<Palette, string> = {
  ember: '#f5a187', jade: '#aed18e', storm: '#9ab7ea', ash: '#bcb3c6', frost: '#e0f4fa'
};
function showRanks() {
  const rows = latestRanks.slice(0, rankOpen ? latestRanks.length : 10);
  const index = latestRanks.findIndex(row => row.id === ownId);
  const key = JSON.stringify(rows.map(row => [row.id, row.name, row.palette, row.ai, kg.format(row.kg)])) + index + ownId;
  if (key === rankingKey) return;
  rankingKey = key;
  rankList.replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    const entry = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = row.name + (row.ai ? ' [AI]' : '');
    name.style.setProperty('--dragon-color', rankColors[row.palette]);
    const score = document.createElement('small');
    score.textContent = kg.format(row.kg) + ' kg';
    item.classList.toggle('you', row.id === ownId);
    entry.append(name, score);
    item.append(entry);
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
  if (ready && !event.repeat && (controls.active || !mapPanel.hidden) && controls.matches('map', event.code)) {
    event.preventDefault();
    setMap(mapPanel.hidden);
    return;
  }
  if (event.code === 'Escape' && !mapPanel.hidden) {
    event.preventDefault();
    mapPanel.hidden = true;
    pause.hidden = false;
    resume.focus();
    return;
  }
  if (event.code !== 'Tab' || !ready || !controls.active) return;
  event.preventDefault();
  if (!event.repeat) expandRanks(true);
});
window.addEventListener('keyup', event => { if (event.code === 'Tab') expandRanks(false); });
window.addEventListener('blur', () => expandRanks(false));
const travelMap = element<HTMLCanvasElement>('travel-map');
const mapZoom = { scale: 1, x: 0, z: 0 };
function zoomMap(change: number) {
  mapZoom.scale = clamp(mapZoom.scale * change, 1, 6);
  panMap(0, 0);
}
function panMap(x: number, z: number) {
  const margin = (mapZoom.scale - 1) / 2;
  mapZoom.x = clamp(mapZoom.x + x, -travelMap.width * margin, travelMap.width * margin);
  mapZoom.z = clamp(mapZoom.z + z, -travelMap.height * margin, travelMap.height * margin);
  drawTravelMap();
}
travelMap.addEventListener('wheel', event => {
  event.preventDefault();
  zoomMap(event.deltaY < 0 ? 1.25 : .8);
}, { passive: false });
travelMap.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  travelMap.setPointerCapture(event.pointerId);
});
travelMap.addEventListener('pointermove', event => {
  if (!travelMap.hasPointerCapture(event.pointerId)) return;
  panMap(event.movementX * travelMap.width / travelMap.clientWidth, event.movementY * travelMap.height / travelMap.clientHeight);
});
mapPanel.addEventListener('keydown', event => {
  const delta: Record<string, [number, number]> = { ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowUp: [0, 32], ArrowDown: [0, -32] };
  const step = delta[event.key];
  if (step) {
    event.preventDefault();
    panMap(...step);
  }
});
element('map-zoom-in').addEventListener('click', () => zoomMap(1.5));
element('map-zoom-out').addEventListener('click', () => zoomMap(1 / 1.5));
element('map-center').addEventListener('click', () => {
  const me = network.own?.motion;
  if (!me) return;
  mapZoom.scale = Math.max(2.5, mapZoom.scale);
  mapZoom.x = -me.x / mapScale * travelMap.width / map.width * mapZoom.scale;
  mapZoom.z = -me.z / mapScale * travelMap.height / map.height * mapZoom.scale;
  panMap(0, 0);
});
function drawTravelMap() {
  const context = travelMap.getContext('2d');
  if (!context || !terrain) return;
  const { width, height } = travelMap, zoom = mapZoom.scale;
  const sx = width / map.width * zoom, sz = height / map.height * zoom;
  const mapX = (x: number) => width / 2 + x / mapScale * sx + mapZoom.x;
  const mapZ = (z: number) => height / 2 + z / mapScale * sz + mapZoom.z;
  context.drawImage(map, mapX(-mapCenterX * mapScale), mapZ(-mapCenterZ * mapScale), width * zoom, height * zoom);
  context.strokeStyle = '#5eabb8';
  context.lineWidth = 1.5;
  for (const river of RIVERS) {
    context.beginPath();
    river.points.forEach(([x, z], i) => i ? context.lineTo(mapX(x), mapZ(z)) : context.moveTo(mapX(x), mapZ(z)));
    context.stroke();
  }

  const regionLabels = REGION_IDS.map(key => ({ ...REGIONS[key], color: '#f1dfaa', bold: true }));
  const labels = [...regionLabels, ...LAKES.map(lake => ({ ...lake, color: '#82d5df' })),
    ...SHELTERS.map(shelter => ({ ...shelter, color: '#efbc82' })),
    ...THERMALS.map(thermal => ({ ...thermal, color: '#d6dfa9' })), { ...LAVA, color: '#ec9a64' }];
  const rectangles: { x: number; y: number; width: number; height: number }[] = [];
  const markerOffset = [[0, -7], [0, 15], [13, 4], [-13, 4], [16, -14], [-16, 19]];
  for (const feature of labels) {
    const x = mapX(feature.x), y = mapZ(feature.z);
    context.fillStyle = feature.color;
    context.beginPath();
    context.arc(x, y, 'bold' in feature ? 2 : 2.6, 0, Math.PI * 2);
    context.fill();
    if (x < 2 || y < 2 || x > width - 2 || y > height - 2) continue;
    context.font = 'bold' in feature ? 'bold 12px system-ui' : '10px system-ui';
    const textWidth = context.measureText(feature.name).width + 6;
    for (const [dx, dy] of markerOffset) {
      const left = x + dx - (dx === 0 ? textWidth / 2 : dx < 0 ? textWidth : 0);
      const top = y + dy - 10;
      if (left < 0 || top < 0 || left + textWidth > width || top + 13 > height
        || rectangles.some(box => left < box.x + box.width && left + textWidth > box.x && top < box.y + box.height && top + 13 > box.y)) continue;
      rectangles.push({ x: left, y: top, width: textWidth, height: 13 });
      context.lineWidth = 3;
      context.strokeStyle = '#153430';
      context.textAlign = 'left';
      context.strokeText(feature.name, left + 3, y + dy);
      context.fillText(feature.name, left + 3, y + dy);
      break;
    }
  }
  const position = network.own?.motion;
  if (!position) return;
  context.save();
  context.translate(mapX(position.x), mapZ(position.z));
  context.rotate(position.yaw);
  context.fillStyle = '#fff2c1';
  context.strokeStyle = '#21332c';
  context.beginPath();
  context.moveTo(0, -10);
  context.lineTo(7, 8);
  context.lineTo(0, 4);
  context.lineTo(-7, 8);
  context.closePath();
  context.stroke();
  context.fill();
  context.restore();
}

function setMap(open: boolean) {
  if (open) {
    controls.pause();
    pause.hidden = true;
    drawTravelMap();
    mapPanel.hidden = false;
    element('close-map').focus();
  } else {
    mapPanel.hidden = true;
    if (ready) controls.enable();
  }
}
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
let gameView: View | undefined;
const network = new WorldClient({
  connection(state, welcome) {
    if (state === 'connecting') {
      join.disabled = true;
      continueDragon.disabled = true;
      notice.textContent = 'Connecting to the island…';
    } else if (state === 'ready') {
      ready = true;
      previousHealth = null;
      lastAudio = { breath: 0, bite: 0 };
      previousRoar = 0;
      lastMotionCue = -Infinity;
      sounding.clear();
      waitingToLogout = false;
      lastLookout = undefined;
      lookoutControls.hidden = true;
      if (gameView) gameView.lookout = undefined;
      gameView?.combat.reset();
      controls.yaw = welcome?.yaw ?? 0;
      controls.pitch = .01;
      controls.clear();
      lobby.hidden = true;
      recapPanel.hidden = true;
      const spawn = element('spawn-notice');
      spawn.hidden = Boolean(welcome?.resuming || welcome?.region === hatchChoice?.region);
      if (!spawn.hidden && welcome) {
        spawn.textContent = 'Hatched in ' + REGIONS[welcome.region].name + ' while your chosen region was unsafe.';
        clearTimeout(noticeTimer);
        noticeTimer = window.setTimeout(() => { spawn.hidden = true; }, 7500);
      }
      if (welcome) hatchChoice = { name: welcome.name, region: welcome.region, palette: welcome.palette };
      hud.hidden = false;
      pause.hidden = controls.active;
      if (!controls.active) resume.focus();
      notice.textContent = '';
    } else {
      returnToLobby('Connection closed. Enter the island to try again.');
    }
  },
  snapshot({ own, ranks, actors, island }) {
    drawMinimap(own.motion);
    const sky = island.sky;
    const badge = element('weather-indicator');
    badge.textContent = { clear: sky.phase > .54 ? '☾' : '☀', clouds: '☁', rain: '☂', mist: '≋', gusts: '↠', snow: '❄' }[sky.weather];
    badge.title = sky.weather;
    badge.setAttribute('aria-label', sky.weather);
    const signals = element('field-signals');
    signals.hidden = !own.thermal && !own.shelter && !own.carrying;
    signals.textContent = [own.shelter ?? '', own.carrying ? 'Carrying prey' : '',
      own.thermal > .8 ? 'Updraft' : ''].filter(Boolean).join(' · ');
    const wheel = element('scent-wheel'), key = JSON.stringify(own.scent);
    if (scentKey !== key) {
      scentKey = key;
      wheel.hidden = !own.scent.length;
      wheel.replaceChildren(...own.scent.map(blip => {
        const marker = document.createElement('span');
        marker.textContent = { prey: '✦', food: '◆', water: '≈' }[blip.kind];
        marker.title = blip.kind;
        marker.dataset.octant = String(blip.octant);
        marker.classList.toggle('faint', !blip.strong);
        return marker;
      }));
    }
    if (!wheel.hidden) for (const el of wheel.children) {
      const marker = el as HTMLElement, angle = Number(marker.dataset.octant) * Math.PI / 4 - controls.yaw;
      marker.style.setProperty('--ox', Math.sin(angle) * 32 + 'px');
      marker.style.setProperty('--oy', -Math.cos(angle) * 32 + 'px');
    }
    for (const event of island.roars) {
      if (event.id <= previousRoar || event.age > .6) continue;
      previousRoar = event.id;
      const range = Math.hypot(event.x - own.motion.x, event.z - own.motion.z);
      const pan = Math.sin(Math.atan2(event.x - own.motion.x, own.motion.z - event.z) - controls.yaw);
      sound.roar(event.scale, range, pan);
    }
    const thisStrike = new Set<string>();
    for (const actor of actors) {
      const kind = actor.strike && actor.bite > .68 ? actor.strike : actor.breath ? 'breath' : null;
      if (!kind) continue;
      const key = actor.id + kind;
      thisStrike.add(key);
      if (sounding.has(key)) continue;
      const distance = Math.hypot(actor.x - own.motion.x, actor.z - own.motion.z, actor.y - own.motion.y);
      const pan = Math.sin(Math.atan2(actor.x - own.motion.x, own.motion.z - actor.z) - controls.yaw);
      sound.action(kind, actor.scale, distance, pan);
    }
    sounding.clear();
    for (const key of thisStrike) sounding.add(key);
    const motion = own.motion, speed = Math.hypot(motion.vx, motion.vz);
    const cue = own.drinking ? 'sip' : motion.mode === 'flight' ? 'flap' : motion.mode === 'ground' && speed > 2 ? 'step' : null;
    if (cue && sky.time - lastMotionCue > (cue === 'step' ? Math.max(.23, 1.55 / speed) : .55)) {
      lastMotionCue = sky.time;
      sound.action(cue, own.scale, 0, 0);
    }
    firing = Boolean(actors.find(a => a.id === own.id)?.breath);
    const damage = own.fight.damageDone;
    if (damage.bite > lastAudio.bite || damage.breath > lastAudio.breath) sound.impact(damage.bite > lastAudio.bite);
    lastAudio = damage;
    const quitting = own.logoutSeconds;
    element('logout-hud').hidden = quitting === undefined;
    const logoutText = element('logout-status');
    if (quitting !== undefined) {
      logoutMeter.value = logoutMeter.max - quitting;
      logoutText.textContent = 'Saving in ' + Math.ceil(quitting) + ' s. Moving or attacking cancels.';
      waitingToLogout = true;
    } else if (waitingToLogout) {
      logoutText.textContent = '';
      waitingToLogout = false;
    }
    if (!mapPanel.hidden) drawTravelMap();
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
    hint.dataset.kind = own.interaction?.kind ?? '';
    hint.classList.toggle('drinking', own.drinking);
    hint.classList.toggle('feeding', own.feeding);
    const meal = own.interaction?.kind === 'feed' ? own.interaction : null;
    element('meal-detail').hidden = !meal;
    if (meal) {
      const left = Math.max(1, Math.round(100 * meal.amount / meal.initial));
      element<HTMLProgressElement>('meal-left').value = left;
      element('meal-eaten-text').textContent = (100 - left) + '% eaten';
      element('meal-left-text').textContent = left + '% left';
    }
    element('injury-cues').hidden = !(own.injuries.left || own.injuries.right || own.injuries.burn || own.injuries.bleed || own.injuries.chill);
    element('injury-wing').hidden = !(own.injuries.left || own.injuries.right);
    element('injury-burn').hidden = !own.injuries.burn;
    element('injury-bleed').hidden = !own.injuries.bleed;
    element('injury-frost').hidden = !own.injuries.chill;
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
    element('flight-hint').textContent = { ground: 'Take off', flight: 'Land', glide: 'Land', landing: 'Cancel landing', swim: 'Take off' }[mode];
    element('edge').hidden = Math.hypot(own.motion.x, own.motion.z) < ISLAND.oceanLimit - 43;
  },
  defeat(recap, lookout) { showRecap(recap, lookout); },
  profile(value) { showGuest(value); },
  saved() { returnToLobby('Your dragon is safely saved.'); },
  logoutDenied(message) {
    waitingToLogout = false;
    element('logout-hud').hidden = true;
    element('logout-status').textContent = message;
  },
  error(message) { if (!ready) returnToLobby(message); else element('logout-status').textContent = message; }
});
const controls = new Controls(canvas, settings, () => {
  pause.hidden = !ready;
  expandRanks(false);
  if (ready) resume.focus();
}, () => { network.send({ yaw: controls.yaw, pitch: controls.pitch, forward: 0, side: 0, buttons: 0 }); });

function showRecap(recap: Recap, lookout?: Point) {
  lastLookout = lookout;
  mapPanel.hidden = true;
  element('spectate').hidden = !lookout;
  ready = false;
  controls.pause();
  hud.hidden = true;
  lobby.hidden = true;
  recapPanel.hidden = false;
  rehatch.disabled = false;
  element('recap-cause').textContent = recap.cause === 'combat' ? 'Defeated by ' + recap.by
    : recap.cause === 'hazard' ? 'Lost at ' + recap.by : recap.cause === 'starvation' ? 'You starved.' : 'You died of dehydration.';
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
  const best = guest?.records;
  if (best) {
    const summary = document.createElement('div');
    const label = document.createElement('dt'), value = document.createElement('dd');
    label.textContent = 'Guest best mass';
    value.textContent = kg.format(best.mass) + ' kg';
    summary.append(label, value);
    summary.style.display = 'contents';
    element('recap-stats').append(summary);
  }
  rehatch.focus();
}

function showGuest(value: GuestProfile) {
  guest = value;
  const returning = Boolean(value.dragon);
  element('returning').hidden = !returning;
  form.hidden = returning;
  continueDragon.disabled = false;
  continueDragon.firstChild!.textContent = value.state === 'away' ? 'Reconnect to your dragon ' : 'Continue dragon ';
  if (value.dragon) element('saved-dragon').textContent = value.dragon.name + ' · ' + kg.format(value.dragon.kg)
    + ' kg · ' + SPECIES[value.dragon.palette].name;
  element('abandon-dragon').hidden = value.state !== 'saved';
  element('last-recap').hidden = !value.recap || returning;
  cosmetic.value = value.cosmetic;
  for (const option of cosmetic.options) option.disabled = !value.unlocked.includes(option.value as Cosmetic);
  const stat = value.records;
  const entries = [['Best mass', kg.format(stat.mass) + ' kg'], ['Longest life', Math.floor(stat.seconds) + ' s'],
    ['Best rank', stat.rank ? '#' + stat.rank : '—'], ['Kills', String(stat.kills)], ['Deaths', String(stat.deaths)]];
  const bySpecies = Object.entries(stat.species);
  element('record-values').replaceChildren(...[...entries, ...bySpecies.map(([key, mass]) =>
    [SPECIES[key as Palette].name + ' best', kg.format(mass) + ' kg'])].flatMap(([key, value]) => {
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = key;
    detail.textContent = value;
    return [term, detail];
  }));
  element('achievements').textContent = value.achievements.length ? value.achievements.join(' · ') : 'Hunt your first prey to unlock Gilded horns.';
}


function returnToLobby(message: string) {
  ready = false;
  controls.pause();
  lobby.hidden = false;
  lookoutControls.hidden = true;
  mapPanel.hidden = true;
  if (gameView) gameView.lookout = undefined;
  recapPanel.hidden = true;
  hud.hidden = true;
  join.disabled = false;
  continueDragon.disabled = false;
  notice.textContent = message;
  if (guest?.dragon) continueDragon.focus(); else join.focus();
}
form.addEventListener('submit', e => {
  e.preventDefault();
  if (join.disabled) return;
  const values = new FormData(form);
  join.disabled = true;
  notice.textContent = 'Hatching…';
  sound.start();
  controls.enable();
  hatchChoice = { name: String(values.get('name') ?? ''), palette: values.get('palette') as Palette, region: picker.value as Region };
  network.connect(hatchChoice.name, hatchChoice.palette, hatchChoice.region);
});
function hatchAgain() {
  if (rehatch.disabled) return;
  if (!hatchChoice) {
    const values = new FormData(form);
    hatchChoice = { name: String(values.get('name') ?? ''), palette: values.get('palette') as Palette, region: picker.value as Region };
  }
  rehatch.disabled = true;
  controls.enable();
  sound.start();
  network.connect(hatchChoice.name, hatchChoice.palette, hatchChoice.region);
}
rehatch.addEventListener('click', hatchAgain);
element('lookout-hatch').addEventListener('click', hatchAgain);
continueDragon.addEventListener('click', () => {
  continueDragon.disabled = true;
  sound.start();
  controls.enable();
  network.action({ type: 'resume' });
});
element('abandon-dragon').addEventListener('click', () => {
  if (confirm('Release this saved dragon and start a new life?')) network.action({ type: 'abandon' });
});
cosmetic.addEventListener('change', () => network.action({ type: 'cosmetic', value: cosmetic.value as Cosmetic }));
element('last-recap').addEventListener('click', () => { if (guest?.recap) showRecap(guest.recap); });
element('spectate').addEventListener('click', () => {
  if (!gameView || !lastLookout) return;
  gameView.lookout = lastLookout;
  recapPanel.hidden = true;
  lookoutControls.hidden = false;
  element('leave-lookout').focus();
});
element('leave-lookout').addEventListener('click', () => {
  if (gameView) gameView.lookout = undefined;
  lookoutControls.hidden = true;
  recapPanel.hidden = false;
  rehatch.focus();
});
element('safe-logout').addEventListener('click', () => {
  if (waitingToLogout) {
    network.action({ type: 'cancel-logout' });
    return;
  }
  controls.clear();
  element('logout-status').textContent = 'Checking for a safe place to log out…';
  network.action({ type: 'logout' });
});
element('open-map').addEventListener('click', () => setMap(true));
element('close-map').addEventListener('click', () => setMap(false));
element('change').addEventListener('click', () => returnToLobby(''));
resume.addEventListener('click', () => {
  sound.start();
  pause.hidden = true;
  controls.enable();
});
const sense = element<HTMLInputElement>('sense'), fov = element<HTMLInputElement>('fov');
const invert = element<HTMLInputElement>('invert'), shadows = element<HTMLInputElement>('shadows');
const resolution = element<HTMLSelectElement>('resolution');
const volume = element<HTMLInputElement>('volume'), effects = element<HTMLInputElement>('effects');
const damageNumbers = element<HTMLInputElement>('damage-numbers');
sense.value = String(settings.sensitivity);
fov.value = String(settings.fov);
invert.checked = settings.invert;
shadows.checked = settings.shadows;
resolution.value = settings.resolution;
volume.value = String(settings.volume);
effects.value = String(settings.effects);
damageNumbers.checked = settings.damageNumbers;
for (const setting of [sense, fov, invert, shadows, resolution, volume, effects, damageNumbers]) {
  setting.addEventListener('input', () => {
    Object.assign(settings, { sensitivity: +sense.value, fov: +fov.value, invert: invert.checked, shadows: shadows.checked,
      resolution: resolution.value as typeof settings.resolution, volume: +volume.value, effects: +effects.value, damageNumbers: damageNumbers.checked });
    try { localStorage.setItem('dragon-controls-v1', JSON.stringify(settings)); } catch { /* Optional storage. */ }
  });
}

const actions: Record<ControlAction, string> = {
  forward: 'Forward', back: 'Brake / back', left: 'Left', right: 'Right', sprint: 'Sprint',
  flight: 'Takeoff / land', glide: 'Glide', breath: 'Breath', melee: 'Bite / dive strike', tail: 'Tail strike', buffet: 'Wing buffet', interact: 'Interact', map: 'Map', evade: 'Directional dodge', scent: 'Scent', roar: 'Roar', carry: 'Carry / drop'
};
let binding: ControlAction | null = null;
const keys = element('key-list');
const keyStatus = element('key-status');
function updateKeys() {
  keys.replaceChildren(...(Object.entries(actions) as [ControlAction, string][]).map(([action, label]) => {
    const row = document.createElement('div'), text = document.createElement('span'), button = document.createElement('button');
    text.textContent = label;
    button.type = 'button';
    button.dataset.bind = action;
    button.textContent = controls.keys[action].map(keyName).join(' / ');
    button.setAttribute('aria-label', 'Rebind ' + label);
    button.addEventListener('click', () => { binding = action; keyStatus.textContent = 'Press a key for ' + label + ', or Escape to cancel.'; });
    row.append(text, button);
    return row;
  }));
  for (const hint of document.querySelectorAll<HTMLElement>('[data-key]')) {
    hint.textContent = keyName(controls.keys[hint.dataset.key as ControlAction][0]);
  }
}
function saveKeys() {
  try { localStorage.setItem('dragon-keymap-v2', JSON.stringify(Object.fromEntries(Object.entries(controls.keys).map(([key, values]) => [key, values[0]])))); }
  catch { /* Remapping still works for this visit. */ }
}
window.addEventListener('keydown', event => {
  if (!binding) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.code === 'Escape') { binding = null; keyStatus.textContent = 'Rebinding cancelled.'; return; }
  if (!canBind(event.code) || (event.ctrlKey && !event.code.startsWith('Control')) || event.metaKey || event.altKey) { keyStatus.textContent = 'Choose an ordinary game key.'; return; }
  const conflict = (Object.keys(controls.keys) as ControlAction[]).find(action => action !== binding && controls.matches(action, event.code));
  if (conflict) { keyStatus.textContent = keyName(event.code) + ' is already used for ' + actions[conflict] + '.'; return; }
  const action = binding;
  binding = null;
  const alternatives = action === 'breath' ? defaultBindings().breath : controls.keys[action].slice(1);
  controls.keys[action] = [event.code, ...alternatives.filter(code => code !== event.code)];
  controls.clear();
  saveKeys();
  updateKeys();
  keyStatus.textContent = actions[action] + ' bound to ' + keyName(event.code) + '.';
  keys.querySelector<HTMLButtonElement>('[data-bind="' + action + '"]')?.focus();
}, { capture: true });
element('reset-keys').addEventListener('click', () => {
  binding = null;
  controls.keys = defaultBindings();
  controls.clear();
  saveKeys();
  updateKeys();
  keyStatus.textContent = 'Default bindings restored.';
});
updateKeys();

try {
  const view = new View(canvas);
  gameView = view;
  join.disabled = true;
  void network.visit().then(() => { join.disabled = false; }).catch(error => { notice.textContent = error.message; });
  let last = performance.now(), lastDraw = 0;
  setInterval(() => {
    if (ready) network.send(controls.read());
  }, STEP * 1000);
  function frame(now: number) {
    const dt = Math.min(.075, Math.max(0, (now - last) / 1000));
    last = now;
    flash = Math.max(0, flash - dt * 2.4);
    hit.style.opacity = String(flash);
    sound.update(settings, ready && network.own?.motion.mode !== 'ground', ready && firing, network.island?.sky);
    const drawInterval = document.hasFocus() && ready ? 0 : 1000 / 24;
    if (now - lastDraw >= drawInterval) {
      const fight = network.own?.fight;
      const threat = fight?.threat;
      threatCue.hidden = !ready || !threat;
      if (threat && ready) {
        threatCue.dataset.state = threat.state;
        threatCue.style.setProperty('--threat-turn', `${angleDelta(controls.yaw, threat.bearing)}rad`);
      }
      const dodge = fight?.evade;
      if (dodge) {
        const state = dodge.active ? 'active' : dodge.ready ? 'ready' : 'recovering';
        if (state !== recharge.dataset.state) {
          recharge.dataset.state = state;
          recharge.setAttribute('aria-label', dodge.active ? 'Dodging' : dodge.ready ? 'Dodge ready' : 'Dodge unavailable');
        }
        recharge.style.setProperty('--evade-fill', `${dodge.recharge * 100}%`);
      }
      const renderDt = Math.min(.1, (now - lastDraw) / 1000);
      view.draw(network.sample(now), network.food, network.own?.id, controls, renderDt, now / 1000, network.own, network.island);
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

