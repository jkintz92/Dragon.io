import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { parseClient } from '../../../../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../../../../packages/shared/src/protocol.ts';
import { NETWORK, VERSION, WORLD_SEED } from '../../../../packages/shared/src/tuning.ts';
import { Arena } from '../simulation/arena.ts';

interface Options { port: number; capacity?: number; staticRoot?: string; clientPort?: number }
const HOST = '127.0.0.1';
const mime: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' };

export async function serve(options: Options) {
  const arena = new Arena(options.capacity);
  const peers = new Map<WebSocket, { id: string | null; defeated: boolean; alive: boolean; count: number; window: number }>();
  const joined = new Map<string, WebSocket>();
  const dtMs = 1000 / NETWORK.tickHz;
  let skipped = 0, maxTickMs = 0;
  const http = createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, protocol: VERSION, tick: arena.tick, tickHz: NETWORK.tickHz,
        players: arena.players.size, connections: peers.size, wildlife: arena.animals.size, carcasses: arena.food.size, capacity: arena.capacity, skipped, maxTickMs }));
      return;
    }
    if (options.staticRoot && (path === '/' || path.startsWith('/assets/'))) {
      const file = resolve(options.staticRoot, path === '/' ? 'index.html' : '.' + path);
      if (file.startsWith(resolve(options.staticRoot) + sep)) {
        try {
          const content = await readFile(file);
          res.writeHead(200, { 'Content-Type': mime[file.split('.').at(-1) ?? ''] ?? 'application/octet-stream' });
          res.end(content);
          return;
        } catch { /* Vite assets may be absent before build. */ }
      }
    }
    res.writeHead(404).end('Not found');
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: NETWORK.maxPayloadBytes, perMessageDeflate: false });
  http.on('upgrade', (req, sock, head) => {
    const port = (http.address() as { port: number }).port;
    const origins = new Set([port, options.clientPort ?? 5173].flatMap(p => [
      'http://127.0.0.1:' + p, 'http://localhost:' + p
    ]));
    if (req.url !== '/world' || !req.headers.origin || !origins.has(req.headers.origin)
      || peers.size >= arena.capacity + 12) {
      sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, sock, head, ws => wss.emit('connection', ws));
  });

  const send = (ws: WebSocket, value: ServerMessage) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > NETWORK.maxBufferedBytes) {
      ws.terminate();
      return;
    }
    ws.send(JSON.stringify(value));
  };
  const error = (ws: WebSocket, message: string) => send(ws, { type: 'error', message });

  wss.on('connection', ws => {
    const peer = { id: null as string | null, defeated: false, alive: true, count: 0, window: performance.now() };
    peers.set(ws, peer);
    ws.on('error', () => { /* close handler releases the slot. */ });
    ws.on('pong', () => { peer.alive = true; });
    ws.on('close', () => {
      if (peer.id) {
        arena.players.delete(peer.id);
        joined.delete(peer.id);
      }
      peers.delete(ws);
    });
    ws.on('message', (data, binary) => {
      const now = performance.now();
      if (now - peer.window >= 1000) {
        peer.window = now;
        peer.count = 0;
      }
      if (++peer.count > NETWORK.maxMessagesPerSecond) {
        ws.close(1008, 'Rate limit');
        return;
      }
      let raw: unknown;
      try { if (!binary) raw = JSON.parse(data.toString()); } catch { /* rejected below */ }
      const message = parseClient(raw);
      if (!message) return error(ws, 'Invalid message.');
      if (message.type === 'input') {
        if (!peer.id) {
          if (!peer.defeated) error(ws, 'Join the island first.');
          return;
        }
        arena.setInput(peer.id, message);
        return;
      }
      if (peer.id) return error(ws, 'Already on the island.');
      const id = randomUUID();
      const name = message.name.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 24) || 'Guest ' + id.slice(0, 4);
      const region = arena.join(id, name, message.palette, message.region);
      if (!region) return error(ws, arena.players.size >= arena.capacity ? 'The island is full. Try again shortly.'
        : 'No quiet hatch site is available. Try again shortly.');
      peer.id = id;
      peer.defeated = false;
      joined.set(id, ws);
      send(ws, { type: 'welcome', version: VERSION, seed: WORLD_SEED, id, region, yaw: arena.players.get(id)!.motion.yaw });
      const snapshot = arena.snapshot(id);
      if (snapshot) send(ws, snapshot);
    });
  });
  const heartbeat = setInterval(() => {
    for (const [ws, peer] of peers) {
      if (!peer.alive) ws.terminate();
      else { peer.alive = false; ws.ping(); }
    }
  }, 5000);

  await new Promise<void>((ready, reject) => {
    http.once('error', reject);
    http.listen(options.port, HOST, () => { http.removeListener('error', reject); ready(); });
  });

  let next = performance.now() + dtMs;
  let timer: ReturnType<typeof setTimeout>;
  const loop = () => {
    const now = performance.now();
    let steps = 0;
    while (now >= next && steps < NETWORK.maxCatchUpTicks) {
      const started = performance.now();
      for (const defeat of arena.step()) {
        const ws = joined.get(defeat.id);
        if (!ws) continue;
        const peer = peers.get(ws);
        if (peer) { peer.id = null; peer.defeated = true; }
        joined.delete(defeat.id);
        send(ws, { type: 'defeat', recap: defeat.recap });
      }
      if (arena.tick % (NETWORK.tickHz / NETWORK.snapshotHz) === 0) {
        for (const [id, ws] of joined) {
          const snapshot = arena.snapshot(id);
          if (snapshot) send(ws, snapshot);
        }
      }
      maxTickMs = Math.max(maxTickMs, performance.now() - started);
      next += dtMs;
      steps++;
    }
    if (next <= now) {
      skipped += Math.floor((now - next) / dtMs) + 1;
      next = now + dtMs;
    }
    timer = setTimeout(loop, Math.max(0, next - performance.now()));
  };
  timer = setTimeout(loop, dtMs);
  return {
    port: (http.address() as { port: number }).port,
    close: async () => {
      clearTimeout(timer);
      clearInterval(heartbeat);
      for (const ws of peers.keys()) ws.terminate();
      await Promise.all([
        new Promise<void>(done => wss.close(() => done())),
        new Promise<void>(done => http.close(() => done()))
      ]);
    }
  };
}

