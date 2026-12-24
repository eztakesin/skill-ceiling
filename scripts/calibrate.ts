/**
 * Prints how the scoring spreads simulated players apart.
 *
 *   npm run calibrate            (needs Node 22.18 or newer; it runs the TypeScript directly)
 *
 * These are models of players, not people. Use the table to sanity-check a balance change,
 * then confirm with real playtests.
 */
import { formatKm, TIERS, tierIndex } from '../src/core/balance.ts';
import { Bot, type BotName, BOTS } from '../src/core/bots.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { makeHarness, simulateRun } from '../src/core/sim.ts';

const RUNS = Number(process.argv[2] ?? 300);

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[i] as number;
}

console.log(`Simulated players, ${RUNS} runs each (models, not human playtests)\n`);
console.log('profile   p10     median  p90     liftoff  climb   slipstream  reach space  typical tier');
for (const name of Object.keys(BOTS) as BotName[]) {
  const totals: number[] = [];
  const parts = { reaction: 0, flick: 0, tracking: 0 };
  let space = 0;
  for (let i = 0; i < RUNS; i++) {
    const h = makeHarness(1000 + i);
    const bot = new Bot(BOTS[name], mulberry32(77 + i));
    simulateRun(h.game, bot, 0);
    const s = h.game.summary;
    if (!s) throw new Error(`run ${i} for ${name} did not finish`);
    totals.push(s.km);
    parts.reaction += s.kmByDrill.reaction;
    parts.flick += s.kmByDrill.flick;
    parts.tracking += s.kmByDrill.tracking;
    if (s.km >= 100) space++;
  }
  totals.sort((a, b) => a - b);
  const med = percentile(totals, 0.5);
  const tier = TIERS[tierIndex(med)] as (typeof TIERS)[number];
  console.log(
    [
      name.padEnd(9),
      formatKm(percentile(totals, 0.1)).padStart(6),
      formatKm(med).padStart(8),
      formatKm(percentile(totals, 0.9)).padStart(7),
      formatKm(parts.reaction / RUNS).padStart(9),
      formatKm(parts.flick / RUNS).padStart(8),
      formatKm(parts.tracking / RUNS).padStart(9),
      `${Math.round((space / RUNS) * 100)}%`.padStart(14),
      `  ${tier.name}`,
    ].join(''),
  );
}
