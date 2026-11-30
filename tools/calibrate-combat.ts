import { Arena } from '../apps/server/src/simulation/arena.ts';
import { onGround, STEP } from '../packages/shared/src/movement.ts';
import { ACTION, neutral } from '../packages/shared/src/protocol.ts';
import { GROWTH, SPECIES } from '../packages/shared/src/survival.ts';
import { COMBAT, PALETTES } from '../packages/shared/src/tuning.ts';
import type { Palette } from '../packages/shared/src/tuning.ts';

function duel(first: Palette, second: Palette, ratio: number) {
  const arena = new Arena(2);
  if (!arena.join('a', 'First', first) || !arena.join('b', 'Second', second)) throw new Error('Duel admission failed');
  const players = ['a', 'b'].map(id => arena.players.get(id)!);
  for (const [index, life] of players.entries()) {
    life.nutrition = GROWTH.nutritionK * (ratio ** (1 / GROWTH.exponent) - 1);
    life.scale = GROWTH.hatchScale * Math.cbrt(ratio);
    life.health = life.healthMax = COMBAT.healthMax * SPECIES[life.palette].health * ratio ** .55;
    life.motion = onGround(1, index ? 90 - 8 * life.scale : 90, index ? Math.PI : 0);
  }
  let result: Palette | 'draw' = 'draw';
  for (let tick = 1; tick < 25 / STEP; tick++) {
    for (const [index, life] of players.entries()) {
      arena.setInput(life.id, { ...neutral(index ? Math.PI : 0, -.16, tick), buttons: ACTION.breath });
    }
    const defeats = arena.step();
    if (defeats.length) {
      if (defeats.length === 1) result = defeats[0].id === 'a' ? second : first;
      break;
    }
  }
  return { first, second, result, seconds: Math.round(arena.time * 10) / 10 };
}

for (const ratio of [1, 40, 120]) {
  const rows = PALETTES.flatMap((first, i) => PALETTES.slice(i + 1).map(second => duel(first, second, ratio)));
  console.log(JSON.stringify({ ratio, rows }));
}
