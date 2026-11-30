import type { Actor, ClientMessage, Food, GuestProfile, Input, IslandView, Motion, Own, Recap, ServerMessage } from '../../../../packages/shared/src/protocol.ts';
import type { Region } from '../../../../packages/shared/src/survival.ts';
import { move } from '../../../../packages/shared/src/movement.ts';
import { VERSION, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { angleDelta, clamp, lerp } from '../../../../packages/shared/src/world.ts';

type Snapshot = Extract<ServerMessage, { type: 'snapshot' }>;
interface Frame { arrived: number; data: Snapshot }
export function blendActor(a: Actor, b: Actor, t: number): Actor {
  const point = (u?: Point, v?: Point) => u && v
    ? { x: lerp(u.x, v.x, t), y: lerp(u.y, v.y, t), z: lerp(u.z, v.z, t) } : t < .5 ? u : v;
  return { ...(t < .5 ? a : b), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t),
    vx: lerp(a.vx, b.vx, t), vy: lerp(a.vy, b.vy, t), vz: lerp(a.vz, b.vz, t),
    yaw: a.yaw + angleDelta(a.yaw, b.yaw) * t, pitch: lerp(a.pitch, b.pitch, t),
    breathOrigin: point(a.breathOrigin, b.breathOrigin), breathDirection: point(a.breathDirection, b.breathDirection),
    bank: lerp(a.bank, b.bank, t), scale: lerp(a.scale, b.scale, t), bite: lerp(a.bite, b.bite, t), hit: Math.max(b.hit, lerp(a.hit, b.hit, t)) };
}

export class WorldClient {
  private ws: WebSocket | undefined;
  private frames: Frame[] = [];
  private pending: Input[] = [];
  private id: string | null = null;
  private seq = 0;
  own: Own | null = null;
  food: Food[] = [];
  island?: IslandView;
  private gone = new Set<number>();
  private palette: Palette = 'ember';
  predicted: Motion | null = null;

  constructor(private readonly callbacks: {
    connection: (state: 'connecting' | 'ready' | 'closed', welcome?: Extract<ServerMessage, { type: 'welcome' }>) => void;
    snapshot: (snapshot: Snapshot) => void;
    defeat: (recap: Recap, lookout?: Point) => void;
    profile: (profile: GuestProfile) => void;
    saved: () => void;
    logoutDenied: (message: string) => void;
    error: (message: string) => void;
  }) {}

  connect(name: string, palette: Palette, region: Region) {
    this.action({ type: 'join', version: VERSION, name, palette, region });
  }

  async visit() {
    const response = await fetch('/guest', { method: 'POST', cache: 'no-store' });
    if (!response.ok) throw new Error('Guest records are unavailable.');
    this.callbacks.profile(await response.json() as GuestProfile);
  }

  action(message: Exclude<ClientMessage, { type: 'input' }>) {
    const request = JSON.stringify(message);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(request);
      return;
    }
    if (this.ws?.readyState === WebSocket.CONNECTING) return;
    if (message.type === 'join' || message.type === 'resume') this.callbacks.connection('connecting');
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/world');
    this.ws = ws;
    ws.onopen = () => ws.send(request);
    ws.onmessage = event => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === 'welcome') {
        if (message.version !== VERSION || message.seed !== WORLD_SEED) {
          this.callbacks.error('Client and island versions differ. Reload the page.');
          ws.close();
          return;
        }
        this.id = message.id;
        this.palette = message.palette;
        this.callbacks.connection('ready', message);
      } else if (message.type === 'snapshot' && message.own.id === this.id) {
        this.frames.push({ arrived: performance.now(), data: message });
        if (this.frames.length > 5) this.frames.shift();
        this.own = message.own;
        this.food = message.food;
        this.island = message.island;
        this.gone = new Set(message.island.vegetation.filter(plant => plant.phase !== 'scorched').map(plant => plant.id));
        this.pending = this.pending.filter(input => input.seq > message.own.ack);
        this.predicted = this.pending.reduce((motion, input) => move(motion, input, message.own.scale, undefined, this.palette,
          { tick: message.tick + input.seq - message.own.ack, carried: message.own.carrying, gone: this.gone, wing: Math.max(message.own.injuries.left, message.own.injuries.right), chill: message.own.injuries.chill }), message.own.motion);
        this.callbacks.snapshot(message);
      } else if (message.type === 'defeat') {
        this.reset();
        this.callbacks.defeat(message.recap, message.lookout);
      } else if (message.type === 'profile') {
        this.callbacks.profile(message.profile);
      } else if (message.type === 'saved') {
        this.reset();
        this.callbacks.saved();
      } else if (message.type === 'logout-denied') {
        this.callbacks.logoutDenied(message.message);
      } else if (message.type === 'error') this.callbacks.error(message.message);
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.reset();
      this.callbacks.connection('closed');
      void this.visit().catch(() => {});
    };
  }

  private reset() {
    this.id = null;
    this.own = this.predicted = null;
    this.seq = 0;
    this.frames = [];
    this.food = [];
    this.island = undefined;
    this.gone.clear();
    this.pending = [];
  }

  send(intent: Omit<Input, 'seq'>) {
    if (!this.id || this.ws?.readyState !== WebSocket.OPEN || this.ws.bufferedAmount > 8192) return;
    const input = { ...intent, seq: ++this.seq };
    this.ws.send(JSON.stringify({ type: 'input', ...input }));
    if (this.predicted && this.own) this.predicted = move(this.predicted, input, this.own.scale, undefined, this.palette,
      { tick: (this.island?.weatherTick ?? 0) + input.seq - this.own.ack, carried: this.own.carrying, gone: this.gone, wing: Math.max(this.own.injuries.left, this.own.injuries.right), chill: this.own.injuries.chill });
    this.pending.push(input);
    if (this.pending.length > 12) this.pending.shift();
  }

  sample(now: number) {
    const last = this.frames.at(-1);
    if (!last) return [];
    const target = now - 128;
    const end = this.frames.findIndex(frame => frame.arrived >= target);
    const b = end < 0 ? last : this.frames[end];
    const a = end <= 0 ? b : this.frames[end - 1];
    const t = a === b ? 1 : clamp((target - a.arrived) / (b.arrived - a.arrived), 0, 1);
    const prior = new Map(a.data.actors.map(actor => [actor.id, actor]));
    return b.data.actors.map(actor => {
      if (actor.id === this.id && this.predicted) {
        const latest = last.data.actors.find(current => current.id === actor.id) ?? actor;
        return { ...latest, ...this.predicted };
      }
      const previous = prior.get(actor.id);
      return previous ? blendActor(previous, actor, t) : actor;
    });
  }
}

