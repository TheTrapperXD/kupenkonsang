/**
 * Balance report: simulates many seeded games with random rosters and maps and
 * prints each character's win rate.
 *
 *   npm run balance                       # 5000 games
 *   npm run balance -- 20000              # more games
 *   npm run balance -- 5000 paris         # only one map
 *   npm run balance -- 5000 all 15        # fixed roster size (all 15 tributes)
 *   npm run balance -- 6000 --mbti=random # random MBTI per tribute per game → isolates MBTI's effect (per-letter table)
 *   npm run balance -- 6000 --mbti=none   # everyone neutral → isolates skill balance
 *
 * The simulation itself lives in src/engine/balance.ts (shared with the balance test);
 * the target band is BALANCE_TARGET in src/engine/config.ts.
 */
import { MAPS, MAX_PLAYERS, MIN_PLAYERS } from '../src/engine';
import { runBalance, type MbtiMode } from '../src/engine/balance';
import { BALANCE_TARGET } from '../src/engine/config';

const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const games = Number(args[0] ?? 5000);
const mapArg = args[1] ?? 'all';
const sizeArg = args[2] ? Number(args[2]) : null;
const mbtiMode = (flags.find((f) => f.startsWith('--mbti='))?.split('=')[1] ?? 'data') as MbtiMode;
const maps = mapArg === 'all' ? MAPS.map((m) => m.id) : [mapArg];
const [lo, hi] = BALANCE_TARGET.ratio;

const t0 = Date.now();
const r = runBalance({ games, maps, size: sizeArg, mbti: mbtiMode });

const pad = (v: string | number, n: number) => String(v).padEnd(n);
const lpad = (v: string | number, n: number) => String(v).padStart(n);
console.log(
  `\n${games} games · maps: ${mapArg} · roster size: ${sizeArg ?? `${MIN_PLAYERS}-${MAX_PLAYERS} random`} · MBTI: ${mbtiMode} · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
);
console.log(`avg cycles ${r.avgCycles.toFixed(2)} · avg phases ${r.avgPhases.toFixed(2)} · final showdowns ${(r.showdownRate * 100).toFixed(1)}%`);
console.log(
  'avg cycles by roster size (Final Showdown %): ' +
    Object.entries(r.bySize)
      .map(([n, v]) => `${n}: ${v.avgCycles.toFixed(1)} (${Math.round(v.showdownRate * 100)}%)`)
      .join(' · ') +
    '\n',
);
console.log(
  `${pad('Character', 10)}${pad('MBTI', 6)}${pad('Skill', 20)}${lpad('Games', 7)}${lpad('Wins', 7)}${lpad('Win %', 8)}${lpad('Fair %', 8)}${lpad('Ratio', 7)}${lpad('Kills', 7)}${lpad('Place', 7)}`,
);
console.log('-'.repeat(87));
for (const row of r.rows) {
  const flag = row.ratio > hi ? '  ▲ strong' : row.ratio < lo ? '  ▼ weak' : '';
  console.log(
    `${pad(row.name, 10)}${pad(row.mbti, 6)}${pad(row.skill, 20)}${lpad(row.games, 7)}${lpad(row.wins, 7)}${lpad((row.winRate * 100).toFixed(1), 8)}${lpad((row.fair * 100).toFixed(1), 8)}${lpad(row.ratio.toFixed(2), 7)}${lpad(row.kills.toFixed(2), 7)}${lpad(row.placement.toFixed(2), 7)}${flag}`,
  );
}
console.log(
  `\nRatio = win rate ÷ fair share (1/roster size). Target band ${lo.toFixed(2)}–${hi.toFixed(2)} (BALANCE_TARGET). Place = avg normalised finish (1.00 = always wins).`,
);

if (mbtiMode === 'random') {
  console.log('\nMBTI letter check (random MBTI per tribute, so skills are spread evenly across letters):');
  console.log(`${pad('Letter', 8)}${lpad('Ratio', 7)}${lpad('Fights/phase alive', 20)}${lpad('Place', 7)}`);
  for (const l of r.letters)
    console.log(`${pad(l.letter, 8)}${lpad(l.ratio.toFixed(2), 7)}${lpad(l.fightsPerPhase.toFixed(3), 20)}${lpad(l.placement.toFixed(2), 7)}`);
  console.log('Behaviour-only MBTI means each letter pair has ratios, fights and placements close to each other.');
}
console.log('Tune numbers in src/engine/config.ts.\n');
