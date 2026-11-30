import { parseClient } from '../../../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../../../packages/shared/src/protocol.ts';
import { NETWORK, VERSION } from '../../../packages/shared/src/tuning.ts';
import { Arena } from './simulation/arena.ts';
import { Guests } from './net/guests.ts';
import type { Seat } from './net/guests.ts';

interface Fetcher { fetch(request: Request): Promise<Response> }
interface Env { ASSETS: Fetcher; ISLAND: { idFromName(name: string): unknown; get(id: unknown): Fetcher } }
interface Sql {
  exec<T extends Record<string, unknown> = Record<string, unknown>>(query: string, ...bindings: string[]): { toArray(): T[] };
}
interface State { storage: { sql: Sql } }
declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket & { accept(): void } };
type UpgradeResponse = ResponseInit & { webSocket: WebSocket };

const activeLimit = 8;
const tickMs = 1000 / NETWORK.tickHz;
const encoder = new TextEncoder();
interface Peer { seat: Seat; count: number; window: number; lastInput: number }

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    if (url.pathname === '/world') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket upgrade required', { status: 426 });
      if (origin !== url.origin) return new Response('Forbidden origin', { status: 403 });
    } else if (url.pathname === '/guest') {
      if (request.method !== 'POST' || (origin && origin !== url.origin)) return new Response('Forbidden', { status: 403 });
    } else if (url.pathname !== '/health') {
      return env.ASSETS.fetch(request);
    }
    return env.ISLAND.get(env.ISLAND.idFromName('wild-island-v2')).fetch(request);
  }
};

export class Island {
  private readonly arena = new Arena(activeLimit, true);
  private readonly guests: Guests;
  private readonly peers = new Map<WebSocket, Peer>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private next = 0;
  private skipped = 0;

  constructor(state: State) {
    const sql = state.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS island (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)');
    this.guests = new Guests(this.arena, {
      load: () => sql.exec<{ state: string }>('SELECT state FROM island WHERE id=1').toArray()[0]?.state ?? null,
      save: data => { sql.exec('INSERT INTO island (id,state) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state', data); }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, protocol: VERSION, tick: this.arena.tick, tickHz: NETWORK.tickHz,
        players: this.arena.humanCount, bots: this.arena.players.size - this.arena.humanCount,
        connections: this.peers.size, ...this.arena.ecologyMetrics(), capacity: activeLimit,
        skipped: this.skipped }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/guest') {
      const result = await this.guests.visit(request.headers.get('Cookie'), url.protocol === 'https:');
      const headers = new Headers({ 'Cache-Control': 'no-store' });
      if (result.cookie) headers.set('Set-Cookie', result.cookie);
      return Response.json(result.profile, { headers });
    }
    const guest = await this.guests.authenticate(request.headers.get('Cookie'));
    if (!guest || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Guest session required', { status: 403 });
    if (this.peers.size >= activeLimit + 4) return new Response('Island busy', { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    const now = Date.now();
    server.accept();
    const seat = this.guests.attach(guest, message => this.send(server, message));
    const peer: Peer = { seat, count: 0, window: now, lastInput: now };
    this.peers.set(server, peer);
    server.addEventListener('message', event => this.receive(server, peer, event.data));
    server.addEventListener('close', () => this.remove(server));
    server.addEventListener('error', () => this.disconnect(server, 1011, 'Socket error'));
    if (this.timer === null) {
      this.next = now + tickMs;
      this.timer = setTimeout(() => this.step(), tickMs);
    }
    return new Response(null, { status: 101, webSocket: client } as UpgradeResponse);
  }

  private remove(ws: WebSocket) {
    const peer = this.peers.get(ws);
    if (peer) this.guests.disconnect(peer.seat);
    this.peers.delete(ws);
    if (!this.peers.size && !this.guests.hasUnattended && this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private disconnect(ws: WebSocket, code: number, reason: string) {
    this.remove(ws);
    if (ws.readyState === WebSocket.OPEN) ws.close(code, reason);
  }

  private send(ws: WebSocket, message: ServerMessage) {
    if (ws.readyState !== WebSocket.OPEN) { this.remove(ws); return; }
    if (ws.bufferedAmount > NETWORK.maxBufferedBytes) { this.disconnect(ws, 1008, 'Slow connection'); return; }
    try { ws.send(JSON.stringify(message)); }
    catch { this.remove(ws); }
  }

  private receive(ws: WebSocket, peer: Peer, data: unknown) {
    if (!this.peers.has(ws)) return;
    const now = Date.now();
    if (now - peer.window >= 1000) { peer.window = now; peer.count = 0; }
    if (++peer.count > NETWORK.maxMessagesPerSecond) { this.disconnect(ws, 1008, 'Rate limit'); return; }
    if (typeof data !== 'string' || data.length > NETWORK.maxPayloadBytes || encoder.encode(data).length > NETWORK.maxPayloadBytes) {
      this.disconnect(ws, typeof data === 'string' ? 1009 : 1003, 'Invalid frame');
      return;
    }
    let raw: unknown;
    try { raw = JSON.parse(data); } catch { /* Rejected below. */ }
    const message = parseClient(raw);
    if (!message) return this.send(ws, { type: 'error', message: 'Invalid message.' });
    peer.lastInput = now;
    this.guests.receive(peer.seat, message);
  }

  private step() {
    this.timer = null;
    const now = Date.now();
    for (const [ws, peer] of this.peers) {
      if (now - peer.lastInput > 60_000) this.disconnect(ws, 1000, 'Idle connection');
    }
    if (!this.peers.size && !this.guests.hasUnattended) return;
    let steps = 0;
    while (now >= this.next && steps++ < NETWORK.maxCatchUpTicks) {
      this.guests.step();
      this.next += tickMs;
    }
    if (this.next <= now) {
      this.skipped += Math.floor((now - this.next) / tickMs) + 1;
      this.next = now + tickMs;
    }
    if (this.peers.size || this.guests.hasUnattended) this.timer = setTimeout(() => this.step(), Math.max(0, this.next - Date.now()));
  }
}
