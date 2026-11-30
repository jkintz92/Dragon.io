import { Arena } from '../apps/server/src/simulation/arena.ts';
import { onGround } from '../packages/shared/src/movement.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { terrainHeight } from '../packages/shared/src/world.ts';

function run(hotspot: boolean) {
  const arena = new Arena(50, true);
  const keep = ['one', 'two'];
  for (const [i, id] of keep.entries()) {
    if (!arena.join(id, 'Observer ' + id, i ? 'jade' : 'ember', i ? 'valley' : 'coast')) throw new Error('admission failed');
  }
  if (hotspot) {
    const x = 0, z = 91;
    arena.food.set('benchmark-carcass', { id: 'benchmark-carcass', x, y: terrainHeight(x, z), z,
      kind: 'dragon', name: 'Hotspot carcass', palette: 'ash', scale: 3.3, initial: 900, amount: 900, expires: 90 });
    [...arena.players.values()].filter(actor => actor.brain).slice(0, 16).forEach((actor, i) => {
      const angle = i * Math.PI / 8;
      actor.motion = onGround(x + Math.sin(angle) * 13, z + Math.cos(angle) * 13, angle);
    });
  }
  const tickTimes: number[] = [], snapshotSizes: number[] = [];
  let minimum = 50;
  for (let tick = 1; tick <= 1800; tick++) {
    const start = performance.now();
    for (const [index, id] of keep.entries()) {
      if (!arena.players.has(id)) arena.join(id, 'Observer ' + id, index ? 'jade' : 'ember');
      const life = arena.players.get(id);
      if (!life) continue;
      const yaw = (Math.floor(tick / 38) % 8) * Math.PI / 4 - Math.PI;
      arena.setInput(id, { ...neutral(yaw, -.08, tick), forward: 1,
        buttons: hotspot && index === 0 && tick % 58 < 23 ? ACTION.breath : 0 });
    }
    arena.step();
    if (tick % 2 === 0) for (const id of keep) {
      const frame = arena.snapshot(id);
      if (frame) snapshotSizes.push(Buffer.byteLength(JSON.stringify(frame)));
    }
    tickTimes.push(performance.now() - start);
    minimum = Math.min(minimum, arena.players.size);
  }
  const percentile = (array: number[], p: number) => array.sort((a, b) => a - b)[Math.min(array.length - 1, Math.ceil(array.length * p) - 1)];
  console.log(JSON.stringify({ scenario: hotspot ? '16-bot carcass hotspot' : 'mixed roaming', simulatedSeconds: 90,
    capacity: 50, minimum, population: arena.players.size, humanSlots: arena.humanCount, ...arena.ecologyMetrics(),
    medianTickMs: percentile(tickTimes, .5), p95TickMs: percentile(tickTimes, .95), maxTickMs: percentile(tickTimes, 1),
    p95SnapshotBytes: percentile(snapshotSizes, .95), ...arena.stats }));
}
run(false);
run(true);
