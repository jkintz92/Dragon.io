import { MOTION, PALETTES, VERSION } from './tuning.ts';
import type { Palette } from './tuning.ts';
import { REGION_IDS } from './survival.ts';
import type { Region, Stage, Wildlife } from './survival.ts';
import type { SkyState } from './environment.ts';
import type { Point } from './world.ts';

export const ACTION = { sprint: 1, flight: 2, glide: 4, breath: 8, melee: 16, interact: 32, evade: 64, scent: 128, roar: 256, carry: 512, tail: 1024, buffet: 2048 } as const;
export const ALL_ACTIONS = 4095;
export type Mode = 'ground' | 'flight' | 'glide' | 'landing' | 'swim';

export interface Input {
  seq: number;
  forward: number;
  side: number;
  yaw: number;
  pitch: number;
  buttons: number;
}
export interface Motion extends Point {
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number; bank: number;
  mode: Mode; stamina: number; flightHeld: boolean; crouched?: boolean;
  evadeUntil?: number; evadeReadyAt?: number; evadeYaw?: number;
}
export const COSMETICS = ['natural', 'gilt', 'runes'] as const;
export type Strike = 'bite' | 'tail' | 'dive' | 'buffet';
export type Attack = 'breath' | Strike | 'impact';
export interface InjuryDisplay { left: number; right: number; burn: boolean; bleed: boolean; chill: number }
export interface CombatHit { id: number; victim: string; tick: number; amount: number; point: Point; attack: Attack }
export type Cosmetic = typeof COSMETICS[number];
export interface Actor extends Omit<Motion, 'stamina' | 'flightHeld'> {
  id: string;
  name: string;
  palette: Palette;
  scale: number;
  kind: 'dragon' | 'effigy' | Wildlife;
  feeding: boolean;
  cosmetic?: Cosmetic;
  resting?: boolean;
  drinking?: boolean;
  hp?: number;
  injuries?: InjuryDisplay;
  strike?: Strike;
  carrying?: boolean;
  breath: boolean;
  breathCharging?: boolean;
  evading?: boolean;
  breathLength: number;
  breathPitch: number;
  breathOrigin?: Point;
  breathDirection?: Point;
  bite: number;
  hit: number;
  alive: boolean;
}
export interface Food extends Point {
  id: string; name: string; kind: 'dragon' | 'forage' | Wildlife; palette: Palette; scale: number; amount: number; initial: number; carrier?: string;
}
export interface Rank {
  id: string; name: string; palette: Palette; kg: number; stage: Stage; ai: boolean;
}
export interface Recap {
  cause: 'combat' | 'starvation' | 'dehydration' | 'hazard'; by: string;
  seconds: number; kg: number; stage: Stage; peakRank: number; kills: number;
}
export interface AttackGuide {
  origin: Point; end: Point; direction: Point; edge: Point[]; range: number; reach: number; target: Point | null; targetId?: string;
}
export interface ThreatCue { bearing: number; state: 'aim' | 'fire' }
export interface FightReadout {
  threat?: ThreatCue;
  evade: { active: boolean; ready: boolean; recharge: number };
  breath: AttackGuide; bite: AttackGuide; biteReady: boolean; biteState: 'ready' | 'windup' | 'snap' | 'recovery'; biteRecovery: number;
  strike: Strike; breathReady: boolean; hits: CombatHit[];
  damageDone: { breath: number; bite: number };
  lastHit: { total: number; target: string; point: Point; attack: Attack } | null;
}
export interface GuestRecords {
  mass: number; seconds: number; rank: number | null; deaths: number; kills: number;
  species: Partial<Record<Palette, number>>;
}
export interface GuestProfile {
  state: 'new' | 'saved' | 'away' | 'playing';
  dragon: { name: string; palette: Palette; region: Region; kg: number } | null;
  records: GuestRecords; achievements: string[]; cosmetic: Cosmetic; unlocked: Cosmetic[];
  recap: Recap | null;
}
export interface Track extends Point { yaw: number; age: number; weight: number }
export interface ScentBlip { kind: 'prey' | 'food' | 'water'; octant: number; strong: boolean }
export interface Roar extends Point { id: number; age: number; scale: number }
export interface Greenery { id: number; phase: 'scorched' | 'fallen' | 'sprout' }
export interface IslandView {
  sky: SkyState; weatherTick: number;
  vegetation: Greenery[]; tracks: Track[]; roars: Roar[];
}
export interface Own {
  id: string;
  motion: Motion;
  health: number;
  breathEnergy: number;
  scale: number;
  ack: number;
  healthMax: number;
  fight: FightReadout;
  hunger: number;
  hydration: number;
  nutrition: number;
  logoutSeconds?: number;
  resting: boolean; shelter: string | null; thermal: number; carrying: boolean; scent: ScentBlip[];
  kg: number;
  stage: Stage;
  nextStage: Stage | null;
  progress: number;
  injuries: InjuryDisplay;
  drinking: boolean;
  feeding: boolean;
  interaction: { at: Point; kind: 'feed'; name: string; id: string; amount: number; initial: number }
    | { at: Point; kind: 'drink'; name: string } | null;
}
export type ClientMessage = { type: 'join'; version: number; name: string; palette: Palette; region: Region }
  | ({ type: 'input' } & Input)
  | { type: 'resume' | 'logout' | 'cancel-logout' | 'abandon' }
  | { type: 'cosmetic'; value: Cosmetic };
