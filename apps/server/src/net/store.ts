import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Store } from './guests.ts';

export function sqlite(path: string): Store & { close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (row.user_version > 1) { db.close(); throw new Error('Island database needs a newer server.'); }
  if (!row.user_version) {
    db.exec('BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS island (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL); PRAGMA user_version=1; COMMIT;');
  }
  const read = db.prepare('SELECT state FROM island WHERE id=1');
  const write = db.prepare('INSERT INTO island (id, state) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state');
  return {
    load() { return (read.get() as { state: string } | undefined)?.state ?? null; },
    save(state) { write.run(state); },
    close() { db.close(); }
  };
}
