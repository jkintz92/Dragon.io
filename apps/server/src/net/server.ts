import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { parseClient } from '../../../../packages/shared/src/protocol.ts';
import type { ServerMessage } from '../../../../packages/shared/src/protocol.ts';
import { NETWORK, VERSION } from '../../../../packages/shared/src/tuning.ts';
import { Arena } from '../simulation/arena.ts';
import { Guests } from './guests.ts';
import type { ContinuityRules, Seat } from './guests.ts';
import { sqlite } from './store.ts';

interface Options { populate?: boolean; port: number; capacity?: number; staticRoot?: string; clientPort?: number;
  storage?: string; rules?: ContinuityRules }
const HOST = '127.0.0.1';
const mime: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' };

export async function serve(options: Options) {
  const arena = new Arena(options.capacity, options.populate);
  const store = sqlite(options.storage ?? ':memory:');
  let guests: Guests;
  try { guests = new Guests(arena, store, options.rules); }
  catch (error) { store.close(); throw error; }

  const peers = new Map<WebSocket, Seat>();
  const stale = new Set<WebSocket>();
  const dtMs = 1000 / NETWORK.tickHz;
  let skipped = 0, maxTickMs = 0;
  let stopping = false;
  function validOrigin(origin: string | undefined) {
    const port = (http.address() as { port: number }).port;
    return [port, options.clientPort ?? 5173].some(p => origin === 'http://127.0.0.1:' + p || origin === 'http://localhost:' + p);
  }
  const http = createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/guest') {
      if (req.method !== 'POST' || (req.headers.origin && !validOrigin(req.headers.origin))) {
        res.writeHead(403).end();
        return;
      }
      try {
        const result = await guests.visit(req.headers.cookie, false);
        if (result.cookie) res.setHeader('Set-Cookie', result.cookie);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(result.profile));
      } catch {
        res.writeHead(503).end('Guest storage unavailable');
      }
      return;
    }
    if (path === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, protocol: VERSION, tick: arena.tick, tickHz: NETWORK.tickHz,
        players: arena.humanCount, bots: arena.players.size - arena.humanCount, connections: peers.size,
        ...arena.ecologyMetrics(), capacity: arena.capacity, skipped, maxTickMs }));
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
        } catch { /* Build artifacts may be absent before local compilation. */ }
      }
    }
    res.writeHead(404).end('Not found');
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: NETWORK.maxPayloadBytes, perMessageDeflate: false });
  http.on('upgrade', async (req, sock, head) => {
    sock.on('error', () => sock.destroy());
    if (req.url !== '/world' || !validOrigin(req.headers.origin) || peers.size >= arena.capacity + 12) {
      sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const guest = await guests.authenticate(req.headers.cookie).catch(() => null);
    if (!guest || stopping || peers.size >= arena.capacity + 12) {
      sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (!sock.destroyed) wss.handleUpgrade(req, sock, head, ws => attach(ws, guest));
  });

  function attach(ws: WebSocket, guest: string) {
    function send(value: ServerMessage) {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > NETWORK.maxBufferedBytes) { ws.terminate(); return; }
      ws.send(JSON.stringify(value));
    }
    const seat = guests.attach(guest, send);
    peers.set(ws, seat);
    let count = 0, window = performance.now();
    ws.on('error', () => { /* close releases the socket while the life remains vulnerable. */ });
    ws.on('pong', () => stale.delete(ws));
    ws.on('close', () => {
      peers.delete(ws);
      stale.delete(ws);
      if (!stopping) guests.disconnect(seat);
    });
    ws.on('message', (data, binary) => {
      const now = performance.now();
      if (now - window >= 1000) { window = now; count = 0; }
      if (++count > NETWORK.maxMessagesPerSecond) { ws.close(1008, 'Rate limit'); return; }
      let raw: unknown;
      try { if (!binary) raw = JSON.parse(data.toString()); } catch { /* Rejected below. */ }
      const message = parseClient(raw);
      if (!message) return send({ type: 'error', message: 'Invalid message.' });
      guests.receive(seat, message);
    });
  }
  const heartbeat = setInterval(() => {
    for (const ws of peers.keys()) {
      if (stale.has(ws)) ws.terminate();
      else { stale.add(ws); ws.ping(); }
    }
  }, 5000);

  try {
    await new Promise<void>((ready, reject) => {
      http.once('error', reject);
      http.listen(options.port, HOST, () => { http.removeListener('error', reject); ready(); });
    });
  } catch (error) { clearInterval(heartbeat); store.close(); throw error; }

  let next = performance.now() + dtMs;
  let timer: ReturnType<typeof setTimeout>;
  function loop() {
    const now = performance.now();
    let steps = 0;
    while (now >= next && steps++ < NETWORK.maxCatchUpTicks) {
      const entered = performance.now();
      guests.step();
      maxTickMs = Math.max(maxTickMs, performance.now() - entered);
      next += dtMs;
    }
    if (next <= now) {
      skipped += Math.floor((now - next) / dtMs) + 1;
      next = now + dtMs;
    }
    timer = setTimeout(loop, Math.max(0, next - performance.now()));
  }
  timer = setTimeout(loop, dtMs);
  return {
    port: (http.address() as { port: number }).port,
    close: async () => {
      if (stopping) return;
      stopping = true;
      clearTimeout(timer);
      clearInterval(heartbeat);
      try { guests.checkpoint(); }
      finally {
        for (const ws of peers.keys()) ws.terminate();
        await Promise.all([
          new Promise<void>(done => wss.close(() => done())),
          new Promise<void>(done => http.close(() => done()))
        ]);
        store.close();
      }
    }
  };
}