export type ServerMessage =
  | { type: 'welcome'; version: number; seed: number; id: string; region: Region; yaw: number; name: string; palette: Palette; resuming: boolean }
  | { type: 'snapshot'; tick: number; actors: Actor[]; own: Own; players: number; bots: number; island: IslandView; food: Food[]; ranks: Rank[] }
  | { type: 'defeat'; recap: Recap; lookout?: Point }
  | { type: 'profile'; profile: GuestProfile }
  | { type: 'saved' }
  | { type: 'logout-denied'; message: string }
  | { type: 'error'; message: string };

export const neutral = (yaw = 0, pitch = 0, seq = 0): Input => ({ seq, forward: 0, side: 0, yaw, pitch, buttons: 0 });

export function parseClient(value: unknown): ClientMessage | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const hasOnly = (names: readonly string[]) => Object.keys(body).every(key => names.includes(key));
  if (body.type === 'join' && hasOnly(['type', 'version', 'name', 'palette', 'region'])
    && body.version === VERSION && typeof body.name === 'string' && body.name.length <= 24
    && PALETTES.includes(body.palette as Palette) && REGION_IDS.includes(body.region as Region)) {
    return { type: 'join', version: VERSION, name: body.name, palette: body.palette as Palette, region: body.region as Region };
  }
  for (const type of ['resume', 'logout', 'cancel-logout', 'abandon'] as const) {
    if (body.type === type && hasOnly(['type'])) return { type };
  }
  if (body.type === 'cosmetic' && hasOnly(['type', 'value']) && COSMETICS.includes(body.value as Cosmetic)) {
    return { type: 'cosmetic', value: body.value as Cosmetic };
  }
  if (body.type !== 'input' || !hasOnly(['type', 'seq', 'forward', 'side', 'yaw', 'pitch', 'buttons'])) return null;
  const bounded = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
  const { seq, forward, side, yaw, pitch, buttons } = body;
  if (!bounded(seq, 2 ** 31 - 1) || seq < 1 || !Number.isInteger(seq)
    || !bounded(forward, 1) || !bounded(side, 1) || !bounded(yaw, Math.PI)
    || !bounded(pitch, MOTION.maxAimPitch) || !bounded(buttons, ALL_ACTIONS)
    || buttons < 0 || !Number.isInteger(buttons)) return null;
  return { type: 'input', seq, forward, side, yaw, pitch, buttons };
}

