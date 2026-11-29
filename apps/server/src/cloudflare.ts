import { parseClient } from '../../../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../../../packages/shared/src/protocol.ts';
import { NETWORK, VERSION, WORLD_SEED } from '../../../packages/shared/src/tuning.ts';
import { Arena } from './simulation/arena.ts';

interface Fetcher { fetch(request: Request): Promise<Response> }
interface Env {
  ASSETS: Fetcher;
  ISLAND: { idFromName(name: string): unknown; get(id: unknown): Fetcher };
}
declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket & { accept(): void } };
type UpgradeResponse = ResponseInit & { webSocket: WebSocket };

const activeLimit = 8;
const tickMs = 1000 / NETWORK.tickHz;
const inputIdleMs = 60_000;
const encoder = new TextEncoder();
interface Peer { id: string | null; defeated: boolean; count: number; window: number; lastInput: number }

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/world') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('WebSocket upgrade required', { status: 426 });
      }
      if (request.headers.get('Origin') !== url.origin) {
        return new Response('Forbidden origin', { status: 403 });
      }
    } else if (url.pathname !== '/health') {
      return env.ASSETS.fetch(request);
    }
    return env.ISLAND.get(env.ISLAND.idFromName('wild-island-v2')).fetch(request);
  }
};

export class Island {
  private readonly arena = new Arena(activeLimit);
  private readonly peers = new Map<WebSocket, Peer>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private next = 0;
  private skipped = 0;

  fetch(request: Request): Response {
    if (new URL(request.url).pathname === '/health') {
      return Response.json({ ok: true, protocol: VERSION, tick: this.arena.tick, tickHz: NETWORK.tickHz,
        players: this.arena.players.size, connections: this.peers.size, wildlife: this.arena.animals.size,
        capacity: activeLimit, skipped: this.skipped }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (this.peers.size >= activeLimit + 4) return new Response('Island busy', { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    const now = Date.now();
    const peer: Peer = { id: null, defeated: false, count: 0, window: now, lastInput: now };
    this.peers.set(server, peer);
    server.accept();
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
    if (peer?.id) this.arena.players.delete(peer.id);
    this.peers.delete(ws);
    if (!this.peers.size && this.timer !== null) {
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
    if (ws.bufferedAmount > NETWORK.maxBufferedBytes) {
      this.disconnect(ws, 1008, 'Slow connection');
      return;
    }
    try { ws.send(JSON.stringify(message)); }
    catch { this.remove(ws); }
  }

  private receive(ws: WebSocket, peer: Peer, data: unknown) {
    if (!this.peers.has(ws)) return;
    const now = Date.now();
    if (now - peer.window >= 1000) { peer.window = now; peer.count = 0; }
    if (++peer.count > NETWORK.maxMessagesPerSecond) {
      this.disconnect(ws, 1008, 'Rate limit');
      return;
    }
    if (typeof data === 'string' && (data.length > NETWORK.maxPayloadBytes || encoder.encode(data).length > NETWORK.maxPayloadBytes)) {
      this.disconnect(ws, 1009, 'Message too large');
      return;
    }
    let raw: unknown;
    try { if (typeof data === 'string') raw = JSON.parse(data); } catch { /* Reject malformed messages below. */ }
    const message = parseClient(raw);
    if (!message) return this.send(ws, { type: 'error', message: 'Invalid message.' });
    if (message.type === 'input') {
      if (!peer.id) {
        if (!peer.defeated) this.send(ws, { type: 'error', message: 'Join the island first.' });
        return;
      }
      if (this.arena.setInput(peer.id, message)) peer.lastInput = now;
      return;
    }
    if (peer.id) return this.send(ws, { type: 'error', message: 'Already on the island.' });
    const id = crypto.randomUUID();
    const name = message.name.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 24) || 'Guest ' + id.slice(0, 4);
    const region = this.arena.join(id, name, message.palette, message.region);
    if (!region) return this.send(ws, { type: 'error', message: this.arena.players.size >= activeLimit
      ? 'The island is full. Try again shortly.' : 'No quiet hatch site is available. Try again shortly.' });
    peer.id = id;
    peer.defeated = false;
    peer.lastInput = now;
    this.send(ws, { type: 'welcome', version: VERSION, seed: WORLD_SEED, id, region, yaw: this.arena.players.get(id)!.motion.yaw });
    const snapshot = this.arena.snapshot(id);
    if (snapshot) this.send(ws, snapshot);
  }

  private step() {
    this.timer = null;
    const now = Date.now();
    for (const [ws, peer] of this.peers) {
      if (now - peer.lastInput > inputIdleMs) this.disconnect(ws, 1000, 'Idle connection');
    }
    if (!this.peers.size) return;

    let steps = 0;
    while (now >= this.next && steps++ < NETWORK.maxCatchUpTicks) {
      const defeats = this.arena.step();
      for (const [ws, peer] of this.peers) {
        if (!peer.id) continue;
        const defeat = defeats.find(event => event.id === peer.id);
        if (defeat) {
          peer.id = null;
          peer.defeated = true;
          this.send(ws, { type: 'defeat', recap: defeat.recap });
        } else if (this.arena.tick % (NETWORK.tickHz / NETWORK.snapshotHz) === 0) {
          const snapshot = this.arena.snapshot(peer.id);
          if (snapshot) this.send(ws, snapshot);
        }
      }
      this.next += tickMs;
    }
    if (this.next <= now) {
      this.skipped += Math.floor((now - this.next) / tickMs) + 1;
      this.next = now + tickMs;
    }
    if (this.peers.size) this.timer = setTimeout(() => this.step(), Math.max(0, this.next - Date.now()));
  }
}
