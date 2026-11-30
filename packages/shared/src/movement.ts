import { ACTION } from './protocol.ts';
import type { Input, Motion } from './protocol.ts';
import { COMBAT, EVASION, ISLAND, MOTION as M, NETWORK } from './tuning.ts';
import type { Palette } from './tuning.ts';
import { GROWTH, SPECIES } from './survival.ts';
import { ENV, skyAt, thermalLift, weatherLift } from './environment.ts';
import type { Traversal } from './environment.ts';
import type { Obstacle } from './world.ts';
import { angleDelta, blocked, clamp, dryLand, foliageHeight, heading, terrainHeight, terrainSlope, waterLevel } from './world.ts';

export const STEP = 1 / NETWORK.tickHz;
const approach = (a: number, b: number, step: number) => a + clamp(b - a, -step, step);
const turn = (a: number, b: number, step: number) => {
  const next = a + clamp(angleDelta(a, b), -step, step);
  return angleDelta(0, next);
};

export function onGround(x: number, z: number, yaw = 0): Motion {
  return { x, y: terrainHeight(x, z), z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, bank: 0,
    stamina: M.staminaMax, mode: 'ground', flightHeld: false };
}

export function evading(s: Motion, tick: number) {
  return (s.evadeUntil ?? 0) > tick && s.mode !== 'swim';
}

export function evadeReady(s: Motion, tick: number, scale: number, carried = false, gone?: ReadonlySet<number>) {
  return !carried && s.mode !== 'swim' && s.stamina >= EVASION.cost && tick >= (s.evadeReadyAt ?? 0)
    && (!s.crouched || !blocked(s.x, s.y + .06, s.z, M.bodyRadius * scale, 1.35 * scale, false, gone));
}

function steerGround(s: Motion, input: Input, scale: number, dt: number, traits: typeof SPECIES[Palette], traversal?: Traversal) {
  const magnitude = Math.hypot(input.forward, input.side);
  const breathing = Boolean(input.buttons & ACTION.breath);
  const sprint = !breathing && magnitude > 0 && s.stamina > 5 && Boolean(input.buttons & ACTION.sprint) && !s.crouched && !traversal?.carried;
  const aim = magnitude > 0 ? input.yaw + Math.atan2(input.side, input.forward) : input.buttons & ACTION.tail ? s.yaw : input.yaw;
  s.yaw = turn(s.yaw, input.buttons & (ACTION.breath | ACTION.melee | ACTION.buffet) ? input.yaw : aim, M.groundTurn * traits.turn * dt / Math.sqrt(scale / GROWTH.hatchScale));
  s.pitch = approach(s.pitch, 0, M.pitchTurn * dt);
  s.bank = approach(s.bank, 0, M.pitchTurn * dt);
  const speed = (sprint ? M.sprintSpeed : M.walkSpeed) * Math.min(magnitude, 1) * traits.speed * (breathing ? COMBAT.breathMoveSpeed : 1) * (s.crouched ? .48 : 1) * (traversal?.carried ? ENV.carriedSpeed : 1) * (1 - (traversal?.chill ?? 0));
  const dir = heading(aim);
  const change = (sprint ? M.sprintAcceleration : speed ? M.groundAcceleration : M.groundBrake) * dt;
  s.vx = approach(s.vx, dir.x * speed, change);
  s.vz = approach(s.vz, dir.z * speed, change);
  s.stamina = clamp(s.stamina + (sprint ? -M.sprintDrain : M.groundRecovery) * dt, 0, M.staminaMax);
}

