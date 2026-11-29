import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const options = { cwd: root, stdio: 'inherit' };
const processes = [
  spawn(process.execPath, ['--watch', 'apps/server/src/index.ts'], options),
  spawn(process.execPath, ['../../node_modules/vite/bin/vite.js'], {
    ...options, cwd: fileURLToPath(new URL('../apps/client/', import.meta.url))
  })
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of processes) child.kill();
  process.exitCode = code;
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
for (const child of processes) {
  child.on('exit', code => stop(code ?? 1));
  child.on('error', error => { console.error(error); stop(1); });
}
