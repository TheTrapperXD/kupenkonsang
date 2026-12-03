import { describe, expect, it } from 'vitest';
import { BALANCE, CHARACTERS, MAPS, Rng } from '..';
import { formatWhy, rollLabel } from '../../i18n/core';
import { simulate } from '../simulate';
import { nerdOptions, nerdPick, skillEV, vecnaOdds, vecnaResolve, type NerdContext, type VecnaOutcome } from '../skills';
import { findInDuels, sampleGames, vecnaUses, type VecnaUse } from './helpers';

const V = BALANCE.skills.vecna;
/** The odds from the design brief (per use). */
const SPEC = { nothing: 0.4725, damage: 0.3825, opponentDefeated: 0.095, selfAlone: 0.0475, both: 0.0025 };
const group = (o: string) =>
  o === 'nat20' || o === 'target_nat1' ? 'opponentDefeated' : o === 'self_nat1' ? 'selfAlone' : o === 'both_nat1' ? 'both' : o;

const uses = vecnaUses(sampleGames(1500, 'vecna'));

describe('Vecna Shot roll rules', () => {
  it('resolves each special face as specified', () => {
    const cases: [number, number, VecnaOutcome][] = [
      [20, 20, 'nat20'], // the caster's 20 beats the opponent's 20
      [20, 1, 'nat20'],
      [20, 5, 'nat20'],
      [1, 1, 'both_nat1'],
      [1, 20, 'self_nat1'],
      [1, 7, 'self_nat1'],
      [2, 1, 'target_nat1'],
      [19, 1, 'target_nat1'],
      [19, 20, 'nothing'], // the opponent's 20 has no special effect
      [10, 10, 'nothing'],
      [4, 9, 'nothing'],
      [5, 3, 'damage'],
    ];
    for (const [a, o, outcome] of cases) expect(vecnaResolve(a, o).outcome, `${a} vs ${o}`).toBe(outcome);
  });

  it('deals margin × marginMult magic damage, capped at damageCap', () => {
    for (let a = 2; a <= 19; a++)
      for (let o = 2; o < a; o++) {
        const r = vecnaResolve(a, o);
        expect(r.outcome).toBe('damage');
        expect(r.margin).toBe(a - o);
        expect(r.damage).toBe(Math.min((a - o) * V.marginMult, V.damageCap));
        expect(r.capped).toBe((a - o) * V.marginMult > V.damageCap);
      }
  });

  it('has exactly the specified odds over all 400 roll pairs', () => {
    const o = vecnaOdds();
    expect(o.nothing).toBeCloseTo(SPEC.nothing, 10);
    expect(o.damage).toBeCloseTo(SPEC.damage, 10);
    expect(o.nat20 + o.target_nat1).toBeCloseTo(SPEC.opponentDefeated, 10);
    expect(o.self_nat1).toBeCloseTo(SPEC.selfAlone, 10);
    expect(o.both_nat1).toBeCloseTo(SPEC.both, 10);
  });

  it('matches the specified odds over many seeded rolls', () => {
    const rng = new Rng('vecna-odds');
    const N = 400_000;
    const n: Record<string, number> = { nothing: 0, damage: 0, opponentDefeated: 0, selfAlone: 0, both: 0 };
    for (let i = 0; i < N; i++) n[group(vecnaResolve(rng.int(1, 20), rng.int(1, 20)).outcome)]++;
    for (const [k, p] of Object.entries(SPEC)) {
      const se = Math.sqrt((p * (1 - p)) / N);
      expect(Math.abs(n[k] / N - p), `${k}: ${n[k] / N} vs ${p}`).toBeLessThan(5 * se);
    }
  });
});