function steerAir(s: Motion, input: Input, scale: number, dt: number, traits: typeof SPECIES[Palette], traversal?: Traversal) {
  const landing = s.mode === 'landing';
  const gliding = Boolean(input.buttons & ACTION.glide) || s.stamina <= 0.5;
  if (!landing) s.mode = gliding ? 'glide' : 'flight';
  const power = !gliding && !landing;
  const aiming = input.yaw + input.side * 0.59;
  const wing = traversal?.wing ?? 0;
  const size = scale / GROWTH.hatchScale;
  const agility = M.airTurn * traits.turn * dt * (1 - wing * .52) / Math.sqrt(size);
  const yawChange = clamp(angleDelta(s.yaw, aiming), -agility, agility);
  s.yaw = turn(s.yaw, aiming, agility);
  const breathing = Boolean(input.buttons & ACTION.breath);
  const boost = power && !breathing && Boolean(input.buttons & ACTION.sprint) && s.stamina > 4;
  const pitch = landing ? -0.18 : gliding ? Math.min(0.02, input.pitch) : input.pitch;
  s.pitch = approach(s.pitch, pitch, M.pitchTurn * dt);
  s.bank = approach(s.bank, clamp(-yawChange / dt * 0.36, -0.72, 0.72), 2.8 * dt);
  const targetSpeed = landing ? M.landingSpeed
    : (gliding ? M.glideSpeed : boost ? M.boostSpeed : M.cruise + 7 * Math.max(0, input.forward))
      - 7.5 * Math.max(0, -input.forward) - 15 * Math.min(0, s.pitch);
  const direction = heading(s.yaw);
  const accel = (input.forward < 0 || landing ? M.airBrake : boost ? M.boostAcceleration : M.airAcceleration) * dt;
  const wind = traversal ? skyAt(traversal.tick) : undefined;
  const load = (traversal?.carried ? ENV.carriedSpeed : 1) * (1 - wing * .32) * (1 - (traversal?.chill ?? 0)) * (breathing && !landing ? COMBAT.breathMoveSpeed : 1);
  s.vx = approach(s.vx, direction.x * targetSpeed * traits.speed * (1 + .12 * Math.log(size)) * load + (wind?.windX ?? 0), accel);
  s.vz = approach(s.vz, direction.z * targetSpeed * traits.speed * (1 + .12 * Math.log(size)) * load + (wind?.windZ ?? 0), accel);
  const sink = landing ? -M.landingSink : gliding
    ? -M.glideSink + 13 * Math.min(0, s.pitch) : s.pitch * 17 * (s.pitch > 0 ? 1 - wing * .75 : 1) - 0.25;
  const updraft = landing ? 0 : thermalLift(s.x, s.z, s.y - Math.max(terrainHeight(s.x, s.z), waterLevel(s.x, s.z))) * weatherLift(wind);
  s.vy = approach(s.vy, sink + updraft - (traversal?.carried ? .9 : 0), M.verticalAcceleration * dt);
  const drain = power ? M.flightDrain + (boost ? M.boostDrain : 0)
    + M.climbDrain * Math.max(0, s.pitch) + 2 * Math.max(0, input.forward) : 0;
  const recover = landing || (gliding && s.stamina > 0.5 && Boolean(input.buttons & ACTION.glide));
  s.stamina = clamp(s.stamina + ((recover ? M.glideRecovery : 0) + (gliding ? updraft * .64 : 0) - drain / (traits.endurance * (1 + .32 * Math.log(size)))) * dt, 0, M.staminaMax);
}

function steerSwim(s: Motion, input: Input, dt: number, traversal?: Traversal) {
  const amount = Math.min(1, Math.hypot(input.forward, input.side));
  const aim = input.yaw + (amount ? Math.atan2(input.side, input.forward) : 0);
  s.yaw = turn(s.yaw, aim, 2.5 * dt);
  s.pitch = approach(s.pitch, 0, 2 * dt);
  s.bank = approach(s.bank, 0, 2 * dt);
  const dir = heading(aim);
  const speed = ENV.swimSpeed * amount * (s.stamina > .5 ? 1 : .44) * (traversal?.carried ? ENV.carriedSpeed : 1);
  s.vx = approach(s.vx, dir.x * speed, 12 * dt);
  s.vz = approach(s.vz, dir.z * speed, 12 * dt);
  s.vy = 0;
  s.stamina = clamp(s.stamina + (amount ? -ENV.swimDrain : .45) * dt, 0, M.staminaMax);
}

