/**
 * Balance runner shared by `npm run balance` (scripts/balance.ts) and the balance test.
 * Simulates seeded games with random rosters and maps; deterministic, so the same options always give the same numbers.
 */
import { CHARACTERS, MAX_PLAYERS, MIN_PLAYERS } from './data/characters';
import { MAPS } from './data/maps';
import { Rng } from './rng';
import { simulate } from './simulate';

export type MbtiMode = 'data' | 'random' | 'none';

interface BalanceOptions {
  games: number;
  /** map ids to pick from (default: all) */
  maps?: string[];
  /** fixed roster size (default: random MIN_PLAYERS–MAX_PLAYERS) */
  size?: number | null;
  mbti?: MbtiMode;
}

interface CharacterRow {
  id: string;
  name: string;
  mbti: string;
  skill: string;
  games: number;
  wins: number;
  winRate: number;
  /** average fair share (1 / roster size) over the games played */
  fair: number;
  /** winRate / fair: 1.00 = exactly fair */
  ratio: number;
  kills: number;
  /** average normalised finish: 0 = first out, 1 = always wins */
  placement: number;
}

interface LetterRow {
  letter: string;
  ratio: number;
  fightsPerPhase: number;
  placement: number;
}

interface BalanceReport {
  games: number;
  avgCycles: number;
  avgPhases: number;
  showdownRate: number;
  bySize: Record<number, { games: number; avgCycles: number; showdownRate: number }>;
  /** sorted by ratio, strongest first */
  rows: CharacterRow[];
  /** only filled with mbti: 'random' */
  letters: LetterRow[];
}

const LETTERS = ['E', 'I', 'S', 'N', 'T', 'F', 'J', 'P'];

export function runBalance(opts: BalanceOptions): BalanceReport {
  const { games, size: sizeArg = null, mbti: mbtiMode = 'data' } = opts;
  const maps = opts.maps ?? MAPS.map((m) => m.id);
  const rng = new Rng('balance-script');
  const mbtiRng = new Rng('balance-mbti');
  const stats = Object.fromEntries(CHARACTERS.map((c) => [c.id, { games: 0, wins: 0, expected: 0, kills: 0, placementSum: 0 }]));
  const letterStats = Object.fromEntries(LETTERS.map((l) => [l, { games: 0, wins: 0, expected: 0, fights: 0, phasesAlive: 0, placementSum: 0 }]));
  let totalCycles = 0;
  let totalPhases = 0;
  let showdowns = 0;
  const bySize: Record<number, { games: number; cycles: number; showdowns: number }> = {};

  const randomMbti = () =>
    [mbtiRng.pick(['E', 'I']), mbtiRng.pick(['S', 'N']), mbtiRng.pick(['T', 'F']), mbtiRng.pick(['J', 'P'])].join('');

  for (let g = 0; g < games; g++) {
    const size = sizeArg ?? rng.int(MIN_PLAYERS, MAX_PLAYERS);
    const roster = rng.sample(
      CHARACTERS.map((c) => c.id),
      size,
    );
    const mapId = rng.pick(maps);
    const mbti: Record<string, string | null> | undefined =
      mbtiMode === 'random'
        ? Object.fromEntries(roster.map((id) => [id, randomMbti()]))
        : mbtiMode === 'none'
          ? Object.fromEntries(roster.map((id) => [id, null]))
          : undefined;
    const log = simulate({ seed: `bal-${g}`, mapId, roster, mbti });
    totalCycles += log.result.cycles;
    totalPhases += log.result.phases;
    const hadShowdown = log.phases.some((p) => p.events.some((e) => e.beats.some((b) => b.t === 'showdown')));
    if (hadShowdown) showdowns++;
    const sz = (bySize[size] ??= { games: 0, cycles: 0, showdowns: 0 });
    sz.games++;
    sz.cycles += log.result.cycles;
    if (hadShowdown) sz.showdowns++;

    const fights: Record<string, number> = {};
    for (const p of log.phases)
      for (const s of p.scenarios)
        if (s.type === 'fight' || s.type === 'ambush' || s.type === 'betrayal') for (const id of s.participants) fights[id] = (fights[id] ?? 0) + 1;

    const phasesAlive: Record<string, number> = {};
    log.phases.forEach((_p, i) => {
      for (const id of i === 0 ? log.roster : log.phases[i - 1].alive) phasesAlive[id] = (phasesAlive[id] ?? 0) + 1;
    });

    log.result.placements.forEach((id, i) => {
      const s = stats[id];
      const place = size > 1 ? i / (size - 1) : 1;
      s.games++;
      s.expected += 1 / size;
      s.kills += log.result.kills[id];
      s.placementSum += place;
      if (mbti?.[id]) {
        for (const l of mbti[id]!) {
          const ls = letterStats[l];
          ls.games++;
          ls.expected += 1 / size;
          ls.fights += fights[id] ?? 0;
          ls.phasesAlive += phasesAlive[id] ?? 0;
          ls.placementSum += place;
          if (id === log.result.winner) ls.wins++;
        }
      }
    });
    stats[log.result.winner].wins++;
  }

  const n = (v: number) => Math.max(1, v);
  const rows: CharacterRow[] = CHARACTERS.map((c) => {
    const s = stats[c.id];
    const winRate = s.wins / n(s.games);
    const fair = s.expected / n(s.games);
    return {
      id: c.id,
      name: c.name,
      mbti: mbtiMode === 'data' ? (c.mbti ?? '—') : mbtiMode === 'none' ? '—' : 'rand',
      skill: c.skill.name,
      games: s.games,
      wins: s.wins,
      winRate,
      fair,
      ratio: fair ? winRate / fair : 0,
      kills: s.kills / n(s.games),
      placement: s.placementSum / n(s.games),
    };
  }).sort((a, b) => b.ratio - a.ratio);

  const letters: LetterRow[] =
    mbtiMode === 'random'
      ? LETTERS.map((l) => {
          const s = letterStats[l];
          return {
            letter: l,
            ratio: s.wins / n(s.games) / (s.expected / n(s.games)),
            fightsPerPhase: s.fights / n(s.phasesAlive),
            placement: s.placementSum / n(s.games),
          };
        })
      : [];

  return {
    games,
    avgCycles: totalCycles / n(games),
    avgPhases: totalPhases / n(games),
    showdownRate: showdowns / n(games),
    bySize: Object.fromEntries(
      Object.entries(bySize).map(([k, v]) => [Number(k), { games: v.games, avgCycles: v.cycles / v.games, showdownRate: v.showdowns / v.games }]),
    ),
    rows,
    letters,
  };
}
