export const VERSION = 2;
export const WORLD_SEED = 62719;
export const ISLAND = {
  radius: 260, oceanLimit: 342, ceiling: 128, sea: 0,
  shoreFloor: 0.45, cell: 4, extent: 368, spawnX: 1, spawnZ: 90
} as const;

export const NETWORK = {
  tickHz: 20, snapshotHz: 10, staleTicks: 6, interestMeters: 230,
  maxPlayers: 50, maxPayloadBytes: 512, maxBufferedBytes: 96 * 1024,
  maxMessagesPerSecond: 55, maxCatchUpTicks: 4
} as const;

export const MOTION = {
  walkSpeed: 8.5, sprintSpeed: 15, groundAcceleration: 24, groundBrake: 31,
  groundTurn: 4.8, airTurn: 1.9, pitchTurn: 2.1, maxAimPitch: 1.15,
  takeoffStamina: 13, takeoffSpeed: 13.5, takeoffLift: 9, takeoffCost: 5,
  cruise: 19, boostSpeed: 36, glideSpeed: 17, maxAirSpeed: 44,
  airAcceleration: 14, airBrake: 17, verticalAcceleration: 13,
  glideSink: 2.1, landingSink: 6, landingSpeed: 9, landingMaxSlope: 0.65,
  slopeLimit: 0.74, bodyRadius: 0.82, staminaMax: 100,
  sprintDrain: 13, glideRecovery: 2.1, groundRecovery: 19,
  boostDrain: 17, flightDrain: 3.3, climbDrain: 6, sweepStep: 1.45
} as const;

export const COMBAT = {
  healthMax: 100, breathMax: 100, breathRange: 24, breathCone: 0.185,
  breathDrain: 30, breathRecovery: 22, breathRestart: 14, breathDps: 33,
  meleeRange: 4.5, meleeCone: 0.78, meleeWindup: 0.23,
  meleeCooldown: 0.76, meleeDamage: 26, meleeCost: 8,
  dummyHealth: 130, dummyReset: 4
} as const;

export const CAMERA = { distance: 10, min: 5.5, max: 23, fieldOfView: 65 } as const;
export const PALETTES = ['ember', 'jade', 'storm', 'ash', 'frost'] as const;
export type Palette = typeof PALETTES[number];