function resolve(s: Motion, scale: number, dt: number, traversal?: Traversal) {
  const gone = traversal?.gone;
  const radius = M.bodyRadius * scale;
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const sweep = evading(s, traversal?.tick ?? 0) || s.mode === 'ground' && speed > M.walkSpeed
    ? Math.min(M.sweepStep, Math.max(.32, radius)) : M.sweepStep;
  const steps = Math.max(1, Math.ceil(speed * dt / sweep));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    const ground = s.mode === 'ground', swimming = s.mode === 'swim';
    const bodyHeight = scale * (s.crouched ? .79 : 1.35);
    const nx = s.x + s.vx * step;
    const nz = s.z + s.vz * step;
    const inside = Math.hypot(nx, nz) <= ISLAND.oceanLimit;
    const surface = terrainHeight(nx, nz);
    const current = terrainHeight(s.x, s.z);
    const wet = !dryLand(nx, nz, surface);
    const groundLegal = wet || surface - Math.max(current, swimming ? waterLevel(s.x, s.z) : -Infinity)
      <= M.slopeLimit * Math.hypot(nx - s.x, nz - s.z) + (swimming ? .24 : .045);
    const foot = ground || swimming ? Math.max(surface, wet ? waterLevel(nx, nz) : -Infinity) + .06 : Math.max(s.y, s.y + s.vy * step) + .12;
    const flattened: Obstacle[] = [];
    const stomping = ground && !wet && !s.crouched && Math.hypot(s.vx, s.vz) > .65;
    const intersects = blocked(nx, foot, nz, radius, bodyHeight, false, gone, Boolean(s.crouched), stomping ? plant => {
      if (s.y + 2.7 * scale <= plant.y + foliageHeight(plant)) return false;
      flattened.push(plant);
      return true;
    } : undefined);
    const hitHill = !ground && !swimming && surface > s.y + Math.max(0.6, s.vy * step + 0.45);
    if (inside && !intersects && (ground || swimming ? groundLegal : !hitHill)) {
      s.x = nx;
      s.z = nz;
      if (traversal?.flatten) flattened.forEach(traversal.flatten);
    } else {
      s.vx *= 0.28;
      s.vz *= 0.28;
    }
    const floor = terrainHeight(s.x, s.z);
    if (ground || swimming) {
      const dry = dryLand(s.x, s.z, floor);
      s.mode = dry ? 'ground' : 'swim';
      s.y = dry ? floor : waterLevel(s.x, s.z) - .14 * scale;
      if (!dry) s.crouched = false;
    } else {
      const next = s.y + s.vy * step;
      const seaFloor = Math.max(floor, waterLevel(s.x, s.z) + ISLAND.shoreFloor);
      const clearForLanding = !blocked(s.x, floor + 0.06, s.z, radius, bodyHeight, false, gone);
      if (s.vy < 0 && blocked(s.x, next + 0.12, s.z, radius, bodyHeight, false, gone)) {
        s.vy = 0;
      } else if (next <= seaFloor + 0.42 && s.vy <= 0) {
        if (dryLand(s.x, s.z, floor) && clearForLanding && terrainSlope(s.x, s.z) < M.landingMaxSlope
          && (s.mode === 'landing' || Math.hypot(s.vx, s.vz) < 17)) {
          s.mode = 'ground';
          s.vx *= 0.4;
          s.vz *= 0.4;
          s.y = floor;
          s.vy = 0;
        } else if (!dryLand(s.x, s.z, floor) && (s.mode === 'landing' || Math.hypot(s.vx, s.vz) < 18)) {
          s.mode = 'swim';
          s.y = waterLevel(s.x, s.z) - .14 * scale;
          s.vy = 0;
          s.vx *= .45;
          s.vz *= .45;
        } else {
          s.y = seaFloor + 0.42;
          s.vy = 0;
        }
      } else {
        s.y = Math.min(next, ISLAND.ceiling);
        if (s.y === ISLAND.ceiling) s.vy = Math.min(0, s.vy);
      }
    }
  }
}

