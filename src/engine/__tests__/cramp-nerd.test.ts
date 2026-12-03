import { describe, expect, it } from 'vitest';
import { BALANCE, CHARACTERS, MAPS, Rng } from '..';
import { simulate } from '../simulate';
import { nerdOptions, nerdPick, type NerdContext } from '../skills';
import type { GameLog } from '../types';
import { allBeats, sampleGames } from './helpers';

const games = sampleGames(500, 'cramp');

/** Every (who, cycle) where a skill was used / a cramp happened / a crampRest was announced / a draft happened. */
function index(g: GameLog) {
  const used = new Set<string>();
  const cramps: { who: string; cycle: number; skill: string }[] = [];
  const rests = new Set<string>();
  const drafts = new Set<string>();
  for (const { b, cycle } of allBeats(g)) {
    if (b.t === 'skill') used.add(`${b.who}@${cycle}`);
    if (b.t === 'cramp') cramps.push({ who: b.who, cycle, skill: b.skill });
    if (b.t === 'crampRest') rests.add(`${b.who}@${cycle}`);
    if (b.t === 'draft') drafts.add(`${b.who}@${cycle}`);
  }
  const aliveAtDay = (who: string, cycle: number) => {
    const day = g.phases.find((p) => p.cycle === cycle && p.kind === 'day');
    if (!day) return false;
    const prev = g.phases[day.index - 1];
    return (prev ? prev.alive : g.roster).includes(who);
  };
  return { used, cramps, rests, drafts, aliveAtDay };
}

describe('Liverpool Shot cramp', () => {
  it('cramps about 20% of kicks (BALANCE.skills.liverpool.crampChance)', () => {
    let kicks = 0;
    let cramps = 0;
    for (const g of sampleGames(1500, 'cramp-rate'))
      for (const { b } of allBeats(g)) {
        if (b.t === 'skill' && b.skill === 'liverpool' && (b.outcome === 'hit' || b.outcome === 'miss')) kicks++;
        if (b.t === 'cramp') cramps++;
      }
    expect(kicks).toBeGreaterThan(400);
    const rate = cramps / kicks;
    expect(rate).toBeGreaterThan(BALANCE.skills.liverpool.crampChance - 0.05);
    expect(rate).toBeLessThan(BALANCE.skills.liverpool.crampChance + 0.05);
  });

  it('locks the skill for exactly the next cycle: cramp on cycle N → no skill on N+1 → available on N+2', () => {
    let checked = 0;
    let usedAgainAfterLockout = 0;
    for (const g of games) {
      const { used, cramps, rests, aliveAtDay } = index(g);
      for (const c of cramps) {
        expect(used.has(`${c.who}@${c.cycle + 1}`), `${c.who} used a skill in the lockout cycle`).toBe(false);
        if (aliveAtDay(c.who, c.cycle + 1)) {
          checked++;
          expect(rests.has(`${c.who}@${c.cycle + 1}`), `${c.who} should get a "still cramping" event`).toBe(true);
        }
        if (used.has(`${c.who}@${c.cycle + 2}`)) usedAgainAfterLockout++;
      }
      // a "still cramping" event only ever follows a cramp in the previous cycle
      for (const r of rests) {
        const [who, cyc] = r.split('@');
        expect(cramps.some((c) => c.who === who && c.cycle === Number(cyc) - 1)).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(usedAgainAfterLockout).toBeGreaterThan(0);
  });

  it('only affects skill use: a cramped tribute still moves, fights and keeps HP', () => {
    let fought = 0;
    for (const g of games) {
      const { cramps } = index(g);
      for (const c of cramps) {
        for (const p of g.phases.filter((p) => p.cycle === c.cycle + 1))
          for (const s of p.scenarios)
            for (const b of s.beats) if ((b.t === 'hit' || b.t === 'miss') && b.who === c.who && !b.via) fought++;
      }
      // no HP is ever lost to a cramp: cramp beats never come with damage to the kicker from the cramp itself
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios])
          if (s.type === 'cramp') for (const h of s.hp) expect(h.after).toBe(h.before);
    }
    expect(fought).toBeGreaterThan(0);
  });

  it('applies to Tahto when he uses Liverpool Shot through Nerd Shot', () => {
    const rng = new Rng('tahto-cramp');
    let tahtoCramps = 0;
    const others = CHARACTERS.map((c) => c.id).filter((id) => id !== 'tahto' && id !== 'satang');
    for (let i = 0; i < 3000 && tahtoCramps < 5; i++) {
      const roster = ['satang', 'tahto', ...rng.sample(others, rng.int(2, 6))];
      const g = simulate({ seed: `tc-${i}`, mapId: rng.pick(MAPS).id, roster });
      const { used, cramps, drafts, rests, aliveAtDay } = index(g);
      for (const c of cramps.filter((c) => c.who === 'tahto')) {
        tahtoCramps++;
        expect(c.skill).toBe('liverpool');
        expect(used.has(`tahto@${c.cycle + 1}`)).toBe(false);
        expect(drafts.has(`tahto@${c.cycle + 1}`)).toBe(false); // no draw while locked
        if (aliveAtDay('tahto', c.cycle + 1)) expect(rests.has(`tahto@${c.cycle + 1}`)).toBe(true);
      }
    }
    expect(tahtoCramps).toBeGreaterThan(0);
  });

  it('records the cramp roll in the math log', () => {
    for (const g of games.slice(0, 100))
      for (const p of g.phases)
        for (const s of p.scenarios) {
          const cramp = s.beats.find((b) => b.t === 'cramp');
          if (!cramp) continue;
          const roll = s.rolls.find((r) => r.key === 'cramp' && r.ok);
          expect(roll?.p).toBe(BALANCE.skills.liverpool.crampChance);
          return;
        }
  });
});

