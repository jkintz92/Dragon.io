import { MOTION, PALETTES, VERSION } from './tuning.ts';
import type { Palette } from './tuning.ts';
import { REGION_IDS } from './survival.ts';
import type { Region, Stage, Wildlife } from './survival.ts';
import type { Point } from './world.ts';

export const ACTION = { sprint: 1, flight: 2, glide: 4, breath: 8, melee: 16, interact: 32 } as const;
export const ALL_ACTIONS = 63;
export type Mode = 'ground' | 'flight' | 'glide' | 'landing';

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
  mode: Mode; stamina: number; flightHeld: boolean;
}
export interface Actor extends Omit<Motion, 'stamina' | 'flightHeld'> {
  id: string;
  name: string;
  palette: Palette;
  scale: number;
  kind: 'dragon' | 'effigy' | Wildlife;
  feeding: boolean;
  breath: boolean;
  breathLength: number;
  breathPitch: number;
  bite: number;
  hit: number;
  alive: boolean;
}
export interface Food extends Point {
  id: string; name: string; kind: 'dragon' | Wildlife; palette: Palette; scale: number; amount: number; initial: number;
}
export interface Rank {
  id: string; name: string; palette: Palette; kg: number; stage: Stage;
}
export interface Recap {
  cause: 'combat' | 'starvation' | 'dehydration'; by: string;
  seconds: number; kg: number; stage: Stage; peakRank: number; kills: number;
}
export interface Own {
  id: string;
  motion: Motion;
  health: number;
  breathEnergy: number;
  scale: number;
  ack: number;
  healthMax: number;
  hunger: number;
  hydration: number;
  nutrition: number;
  kg: number;
  stage: Stage;
  nextStage: Stage | null;
  progress: number;
  interaction: { kind: 'feed' | 'drink'; name: string } | null;
}
export type ClientMessage = { type: 'join'; version: number; name: string; palette: Palette; region: Region }
  | ({ type: 'input' } & Input);
export type ServerMessage =
  | { type: 'welcome'; version: number; seed: number; id: string; region: Region; yaw: number }
  | { type: 'snapshot'; tick: number; actors: Actor[]; own: Own; players: number; food: Food[]; ranks: Rank[] }
  | { type: 'defeat'; recap: Recap }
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
  if (body.type !== 'input' || !hasOnly(['type', 'seq', 'forward', 'side', 'yaw', 'pitch', 'buttons'])) return null;
  const bounded = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
  const { seq, forward, side, yaw, pitch, buttons } = body;
  if (!bounded(seq, 2 ** 31 - 1) || seq < 1 || !Number.isInteger(seq)
    || !bounded(forward, 1) || !bounded(side, 1) || !bounded(yaw, Math.PI)
    || !bounded(pitch, MOTION.maxAimPitch) || !bounded(buttons, ALL_ACTIONS)
    || buttons < 0 || !Number.isInteger(buttons)) return null;
  return { type: 'input', seq, forward, side, yaw, pitch, buttons };
}

