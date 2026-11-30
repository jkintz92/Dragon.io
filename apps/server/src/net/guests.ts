import { neutral } from '../../../../packages/shared/src/protocol.ts';
import type { ClientMessage, Cosmetic, GuestProfile, GuestRecords, Recap, ServerMessage } from '../../../../packages/shared/src/protocol.ts';
import { growth } from '../../../../packages/shared/src/survival.ts';
import type { Region } from '../../../../packages/shared/src/survival.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { NETWORK, VERSION, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { Arena } from '../simulation/arena.ts';
import type { ArenaState, Life } from '../simulation/arena.ts';

export interface Store {
  load(): string | null;
  save(data: string): void;
}
export interface ContinuityRules { logoutSeconds: number; combatSeconds: number; reconnectSeconds: number; checkpointSeconds: number }
export const continuity: ContinuityRules = { logoutSeconds: 15, combatSeconds: 25, reconnectSeconds: 30, checkpointSeconds: 15 };

interface Guest {
  lifeId: string | null;
  awayAt: number | null;
  saved: { life: Life; storedAt: number } | null;
  records: GuestRecords;
  cosmetic: Cosmetic;
  recap: Recap | null;
  lookout?: Point;
  creditedKills: number;
}
export interface Seat {
  guestKey: string;
  id: string | null;
  logoutAt: number | null;
  hadLife: boolean;
  send(message: ServerMessage): void;
}
interface Checkpoint {
  version: 1;
  world: ArenaState;
  guests: [string, Guest][];
}

const cookieName = 'dragon_guest';
const toHex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
async function credentialHash(token: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
}

export class Guests {
  readonly arena: Arena;
  private readonly store: Store;
  private readonly rules: ContinuityRules;
  private readonly profiles = new Map<string, Guest>();
  private readonly seats = new Map<string, Seat>();
  private readonly owners = new Map<string, string>();

  constructor(arena: Arena, store: Store, rules = continuity) {
    this.arena = arena;
    this.store = store;
    this.rules = rules;
    const checkpoint = store.load();
    if (!checkpoint) return;
    const saved = JSON.parse(checkpoint) as Checkpoint;
    if (saved.version !== 1 || !saved.world || !Array.isArray(saved.guests)) throw new Error('Unsupported island checkpoint format.');
    arena.restore(saved.world);
    for (const [key, guest] of saved.guests) {
      this.profiles.set(key, guest);
      if (!guest.lifeId) continue;
      if (!arena.players.has(guest.lifeId)) throw new Error('Checkpoint refers to a missing active life.');
      // A process restart cannot retain a socket, and offline time does not advance the island.
      guest.awayAt ??= arena.time;
      this.owners.set(guest.lifeId, key);
    }
  }

  checkpoint() {
    const data: Checkpoint = { version: 1, world: this.arena.exportState(), guests: [...this.profiles] };
    this.store.save(JSON.stringify(data));
  }

  async authenticate(cookie: string | null | undefined) {
    const token = cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const key = await credentialHash(token);
    return this.profiles.has(key) ? key : null;
  }