describe("Tahto's scenario-based pick", () => {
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
  const drawn = ['toxic', 'liverpool', 'protein'];

  it('is deterministic: same drawn skills + same scenario = same pick and scores', () => {
    const a = nerdOptions(drawn, { ...base, enemiesInZone: 4 });
    const b = nerdOptions(drawn, { ...base, enemiesInZone: 4 });
    expect(b).toEqual(a);
    expect(nerdPick(drawn, { ...base, enemiesInZone: 4 })).toEqual(nerdPick(drawn, { ...base, enemiesInZone: 4 }));
  });

  it('depends on the scenario: same three skills, different picks', () => {
    expect(nerdPick(drawn, base)?.skill).toBe('protein'); // calm 1v1, healthy
    expect(nerdPick(drawn, { ...base, enemiesInZone: 6 })).toMatchObject({ skill: 'toxic', reason: 'area' }); // crowded zone
    expect(nerdPick(drawn, { ...base, weakestTargetHp: 10 })).toMatchObject({ skill: 'liverpool', reason: 'finisher' }); // finish the weakest
  });

  it('escapes when hurt and losing, goes invisible when ambushed, crafts when solo', () => {
    expect(nerdPick(['car', 'liverpool', 'protein'], { ...base, hpRatio: 0.3, losing: true, forced: true })).toMatchObject({ skill: 'car', reason: 'escape' });
    expect(nerdPick(['invisibility', 'king', 'guitar'], { ...base, ambushed: true })).toMatchObject({ skill: 'invisibility', reason: 'ambushed' });
    expect(nerdPick(['roblox', 'king', 'guitar'], { ...base, mode: 'solo', missingGear: true })).toMatchObject({ skill: 'roblox', reason: 'craft' });
    expect(nerdPick(['valorant', 'king', 'guitar'], { ...base, mode: 'solo' })).toBeNull();
  });

  it('never picks a skill the normal use rules would refuse (e.g. stealth in a calm Day fight)', () => {
    const pick = nerdPick(['invisibility', 'king', 'guitar'], base);
    expect(pick?.skill).toBe('king');
    expect(nerdOptions(['invisibility'], base)[0].usable).toBe(false);
  });

  it('avoids area skills that would mostly hit allies', () => {
    expect(nerdPick(drawn, { ...base, enemiesInZone: 3, alliesInZone: 2 })?.skill).not.toBe('toxic');
  });

  it('logs drawn skills, pick, reason and every score in "Show the math"', () => {
    let seen = 0;
    for (const g of games)
      for (const p of g.phases)
        for (const s of p.scenarios)
          for (const r of s.rolls) {
            if (r.key !== 'nerdPick') continue;
            seen++;
            const options = String(r.args?.options).split(',');
            expect(options).toContain(r.args?.skill);
            expect(r.why?.[0]?.k).toBe('nerdReason');
            expect(r.why?.filter((w) => w.k === 'nerdScore').map((w) => w.s)).toEqual(options);
          }
    expect(seen).toBeGreaterThan(50);
  });
});
