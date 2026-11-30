import { resolve } from 'node:path';
import { serve } from './net/server.ts';

const port = Number(process.env.DRAGON_PORT ?? 8787);
const capacity = Number(process.env.DRAGON_CAPACITY ?? 50);
if (!Number.isInteger(port) || port < 1 || port > 65535
  || !Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
  throw new Error('Set DRAGON_PORT to 1–65535 and DRAGON_CAPACITY to 1–100.');
}
const server = await serve({ port, capacity, populate: process.env.DRAGON_BOTS !== '0',
  storage: process.env.DRAGON_DB ?? resolve('data/island.sqlite'), staticRoot: resolve('apps/client/dist') });
console.log('Dragon Survival authority running on http://127.0.0.1:' + server.port);
const stop = () => { void server.close(); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

