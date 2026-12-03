import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '..';
import { runBalance } from '../balance';
import { BALANCE_TARGET } from '../config';

/**
 * Balance guard: every tribute's win ratio must stay inside BALANCE_TARGET.ratio (src/engine/config.ts).
 * Same games as `npm run balance -- <testGames>`, so a failure can be reproduced and inspected with that command.
 * Seeded and deterministic: it never flakes, it only changes when the engine or the numbers change.
 */
describe('balance', () => {
  it(
    `every tribute's win ratio stays within ${BALANCE_TARGET.ratio[0]}–${BALANCE_TARGET.ratio[1]} over ${BALANCE_TARGET.testGames} games`,
    () => {
      const [lo, hi] = BALANCE_TARGET.ratio;
      const report = runBalance({ games: BALANCE_TARGET.testGames });
      expect(report.rows).toHaveLength(CHARACTERS.length);
      for (const r of report.rows) expect(r.games, `${r.name} never played`).toBeGreaterThan(0);
      const outside = report.rows
        .filter((r) => r.ratio < lo || r.ratio > hi)
        .map((r) => `${r.name} (${r.skill}) ${r.ratio.toFixed(3)}`);
      expect(outside, `outside the ${lo}–${hi} band; run \`npm run balance -- ${BALANCE_TARGET.testGames}\` for the full table`).toEqual([]);
    },
    180_000,
  );
});
