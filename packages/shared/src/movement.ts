import { ACTION } from './protocol.ts';
import type { Input, Motion } from './protocol.ts';
import { ISLAND, MOTION as M, NETWORK } from './tuning.ts';
import type { Palette } from './tuning.ts';
import { SPECIES } from './survival.ts';
import { angleDelta, blocked, clamp, dryLand, heading, terrainHeight, terrainSlope, waterLevel } from './world.ts';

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

function steerGround(s: Motion, input: Input, scale: number, dt: number, traits: typeof SPECIES[Palette]) {
  const magnitude = Math.hypot(input.forward, input.side);
  const sprint = magnitude > 0 && s.stamina > 5 && Boolean(input.buttons & ACTION.sprint);
  const aim = magnitude > 0 ? input.yaw + Math.atan2(input.side, input.forward) : input.yaw;
  s.yaw = turn(s.yaw, input.buttons & (ACTION.breath | ACTION.melee) ? input.yaw : aim, M.groundTurn * traits.turn * dt / Math.sqrt(scale));
  s.pitch = approach(s.pitch, 0, M.pitchTurn * dt);
  s.bank = approach(s.bank, 0, M.pitchTurn * dt);
  const speed = (sprint ? M.sprintSpeed : M.walkSpeed) * Math.min(magnitude, 1) * traits.speed;
  const dir = heading(aim);
  const change = (speed ? M.groundAcceleration : M.groundBrake) * dt;
  s.vx = approach(s.vx, dir.x * speed, change);
  s.vz = approach(s.vz, dir.z * speed, change);
  s.stamina = clamp(s.stamina + (sprint ? -M.sprintDrain : M.groundRecovery) * dt, 0, M.staminaMax);
}

function steerAir(s: Motion, input: Input, scale: number, dt: number, traits: typeof SPECIES[Palette]) {
  const landing = s.mode === 'landing';
  const gliding = Boolean(input.buttons & ACTION.glide) || s.stamina <= 0.5;
  if (!landing) s.mode = gliding ? 'glide' : 'flight';
  const power = !gliding && !landing;
  const aiming = input.yaw + input.side * 0.59;
  const yawChange = clamp(angleDelta(s.yaw, aiming), -M.airTurn * traits.turn * dt / Math.sqrt(scale), M.airTurn * traits.turn * dt / Math.sqrt(scale));
  s.yaw = turn(s.yaw, aiming, M.airTurn * traits.turn * dt / Math.sqrt(scale));
  const boost = power && Boolean(input.buttons & ACTION.sprint) && s.stamina > 4;
  const pitch = landing ? -0.18 : gliding ? Math.min(0.02, input.pitch) : input.pitch;
  s.pitch = approach(s.pitch, pitch, M.pitchTurn * dt);
  s.bank = approach(s.bank, clamp(-yawChange / dt * 0.36, -0.72, 0.72), 2.8 * dt);
  const targetSpeed = landing ? M.landingSpeed
    : (gliding ? M.glideSpeed : boost ? M.boostSpeed : M.cruise + 7 * Math.max(0, input.forward))
      - 7.5 * Math.max(0, -input.forward) - 15 * Math.min(0, s.pitch);
  const direction = heading(s.yaw);
  const accel = (input.forward < 0 || landing ? M.airBrake : M.airAcceleration) * dt;
  s.vx = approach(s.vx, direction.x * targetSpeed * traits.speed * (1 + .12 * Math.log(scale)), accel);
  s.vz = approach(s.vz, direction.z * targetSpeed * traits.speed * (1 + .12 * Math.log(scale)), accel);
  const sink = landing ? -M.landingSink : gliding
    ? -M.glideSink + 13 * Math.min(0, s.pitch) : s.pitch * 17 - 0.25;
  s.vy = approach(s.vy, sink, M.verticalAcceleration * dt);
  const drain = power ? M.flightDrain + (boost ? M.boostDrain : 0)
    + M.climbDrain * Math.max(0, s.pitch) + 2 * Math.max(0, input.forward) : 0;
  const recover = landing || (gliding && s.stamina > 0.5 && Boolean(input.buttons & ACTION.glide));
  s.stamina = clamp(s.stamina + ((recover ? M.glideRecovery : 0) - drain / (traits.endurance * (1 + .32 * Math.log(scale)))) * dt, 0, M.staminaMax);
}

function resolve(s: Motion, scale: number, dt: number) {
  const radius = M.bodyRadius * scale;
  const steps = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy, s.vz) * dt / M.sweepStep));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    const ground = s.mode === 'ground';
    const nx = s.x + s.vx * step;
    const nz = s.z + s.vz * step;
    const inside = Math.hypot(nx, nz) <= ISLAND.oceanLimit;
    const surface = terrainHeight(nx, nz);
    const current = terrainHeight(s.x, s.z);
    const groundLegal = dryLand(nx, nz, surface) && surface - current <=
      M.slopeLimit * Math.hypot(nx - s.x, nz - s.z) + 0.045;
    const foot = ground ? surface + 0.06 : Math.max(s.y, s.y + s.vy * step) + 0.12;
    const intersects = blocked(nx, foot, nz, radius, scale * 1.35);
    const hitHill = !ground && surface > s.y + Math.max(0.6, s.vy * step + 0.45);
    if (inside && !intersects && (ground ? groundLegal : !hitHill)) {
      s.x = nx;
      s.z = nz;
    } else {
      s.vx *= 0.28;
      s.vz *= 0.28;
    }
    const floor = terrainHeight(s.x, s.z);
    if (ground) {
      s.y = floor;
    } else {
      const next = s.y + s.vy * step;
      const seaFloor = Math.max(floor, waterLevel(s.x, s.z) + ISLAND.shoreFloor);
      const clearForLanding = !blocked(s.x, floor + 0.06, s.z, radius, scale * 1.35);
      if (s.vy < 0 && blocked(s.x, next + 0.12, s.z, radius, scale * 1.35)) {
        s.vy = 0;
      } else if (next <= seaFloor + 0.42 && s.vy <= 0) {
        if (dryLand(s.x, s.z, floor) && clearForLanding && terrainSlope(s.x, s.z) < M.landingMaxSlope
          && (s.mode === 'landing' || Math.hypot(s.vx, s.vz) < 17)) {
          s.mode = 'ground';
          s.vx *= 0.4;
          s.vz *= 0.4;
          s.y = floor;
          s.vy = 0;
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

export function move(previous: Motion, input: Input, scale: number, dt = STEP, palette: Palette = 'ember'): Motion {
  const s = { ...previous };
  const pressed = Boolean(input.buttons & ACTION.flight);
  if (pressed && !s.flightHeld) {
    if (s.mode === 'ground' && s.stamina >= M.takeoffStamina
      && !blocked(s.x, s.y + 0.3, s.z, scale * 1.4, scale * 3.2)) {
      const dir = heading(input.yaw);
      s.y += 0.22;
      s.vy = M.takeoffLift;
      s.vx = dir.x * M.takeoffSpeed;
      s.vz = dir.z * M.takeoffSpeed;
      s.mode = 'flight';
      s.stamina -= M.takeoffCost;
    } else if (s.mode !== 'ground') {
      s.mode = s.mode === 'landing' ? 'flight' : 'landing';
    }
  }
  s.flightHeld = pressed;
  if (s.mode === 'ground') steerGround(s, input, scale, dt, SPECIES[palette]);
  else steerAir(s, input, scale, dt, SPECIES[palette]);
  resolve(s, scale, dt);
  return s;
}