describe('Vecna Shot in the engine', () => {
  it('rolls both d20s from the engine RNG and applies the rule to them, with the specified odds', () => {
    expect(uses.length).toBeGreaterThan(1500);
    const n: Record<string, number> = { nothing: 0, damage: 0, opponentDefeated: 0, selfAlone: 0, both: 0 };
    for (const u of uses) {
      const [a, o] = u.beat.d20!;
      for (const v of [a, o]) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(20);
      }
      const r = vecnaResolve(a, o);
      expect(u.outcome).toBe(r.outcome);
      expect(u.beat.targets).toHaveLength(1);
      if (r.outcome === 'damage') {
        expect(u.beat.detail).toBe(String(r.damage));
        expect(u.s.beats).toContainEqual({ t: 'hit', who: u.beat.who, target: u.beat.targets![0], dmg: r.damage, via: 'vecna' });
      }
      n[group(r.outcome)]++;
    }
    // real games: the same odds within ~4 standard errors
    for (const [k, p] of Object.entries(SPEC)) {
      const se = Math.sqrt((p * (1 - p)) / uses.length);
      expect(Math.abs(n[k] / uses.length - p), k).toBeLessThan(4 * se + 0.002);
    }
  });

  it('is used at most once per cycle, and only by Able (or Tahto via Nerd Shot)', () => {
    const seen = new Set<string>();
    for (const u of uses) {
      expect(['able', 'tahto']).toContain(u.beat.who);
      const k = `${u.log.seed}|${u.beat.who}|${u.cycle}`;
      expect(seen.has(k), k).toBe(false);
      seen.add(k);
    }
  });

  it('defeats the right tribute for each outcome', () => {
    const counts: Record<string, number> = {};
    for (const u of uses) {
      counts[u.outcome] = (counts[u.outcome] ?? 0) + 1;
      const caster = u.beat.who;
      const target = u.beat.targets![0];
      // only defeats caused by this roll (the fight can go on and defeat either of them afterwards)
      const byVecna = (id: string) => u.s.beats.find((b) => b.t === 'defeat' && b.victim === id && b.by === caster && b.cause === 'Vecna Shot');
      const ownOne = (id: string) => u.s.beats.find((b) => b.t === 'defeat' && b.victim === id && b.cause === 'own natural 1');
      if (u.outcome === 'nat20' || u.outcome === 'target_nat1') {
        expect(byVecna(target)).toBeDefined();
        expect(ownOne(caster)).toBeUndefined();
      }
      if (u.outcome === 'self_nat1') {
        expect(ownOne(caster)).toMatchObject({ by: null }); // nobody gets the kill
        expect(byVecna(target)).toBeUndefined();
      }
      if (u.outcome === 'nothing') {
        // (Able and Tahto can both roll Vecna Shot in one scenario, so only look at this caster's beats)
        expect(u.s.beats.some((b) => b.t === 'hit' && b.via === 'vecna' && b.who === caster)).toBe(false);
        expect(u.s.beats.some((b) => b.t === 'defeat' && ((b.by === caster && b.cause === 'Vecna Shot') || (b.victim === caster && b.cause === 'own natural 1')))).toBe(false);
      }
    }
    for (const o of ['nothing', 'damage', 'nat20', 'target_nat1', 'self_nat1']) expect(counts[o], o).toBeGreaterThan(0);
  });

  it('both natural 1s with others still alive: both are defeated, the caster first', () => {
    const both = [
      ...uses.filter((u) => u.outcome === 'both_nat1' && u.aliveBefore.length > 2),
      ...vecnaUses(sampleGames(1500, 'vecna-both')).filter((u) => u.outcome === 'both_nat1' && u.aliveBefore.length > 2),
    ];
    expect(both.length).toBeGreaterThan(0);
    for (const u of both) {
      const caster = u.beat.who;
      const target = u.beat.targets![0];
      expect(u.s.defeated).toEqual(expect.arrayContaining([caster, target]));
      expect(u.s.defeated.indexOf(caster)).toBeLessThan(u.s.defeated.indexOf(target));
    }
  });

  it('both natural 1s in the final two: Able is defeated, the other tribute survives at 1 HP and wins', () => {
    const u = findInDuels(['able', 'joey'], (x) => x.outcome === 'both_nat1');
    expect(u).not.toBeNull();
    const { log, s, beat } = u!;
    expect(beat.who).toBe('able');
    expect(s.defeated).toEqual(['able']);
    expect(s.beats).toContainEqual({ t: 'survive', who: 'joey' });
    expect(s.hp.find((h) => h.id === 'joey')?.after).toBe(1);
    expect(log.result.winner).toBe('joey');
    expect(log.result.placements).toEqual(['able', 'joey']);
    const result = s.rolls.find((r) => r.key === 'vecnaResult')!;
    expect(result.why?.map((w) => w.k)).toContain('vecnaLastStand');
  });

  it('works with a full 15-tribute roster on every map, deterministically', () => {
    const ALL = CHARACTERS.map((c) => c.id);
    expect(ALL).toHaveLength(15);
    for (const m of MAPS) {
      const a = simulate({ seed: `fifteen-${m.id}`, mapId: m.id, roster: ALL });
      expect(a.result.placements).toHaveLength(15);
      expect(new Set(a.result.placements)).toEqual(new Set(ALL));
      expect(JSON.stringify(simulate({ seed: `fifteen-${m.id}`, mapId: m.id, roster: ALL }))).toBe(JSON.stringify(a));
    }
  });
});