  async visit(cookie: string | null | undefined, secure: boolean) {
    const key = await this.authenticate(cookie);
    if (key) return { profile: this.profile(key), cookie: undefined };
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await credentialHash(token);
    this.profiles.set(hash, { lifeId: null, awayAt: null, saved: null, cosmetic: 'natural', recap: null, creditedKills: 0,
      records: { mass: 0, seconds: 0, rank: null, deaths: 0, kills: 0, species: {} } });
    this.checkpoint();
    return { profile: this.profile(hash),
      cookie: cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=15552000' + (secure ? '; Secure' : '') };
  }

  attach(key: string, send: Seat['send']): Seat {
    const seat: Seat = { guestKey: key, id: null, logoutAt: null, hadLife: false, send };
    send({ type: 'profile', profile: this.profile(key) });
    return seat;
  }

  disconnect(seat: Seat) {
    if (!seat.id || this.seats.get(seat.guestKey) !== seat) return;
    const guest = this.profiles.get(seat.guestKey)!;
    const life = this.arena.players.get(seat.id);
    this.seats.delete(seat.guestKey);
    if (!life) return;
    life.input = neutral(life.motion.yaw, life.motion.pitch, life.input.seq);
    life.flightQueued = false;
    life.utilityQueued = 0;
    life.strikeQueued = 0;
    life.strikeAt = -1;
    life.breath = false;
    life.breathCharge = 0;
    life.breathLength = 0;
    guest.awayAt = this.arena.time;
    this.checkpoint();
  }

  get hasUnattended() {
    return [...this.profiles.values()].some(guest => guest.lifeId && guest.awayAt !== null);
  }

  receive(seat: Seat, message: ClientMessage) {
    const guest = this.profiles.get(seat.guestKey)!;
    const error = (text: string) => seat.send({ type: 'error', message: text });
    if (message.type === 'input') {
      if (seat.id) this.arena.setInput(seat.id, message);
      else if (!seat.hadLife) error('Join the island first.');
      return;
    }
    if (message.type === 'cosmetic') {
      if (!this.unlocks(guest).includes(message.value)) return error('That appearance is locked.');
      guest.cosmetic = message.value;
      const life = seat.id ? this.arena.players.get(seat.id) : null;
      if (life) life.cosmetic = message.value;
      this.changed(seat);
      return;
    }
    if (message.type === 'logout' || message.type === 'cancel-logout') {
      if (!seat.id) return error('Join the island first.');
      const life = this.arena.players.get(seat.id)!;
      if (message.type === 'cancel-logout') { seat.logoutAt = null; return; }
      const blocked = this.unsafe(life);
      if (blocked) return seat.send({ type: 'logout-denied', message: blocked });
      seat.logoutAt ??= this.arena.time;
      return;
    }
    if (seat.id || this.seats.has(seat.guestKey)) return error('This dragon is already controlled in another tab.');
    if (message.type === 'abandon') {
      if (!guest.saved || guest.lifeId) return error('There is no safely saved dragon to abandon.');
      guest.saved = null;
      this.changed(seat);
      return;
    }
    if (message.type !== 'resume' && message.type !== 'join') return;
    if (message.type === 'join' && (guest.saved || guest.lifeId)) return error('Continue your current dragon first.');
    if (message.type === 'resume' && !guest.saved && !guest.lifeId) return error('No dragon is available to continue.');
    if (guest.lifeId) {
      const life = this.arena.players.get(guest.lifeId)!;
      this.enter(seat, guest, life, true);
      return;
    }
    const parked = guest.saved;
    const id = parked?.life.id ?? crypto.randomUUID();
    const name = message.type === 'join' ? message.name.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 24)
      || 'Guest ' + id.slice(0, 4) : parked!.life.name;
    const region = message.type === 'join' ? message.region : parked!.life.region;
    const palette = message.type === 'join' ? message.palette : parked!.life.palette;
    if (!this.arena.join(id, name, palette, region, parked ?? undefined)) {
      return error(this.arena.players.size >= this.arena.capacity ? 'The island is full. Try again shortly.' : 'No quiet hatch site is available. Try again shortly.');
    }
    if (!parked) guest.creditedKills = 0;
    guest.saved = null;
    guest.recap = null;
    guest.lookout = undefined;
    this.enter(seat, guest, this.arena.players.get(id)!, Boolean(parked));
  }

  step() {
    const arena = this.arena;
    const defeatedLives = [...this.owners].map(([id, key]) => [id, key, arena.players.get(id)?.palette] as const);
    const defeats = arena.step();
    const notifications: { seat: Seat; recap: Recap; lookout: Point }[] = [];
    for (const event of defeats) {
      const prior = defeatedLives.find(value => value[0] === event.id);
      if (!prior?.[2]) continue;
      const [, key, palette] = prior;
      const guest = this.profiles.get(key)!;
      this.record(guest, event.recap, palette);
      guest.records.deaths++;
      guest.lifeId = null;
      guest.awayAt = null;
      guest.creditedKills = 0;
      guest.recap = event.recap;
      guest.lookout = event.lookout;
      const seat = this.seats.get(key);
      this.seats.delete(key);
      this.owners.delete(event.id);
      if (seat) {
        seat.id = null;
        seat.logoutAt = null;
      }
      if (seat) notifications.push({ seat, recap: event.recap, lookout: event.lookout });
    }
    if (defeats.some(event => defeatedLives.some(row => row[0] === event.id))) this.checkpoint();
    for (const event of notifications) {
      event.seat.send({ type: 'profile', profile: this.profile(event.seat.guestKey) });
      event.seat.send({ type: 'defeat', recap: event.recap, lookout: event.lookout });
    }
    const isCheckpoint = arena.tick % (NETWORK.tickHz * this.rules.checkpointSeconds) === 0;
    for (const [id, key] of this.owners) {
      const guest = this.profiles.get(key)!;
      const life = arena.players.get(id);
      if (!life) continue;
      const seat = this.seats.get(key);
      if (isCheckpoint) {
        this.recordLife(guest, life);
        seat?.send({ type: 'profile', profile: this.profile(key) });
      }
      if (seat?.logoutAt != null) {
        const blocked = this.unsafe(life);
        if (blocked) {
          seat.logoutAt = null;
          seat.send({ type: 'logout-denied', message: blocked });
        } else if (arena.time - seat.logoutAt >= this.rules.logoutSeconds) {
          this.park(guest, life, seat);
          continue;
        }
      } else if (!seat && guest.awayAt !== null
        && arena.time - guest.awayAt >= this.rules.reconnectSeconds && !this.unsafe(life)) {
        this.park(guest, life);
        continue;
      }
      if (seat && arena.tick % (NETWORK.tickHz / NETWORK.snapshotHz) === 0) this.snapshot(seat, life.id);
    }
    if (isCheckpoint && (arena.players.size || this.profiles.size)) this.checkpoint();
  }

