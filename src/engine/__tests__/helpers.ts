import { CHARACTERS, MAPS, MAX_PLAYERS, MIN_PLAYERS } from '..';
import { Rng } from '../rng';
import { simulate } from '../simulate';
import type { Beat, GameLog, Scenario } from '../types';

/** A deterministic batch of varied games used by the rule tests. */
export function sampleGames(n: number, tag = 'rules'): GameLog[] {
  const rng = new Rng(`tests-${tag}`);
  const out: GameLog[] = [];
  for (let i = 0; i < n; i++) {
    const size = rng.int(MIN_PLAYERS, MAX_PLAYERS);
    const roster = rng.sample(
      CHARACTERS.map((c) => c.id),
      size,
    );
    out.push(simulate({ seed: `${tag}-${i}`, mapId: rng.pick(MAPS).id, roster }));
  }
  return out;
}

export function* allScenarios(log: GameLog): Generator<{ s: Scenario; cycle: number; phaseIndex: number }> {
  for (const p of log.phases) for (const s of [...p.events, ...p.scenarios]) yield { s, cycle: p.cycle, phaseIndex: p.index };
}

export function* allBeats(log: GameLog): Generator<{ b: Beat; s: Scenario; cycle: number }> {
  for (const { s, cycle } of allScenarios(log)) for (const b of s.beats) yield { b, s, cycle };
}

export interface VecnaUse {
  log: GameLog;
  s: Scenario;
  beat: Extract<Beat, { t: 'skill' }>;
  /** beat outcome without the "d20_" prefix */
  outcome: string;
  cycle: number;
  /** tributes alive just before this phase */
  aliveBefore: string[];
}

/** Every Vecna Shot roll (by Able, or Tahto via Nerd Shot) in the given games. */
export function vecnaUses(logs: GameLog[]): VecnaUse[] {
  const out: VecnaUse[] = [];
  for (const log of logs)
    log.phases.forEach((p, i) => {
      for (const s of [...p.events, ...p.scenarios])
        for (const b of s.beats)
          if (b.t === 'skill' && b.d20)
            out.push({ log, s, beat: b, outcome: b.outcome.replace(/^d20_/, ''), cycle: p.cycle, aliveBefore: i === 0 ? log.roster : log.phases[i - 1].alive });
    });
  return out;
}

/** Search 2-player games (fixed seed order, so deterministic) until `want` matches a Vecna Shot roll. */
export function findInDuels(roster: [string, string], want: (u: VecnaUse) => boolean, tries = 4000, tag = 'duel'): VecnaUse | null {
  for (let i = 0; i < tries; i++) {
    const log = simulate({ seed: `${tag}-${i}`, mapId: MAPS[i % MAPS.length].id, roster });
    const hit = vecnaUses([log]).find(want);
    if (hit) return hit;
  }
  return null;
}