function steerEvade(s: Motion, dt: number, wing: number) {
  const ground = s.mode === 'ground';
  const yaw = s.evadeYaw ?? s.yaw;
  const direction = heading(yaw);
  const speed = ground ? EVASION.groundSpeed : EVASION.airSpeed * (1 - wing * .22);
  const change = (ground ? EVASION.groundAcceleration : EVASION.airAcceleration) * dt;
  s.vx = approach(s.vx, direction.x * speed, change);
  s.vz = approach(s.vz, direction.z * speed, change);
  const turnBy = angleDelta(s.yaw, yaw);
  if (ground) s.yaw = turn(s.yaw, yaw, 6 * dt);
  else if (s.mode === 'landing') s.mode = 'flight';
  s.pitch = approach(s.pitch, ground ? 0 : -.08, 3.2 * dt);
  s.bank = approach(s.bank, clamp(-turnBy, -.73, .73), 5.4 * dt);
  s.vy = ground ? 0 : approach(s.vy, -1.8, 8 * dt);
  s.crouched = false;
}

export function move(previous: Motion, input: Input, scale: number, dt = STEP, palette: Palette = 'ember', traversal?: Traversal): Motion {
  const s = { ...previous };
  if (input.buttons & ACTION.sprint) input = { ...input, buttons: input.buttons & ~ACTION.breath };
  const needsClearance = s.crouched && blocked(s.x, s.y + .06, s.z, M.bodyRadius * scale, 1.35 * scale, false, traversal?.gone);
  s.crouched = s.mode === 'ground' && (Boolean(needsClearance)
    || Boolean(input.buttons & ACTION.glide) && !(input.buttons & (ACTION.breath | ACTION.melee | ACTION.tail | ACTION.buffet | ACTION.flight)));
  const tick = traversal?.tick ?? 0;
  if (traversal && input.buttons & ACTION.evade && evadeReady(s, tick, scale, traversal.carried, traversal.gone)) {
    const moving = Math.hypot(input.forward, input.side) > .05;
    s.evadeYaw = angleDelta(0, input.yaw + (moving ? Math.atan2(input.side, input.forward) : 0));
    s.evadeUntil = tick + EVASION.duration;
    s.evadeReadyAt = tick + EVASION.cooldown;
    s.stamina -= EVASION.cost;
  }
  const pressed = Boolean(input.buttons & ACTION.flight);
  if (pressed && !s.flightHeld && !evading(s, tick)) {
    if ((s.mode === 'ground' || s.mode === 'swim') && s.stamina >= M.takeoffStamina
      && !blocked(s.x, s.y + 0.3, s.z, scale * 1.4, scale * 3.2, false, traversal?.gone)) {
      const dir = heading(input.yaw);
      s.y += 0.22;
      s.vy = M.takeoffLift;
      s.vx = dir.x * M.takeoffSpeed;
      s.vz = dir.z * M.takeoffSpeed;
      s.mode = 'flight';
      s.stamina -= M.takeoffCost;
    } else if (s.mode !== 'ground' && s.mode !== 'swim') {
      s.mode = s.mode === 'landing' ? 'flight' : 'landing';
    }
  }
  s.flightHeld = pressed;
  if (evading(s, tick)) steerEvade(s, dt, traversal?.wing ?? 0);
  else if (s.mode === 'ground') steerGround(s, input, scale, dt, SPECIES[palette], traversal);
  else if (s.mode === 'swim') steerSwim(s, input, dt, traversal);
  else steerAir(s, input, scale, dt, SPECIES[palette], traversal);
  resolve(s, scale, dt, traversal);
  if (s.mode === 'swim') s.evadeUntil = undefined;
  return s;
}