  private snapshot(seat: Seat, id: string) {
    const snapshot = this.arena.snapshot(id);
    if (!snapshot) return;
    if (seat.logoutAt !== null) snapshot.own.logoutSeconds = Math.max(0, this.rules.logoutSeconds - (this.arena.time - seat.logoutAt));
    seat.send(snapshot);
  }

  private enter(seat: Seat, guest: Guest, life: Life, resuming: boolean) {
    const motion = life.motion;
    life.input = neutral(motion.yaw, motion.pitch);
    life.ack = 0;
    life.seenAt = this.arena.tick;
    life.cosmetic = guest.cosmetic;
    seat.id = life.id;
    seat.hadLife = true;
    guest.lifeId = life.id;
    guest.awayAt = null;
    this.owners.set(life.id, seat.guestKey);
    this.seats.set(seat.guestKey, seat);
    this.checkpoint();
    seat.send({ type: 'welcome', version: VERSION, seed: WORLD_SEED, id: life.id, name: life.name,
      palette: life.palette, region: life.region, yaw: motion.yaw, resuming });
    seat.send({ type: 'profile', profile: this.profile(seat.guestKey) });
    this.snapshot(seat, life.id);
  }

  private changed(seat: Seat) {
    this.checkpoint();
    seat.send({ type: 'profile', profile: this.profile(seat.guestKey) });
  }

  private park(guest: Guest, life: Life, seat?: Seat) {
    this.recordLife(guest, life);
    this.arena.drop(life);
    life.rest = false;
    guest.saved = { life, storedAt: this.arena.time };
    guest.lifeId = null;
    guest.awayAt = null;
    this.arena.players.delete(life.id);
    this.owners.delete(life.id);
    if (seat) {
      seat.id = null;
      seat.logoutAt = null;
      this.seats.delete(seat.guestKey);
    }
    this.checkpoint();
    if (seat) {
      seat.send({ type: 'profile', profile: this.profile(seat.guestKey) });
      seat.send({ type: 'saved' });
    }
  }

  private unsafe(life: Life) {
    if (life.motion.mode !== 'ground') return 'Land before logging out.';
    if (this.arena.time - life.combatAt < this.rules.combatSeconds) return 'Recent combat prevents safe logout.';
    const intent = this.arena.tick - life.seenAt <= NETWORK.staleTicks ? life.input : neutral();
    if (Math.hypot(life.motion.vx, life.motion.vz) > .40 || Math.abs(intent.forward) + Math.abs(intent.side) > .05
      || intent.buttons !== 0 || life.strikeAt >= this.arena.tick) return 'Stay still and release your controls to log out.';
    return null;
  }

  private recordLife(guest: Guest, life: Life) {
    this.record(guest, { kg: growth(life.nutrition).kg, seconds: this.arena.time - life.bornAt,
      peakRank: life.peakRank, kills: life.kills }, life.palette);
  }

  private record(guest: Guest, life: Pick<Recap, 'kg' | 'seconds' | 'peakRank' | 'kills'>, species: Palette) {
    const records = guest.records;
    records.mass = Math.max(records.mass, life.kg);
    records.seconds = Math.max(records.seconds, life.seconds);
    records.rank = Math.min(records.rank ?? Infinity, life.peakRank);
    records.kills += Math.max(0, life.kills - guest.creditedKills);
    records.species[species] = Math.max(records.species[species] ?? 0, life.kg);
    guest.creditedKills = life.kills;
  }

  private unlocks(guest: Guest): Cosmetic[] {
    return ['natural', ...(guest.records.kills >= 1 ? ['gilt'] as const : []),
      ...(guest.records.mass >= 36 ? ['runes'] as const : [])];
  }

  private profile(key: string): GuestProfile {
    const guest = this.profiles.get(key)!;
    const life = guest.saved?.life ?? (guest.lifeId ? this.arena.players.get(guest.lifeId) : undefined);
    return {
      state: guest.saved ? 'saved' : guest.lifeId ? guest.awayAt === null ? 'playing' : 'away' : 'new',
      dragon: life ? { name: life.name, palette: life.palette, region: life.region, kg: growth(life.nutrition).kg } : null,
      records: guest.records,
      achievements: [...guest.records.kills ? ['First hunt'] : [], ...guest.records.mass >= 36 ? ['Juvenile'] : [],
        ...guest.records.mass >= 480 ? ['Adult'] : [], ...guest.records.mass >= 1440 ? ['Elder'] : []],
      cosmetic: guest.cosmetic, unlocked: this.unlocks(guest), recap: guest.recap
    };
  }
}
