export const VERSION = 8;
export const WORLD_SEED = 62719;
export const ISLAND = {
  radius: 1390, oceanLimit: 1560, ceiling: 288, sea: 0,
  shoreFloor: 0.45, cell: 4, extent: 1664, spawnX: 1, spawnZ: 90
} as const;

export const NETWORK = {
  tickHz: 20, snapshotHz: 10, staleTicks: 6, interestMeters: 230,
  maxPlayers: 50, maxPayloadBytes: 512, maxBufferedBytes: 96 * 1024,
  maxMessagesPerSecond: 55, maxCatchUpTicks: 4
} as const;

export const MOTION = {
  walkSpeed: 8.5, sprintSpeed: 19, sprintAcceleration: 48, groundAcceleration: 28, groundBrake: 31,
  groundTurn: 4.8, airTurn: 1.9, pitchTurn: 2.1, maxAimPitch: 1.15,
  takeoffStamina: 13, takeoffSpeed: 13.5, takeoffLift: 9, takeoffCost: 5,
  cruise: 19, boostSpeed: 41, boostAcceleration: 31, glideSpeed: 17, maxAirSpeed: 44,
  airAcceleration: 14, airBrake: 17, verticalAcceleration: 13,
  glideSink: 2.1, landingSink: 6, landingSpeed: 9, landingMaxSlope: 0.65,
  slopeLimit: 0.74, bodyRadius: 0.82, staminaMax: 100,
  sprintDrain: 12, glideRecovery: 2.1, groundRecovery: 19,
  boostDrain: 17, flightDrain: 3.3, climbDrain: 6, sweepStep: 1.45
} as const;

export const EVASION = {
  duration: 7, cooldown: 34, cost: 23, groundSpeed: 26, airSpeed: 35,
  groundAcceleration: 108, airAcceleration: 132, breathDamage: .47
} as const;

export const COMBAT = {
  healthMax: 100, breathMax: 100, breathRange: 24, breathSizeFactor: 1.65, breathCone: 0.185,
  breathWindup: 5, breathMoveSpeed: .78, breathInterruptSeconds: .65, breathDrain: 30, breathRecovery: 22, breathRestart: 14, breathDps: 33, dragonBreathDamage: .82,
  meleeRange: 6.3, meleeCone: 0.78, meleeWindup: 0.23,
  meleeCooldown: 0.76, meleeDamage: 26, meleeCost: 8,
  tail: { range: 8.4, cone: 1.16, windup: .15, cooldown: 1.55, damage: 17, cost: 12 },
  buffet: { range: 4.8, cone: 1.02, windup: .31, cooldown: 1.5, damage: 8, cost: 15 },
  dive: { range: 6.8, cone: .37, windup: .26, cooldown: 1.25, damage: 31, cost: 15 },
  diveFallSpeed: 5.2, diveSpeed: 18, impactSpeed: 20, terrainImpactSpeed: 15, impactCooldown: 1.8,
  impactMaxHealth: .12, wingRecovery: .036, wingLimit: .68, bleedSeconds: 3.5, burnSeconds: 2.3,
  dummyHealth: 130, dummyReset: 4
} as const;

export const CAMERA = { distance: 10, min: 5.5, max: 23, fieldOfView: 65 } as const;
export const PALETTES = ['ember', 'jade', 'storm', 'ash', 'frost'] as const;
export type Palette = typeof PALETTES[number];