describe('Vecna Shot in "Show the math"', () => {
  const check = (u: VecnaUse) => {
    const [a, o] = u.beat.d20!;
    const d20s = u.s.rolls.filter((r) => r.key === 'd20');
    const i = d20s.findIndex((r, j) => r.args?.who === u.beat.who && r.roll === a && d20s[j + 1]?.roll === o);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(d20s[i]).toMatchObject({ range: [1, 20] });
    expect(d20s[i + 1]).toMatchObject({ args: { who: u.beat.targets![0] }, roll: o, range: [1, 20] });
    const result = u.s.rolls.find((r) => r.key === 'vecnaResult' && r.args?.who === u.beat.who)!;
    expect(result.args?.outcome).toBe(u.outcome);
    const render = (lang: 'en' | 'th') =>
      [d20s[i], d20s[i + 1], result].map((r) => `${rollLabel(r, lang)} ${formatWhy(r.why, lang)}`).join(' | ');
    const en = render('en');
    const th = render('th');
    expect(en).toContain(`${a} vs ${o}`);
    expect(th).toContain(`${a} ต่อ ${o}`);
    expect(en).toContain(`margin ${a - o}`);
    expect(th).toContain(`ส่วนต่าง ${a - o}`);
    if (u.outcome === 'damage') {
      expect(en).toContain(`${a - o} × ${V.marginMult} = ${u.beat.detail} magic damage`);
      expect(th).toContain(`${a - o} × ${V.marginMult} = ความเสียหายเวทมนตร์ ${u.beat.detail}`);
      expect(result.roll).toBe(Number(u.beat.detail));
    }
    if (a === 20) {
      expect(en).toContain('natural 20: the opponent is defeated');
      expect(th).toContain('ได้ 20 แต้มเต็ม: คู่ต่อสู้ตกรอบ');
    }
    if (a === 1) {
      expect(en).toContain("caster's natural 1");
      expect(th).toContain('คนทอยได้ 1 แต้ม');
    }
    if (o === 1 && a !== 20) {
      expect(en).toContain("opponent's natural 1");
      expect(th).toContain('คู่ต่อสู้ได้ 1 แต้ม');
    }
    for (const s of [en, th]) expect(s).not.toMatch(/[{}]|undefined|NaN/);
  };

  it.each(['nothing', 'damage', 'nat20', 'target_nat1', 'self_nat1', 'both_nat1'])(
    'shows both rolls, the margin, the damage and the rule triggered (%s)',
    (outcome) => {
      const u = uses.find((x) => x.outcome === outcome) ?? findInDuels(['able', 'pann'], (x) => x.outcome === outcome);
      expect(u).toBeTruthy();
      check(u!);
    },
  );
});

describe('Tahto and Vecna Shot', () => {
  const base: NerdContext = {
    mode: 'fight',
    hpRatio: 1,
    losing: false,
    ambushed: false,
    forced: false,
    targetable: 1,
    enemiesInFight: 1,
    enemiesInZone: 1,
    alliesInZone: 0,
    weakestTargetHp: 80,
    invisibleEnemies: 0,
    terrain: ['urban'],
    missingGear: false,
  };

  it('scores Vecna Shot as its expected value minus the cost of his own natural 1', () => {
    const [opt] = nerdOptions(['vecna'], base);
    const o = vecnaOdds();
    expect(opt.usable).toBe(true);
    expect(opt.score).toBeCloseTo(skillEV('vecna') - BALANCE.skills.nerd.pick.vecnaSelfDefeatCost * (o.self_nat1 + o.both_nat1), 1);
    expect(nerdOptions(['vecna'], { ...base, targetable: 0 })[0].usable).toBe(false); // needs a visible target
    expect(nerdOptions(['vecna'], { ...base, mode: 'solo' })[0].usable).toBe(false);
    expect(nerdPick(['vecna', 'invisibility', 'roblox'], base)?.skill).toBe('vecna'); // the only usable one in a calm fight
  });

  it('rolls his own d20 and can be defeated by his own natural 1', () => {
    // Tahto vs Able: Tahto draws from all 14 skills, so search duels until he picks Vecna Shot and rolls a 1
    const u = findInDuels(['tahto', 'able'], (x) => x.beat.who === 'tahto' && x.outcome === 'self_nat1', 4000, 'tahto-vecna');
    expect(u).not.toBeNull();
    const { s, beat, log } = u!;
    expect(beat.skill).toBe('vecna');
    expect(s.rolls.find((r) => r.key === 'nerdPick')?.args?.skill).toBe('vecna');
    expect(s.rolls.find((r) => r.key === 'd20')).toMatchObject({ args: { who: 'tahto' }, roll: 1 });
    expect(s.beats).toContainEqual({ t: 'defeat', victim: 'tahto', by: null, cause: 'own natural 1' });
    expect(log.result.winner).toBe('able');
  });

  it('uses the same rules when Tahto casts it', () => {
    // he draws Vecna Shot in about 3 of 14 cycles now (all skills, not just the roster's), so play more games
    const logs = Array.from({ length: 900 }, (_, i) => simulate({ seed: `tv-${i}`, mapId: MAPS[i % MAPS.length].id, roster: ['tahto', 'able', 'joey'] }));
    const tahto = vecnaUses(logs).filter((u) => u.beat.who === 'tahto');
    expect(tahto.length).toBeGreaterThan(50);
    for (const u of tahto) expect(u.outcome).toBe(vecnaResolve(...u.beat.d20!).outcome);
  });
});
