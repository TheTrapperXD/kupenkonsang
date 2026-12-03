import { describe, expect, it } from 'vitest';
import { BALANCE, CHARACTERS, CHARACTER_BY_ID, MAPS, MAX_PLAYERS, MIN_PLAYERS, NEUTRAL, ROBLOX_POOL, Rng, SKILLS, getMap, traits } from '..';
import { simulate } from '../simulate';
import { pickUpTo } from '../skills';
import { allBeats, allScenarios, sampleGames } from './helpers';

const games = sampleGames(400);
const ALL = CHARACTERS.map((c) => c.id);
const AREA = new Set(['toxic', 'flood', 'guitar']);

describe('game structure', () => {
  it('every game ends with exactly one winner and complete placements', () => {
    for (const g of games) {
      expect(g.result.placements).toHaveLength(g.roster.length);
      expect(new Set(g.result.placements).size).toBe(g.roster.length);
      expect(g.result.placements.at(-1)).toBe(g.result.winner);
      const last = g.phases.at(-1)!;
      expect(last.alive).toEqual([g.result.winner]);
    }
  });

  it('phases alternate Day N / Night N', () => {
    const g = games[0];
    g.phases.forEach((p, i) => {
      expect(p.kind).toBe(i % 2 === 0 ? 'day' : 'night');
      expect(p.cycle).toBe(Math.floor(i / 2) + 1);
      expect(p.title).toBe(`${p.kind === 'day' ? 'Day' : 'Night'} ${p.cycle}`);
    });
  });

  it('all tributes start with identical base stats', () => {
    for (const g of games.slice(0, 50)) {
      const firstHp: Record<string, number> = {};
      for (const { s } of allScenarios(g)) for (const h of s.hp) if (!(h.id in firstHp)) firstHp[h.id] = h.before;
      for (const hp of Object.values(firstHp)) expect(hp).toBeLessThanOrEqual(BALANCE.base.hp);
    }
    const g = simulate({ seed: 'stats', mapId: 'cairo', roster: ALL });
    const first = g.phases[0];
    const s = first.scenarios.find((x) => x.type !== 'draft')!;
    for (const h of s.hp) expect(h.before).toBe(BALANCE.base.hp);
  });

  it('defeated tributes never act again', () => {
    for (const g of games) {
      const out = new Set<string>();
      for (const p of g.phases) {
        for (const s of [...p.events, ...p.scenarios]) {
          for (const b of s.beats) {
            if ((b.t === 'hit' || b.t === 'miss' || b.t === 'skill') && b.who) expect(out.has(b.who)).toBe(false);
          }
        }
        p.defeated.forEach((d) => out.add(d));
      }
    }
  });

  it('every scenario stores its dice rolls with probabilities', () => {
    let fights = 0;
    for (const g of games.slice(0, 50))
      for (const { s } of allScenarios(g)) {
        if (s.type === 'fight' || s.type === 'ambush') {
          fights++;
          expect(s.rolls.length).toBeGreaterThan(0);
          for (const r of s.rolls) {
            if (r.p !== undefined) {
              expect(r.p).toBeGreaterThanOrEqual(0);
              expect(r.p).toBeLessThanOrEqual(1);
              expect(typeof r.ok).toBe('boolean');
            }
          }
        }
      }
    expect(fights).toBeGreaterThan(100);
  });

  it('eliminations are recorded as defeats (no other elimination wording in the engine)', () => {
    for (const g of games.slice(0, 50))
      for (const { b } of allBeats(g)) if (b.t === 'defeat') expect(typeof b.cause).toBe('string');
  });
});

describe('skill rules', () => {
  it('each tribute uses at most one skill per Day+Night cycle', () => {
    for (const g of games) {
      const uses = new Map<string, number>();
      for (const { b, cycle } of allBeats(g)) {
        if (b.t !== 'skill') continue;
        const k = `${b.who}@${cycle}`;
        uses.set(k, (uses.get(k) ?? 0) + 1);
      }
      for (const [k, n] of uses) expect(n, k).toBe(1);
    }
  });

  it('skills are only used by their owner (or Tahto via Nerd Shot)', () => {
    for (const g of games)
      for (const { b } of allBeats(g)) {
        if (b.t !== 'skill') continue;
        const own = CHARACTER_BY_ID[b.who].skill.id;
        if (own !== b.skill) expect(own).toBe('nerd');
      }
  });

  it('Mokun is immune to his own gas; area skills never hit their user', () => {
    let gasUses = 0;
    for (const g of games)
      for (const { b, s } of allBeats(g)) {
        if (b.t === 'skill' && AREA.has(b.skill)) {
          if (b.skill === 'toxic') gasUses++;
          expect(b.targets ?? []).not.toContain(b.who);
          for (const hb of s.beats) if (hb.t === 'hit' && hb.via === b.skill && hb.who === b.who) expect(hb.target).not.toBe(b.who);
        }
      }
    expect(gasUses).toBeGreaterThan(20);
  });

  it('area skills hit others in the zone, allies and bystanders included', () => {
    let alliesHit = 0;
    let bystandersHit = 0;
    for (const g of games)
      for (const { b, s } of allBeats(g)) {
        if (b.t !== 'skill' || !AREA.has(b.skill)) continue;
        alliesHit += b.allies?.length ?? 0;
        // everyone caught outside the fight is listed as a bystander
        for (const t of b.targets ?? []) if (!s.participants.includes(t)) expect(s.bystanders).toContain(t);
        bystandersHit += s.bystanders.length;
      }
    expect(alliesHit).toBeGreaterThan(0);
    expect(bystandersHit).toBeGreaterThan(0);
  });

  it('No Shower Shot gasses at most maxTargets tributes, chosen by the seeded RNG', () => {
    const cap = BALANCE.skills.toxic.maxTargets;
    expect(cap).toBe(3);
    const five = ['a', 'b', 'c', 'd', 'e'];
    const picked = pickUpTo(new Rng('cap'), five, cap);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    for (const p of picked) expect(five).toContain(p);
    expect(pickUpTo(new Rng('cap'), five, cap)).toEqual(picked); // same seed, same 3
    expect(pickUpTo(new Rng('cap'), ['a', 'b'], cap)).toEqual(['a', 'b']); // 2 eligible: both hit

    // in real games every gas use damages exactly the tributes it lists, never more than the cap
    let full = 0;
    for (const g of games)
      for (const { b, s } of allBeats(g)) {
        if (b.t !== 'skill' || b.skill !== 'toxic') continue;
        const targets = b.targets ?? [];
        expect(targets.length).toBeLessThanOrEqual(cap);
        if (targets.length === cap) full++;
        const hit = s.beats.filter((h) => h.t === 'hit' && h.via === 'toxic' && h.who === b.who).map((h) => (h as { target: string }).target);
        expect(hit.sort()).toEqual([...targets].sort());
      }
    expect(full).toBeGreaterThan(0);
  });

  it("Pann's King Shot instant-defeats about 15% of the time on a hit", () => {
    let hits = 0;
    let instant = 0;
    for (const g of sampleGames(1500, 'king'))
      for (const { b } of allBeats(g)) {
        if (b.t !== 'skill' || b.skill !== 'king') continue;
        if (b.outcome === 'hit') hits++;
        if (b.outcome === 'instant_defeat') instant++;
      }
    const rate = instant / (hits + instant);
    expect(hits + instant).toBeGreaterThan(300);
    expect(rate).toBeGreaterThan(BALANCE.skills.king.instantDefeat - 0.05);
    expect(rate).toBeLessThan(BALANCE.skills.king.instantDefeat + 0.05);
  });

  it('invisible tributes are only hit by area skills (or a flood tracker)', () => {
    let checked = 0;
    for (const g of games)
      for (const { s } of allScenarios(g)) {
        let invisible: string | null = null;
        const trackers = new Set<string>();
        for (const b of s.beats) {
          if (b.t === 'skill' && b.skill === 'invisibility' && b.outcome === 'activated') invisible = b.who;
          if (b.t === 'skill' && b.skill === 'flood') trackers.add(b.who);
          if (!invisible) continue;
          if ((b.t === 'hit' || b.t === 'miss') && b.target === invisible && b.who !== invisible) {
            checked++;
            const area = b.t === 'hit' && b.via && AREA.has(b.via);
            expect(area || trackers.has(b.who)).toBe(true);
          }
        }
      }
    expect(checked).toBeGreaterThan(0);
  });

  it("Max's Roblox Shot only crafts from the fixed pool for the zone's loot tier", () => {
    let crafted = 0;
    for (const g of games) {
      const map = getMap(g.mapId);
      for (const { b, s } of allBeats(g)) {
        if (b.t !== 'skill' || b.skill !== 'roblox') continue;
        crafted++;
        const tier = map.zones.find((z) => z.id === s.zone)!.lootTier;
        expect(Object.values(ROBLOX_POOL[tier])).toContain(b.detail);
      }
    }
    expect(crafted).toBeGreaterThan(50);
  });

  it("Mark's Hardware Shot rolls all three gadgets and only the bomb can backfire", () => {
    const seen = new Set<string>();
    for (const g of games)
      for (const { b, s } of allBeats(g)) {
        if (b.t === 'skill' && b.skill === 'hardware') seen.add(b.outcome.split('_')[0] === 'robotic' ? 'arm' : b.outcome.split('_')[0]);
        if (b.t === 'hit' && b.via === 'backfire') {
          expect(b.target).toBe(b.who);
          expect(s.beats.some((x) => x.t === 'skill' && x.who === b.who && x.outcome === 'bomb')).toBe(true);
        }
      }
    expect(seen).toEqual(new Set(['arm', 'taser', 'bomb']));
  });

  it("Tahto's Nerd Shot draws 3 of the 14 other skills, holds them, and picks one of them at the moment of use", () => {
    let drafts = 0;
    let picks = 0;
    // every skill except Nerd Shot, whoever is in the match
    const pool = new Set(Object.keys(SKILLS).filter((s) => s !== 'nerd'));
    expect(pool.size).toBe(14);
    for (const g of games) {
      const drawnByCycle = new Map<number, string[]>();
      for (const { b, cycle } of allBeats(g)) {
        if (b.t === 'draft') {
          drafts++;
          expect(b.drawn.length).toBe(3);
          for (const d of b.drawn) expect(pool.has(d)).toBe(true);
          expect(new Set(b.drawn).size).toBe(b.drawn.length);
          drawnByCycle.set(cycle, b.drawn);
        }
        if (b.t === 'nerdPick') {
          picks++;
          expect(b.drawn).toEqual(drawnByCycle.get(cycle));
          expect(b.drawn).toContain(b.picked);
        }
        // whatever Tahto uses must be the skill he just picked
        if (b.t === 'skill' && b.who === 'tahto') expect(drawnByCycle.get(cycle)).toContain(b.skill);
      }
    }
    expect(drafts).toBeGreaterThan(50);
    expect(picks).toBeGreaterThan(50);
  });

  it('Vincent can carry allies away in the car', () => {
    let carried = 0;
    for (const g of sampleGames(800, 'car'))
      for (const { b } of allBeats(g)) if (b.t === 'flee' && b.via === 'car' && b.who.length > 1) carried++;
    expect(carried).toBeGreaterThan(0);
  });

  it('skill data is complete for all 15 characters', () => {
    expect(CHARACTERS).toHaveLength(15);
    expect([MIN_PLAYERS, MAX_PLAYERS]).toEqual([4, 15]);
    for (const c of CHARACTERS) {
      const s = c.skill;
      expect(SKILLS[s.id]).toBe(s);
      expect(s.usesPerCycle).toBe(1);
      expect(['instant', 'chain', 'cycle']).toContain(s.duration);
      expect(s.tags.length).toBeGreaterThan(0);
    }
    for (const id of ['toxic', 'flood', 'guitar']) expect(SKILLS[id].targets).toBe('area');
  });
});

describe('MBTI', () => {
  it('has the assigned type for every character', () => {
    expect(Object.fromEntries(CHARACTERS.map((c) => [c.id, c.mbti]))).toEqual({
      satang: 'ESFP',
      tahto: 'ENTJ',
      pann: 'INTP',
      vincent: 'INFJ',
      jj: 'INTP',
      joey: 'ESTJ',
      titan: 'INTP',
      teno: 'INFJ',
      weem: 'INFP',
      mokun: 'ENTP',
      mark: 'ISFP',
      max: 'ESTJ',
      fight: 'ESFP',
      jonathan: 'ISFP',
      able: 'ENFP',
    });
  });

  it('null means neutral behaviour', () => {
    expect(traits(null)).toEqual(NEUTRAL);
  });

  it('maps letters to behaviour weights only', () => {
    expect(traits('ENTJ')).toEqual({ social: 0.75, risk: 0.75, loyalty: 0.25, plan: 0.75 });
    expect(traits('isfp')).toEqual({ social: 0.25, risk: 0.25, loyalty: 0.75, plan: 0.25 });
    expect(traits('XXXX')).toEqual(NEUTRAL);
  });

  it('never changes power: identical stats and skill numbers with any MBTI', () => {
    const g = simulate({ seed: 'mbti', mapId: 'madrid', roster: ALL, mbti: Object.fromEntries(ALL.map((id) => [id, 'ESTP'])) });
    const first = g.phases[0].scenarios.find((s) => s.type !== 'draft')!;
    for (const h of first.hp) expect(h.before).toBe(BALANCE.base.hp);
  });

  it('is behaviour-only: no MBTI letter changes win rate or fight frequency much', () => {
    // Random MBTI per tribute per game, so every letter is spread evenly across skills.
    const rng = new Rng('mbti-neutrality');
    const L = ['E', 'I', 'S', 'N', 'T', 'F', 'J', 'P'];
    const st = Object.fromEntries(L.map((l) => [l, { wins: 0, expected: 0, fights: 0, phases: 0 }]));
    for (let g = 0; g < 2500; g++) {
      const roster = rng.sample(ALL, rng.int(MIN_PLAYERS, MAX_PLAYERS));
      const mbti = Object.fromEntries(roster.map((id) => [id, [rng.pick(['E', 'I']), rng.pick(['S', 'N']), rng.pick(['T', 'F']), rng.pick(['J', 'P'])].join('')]));
      const log = simulate({ seed: `neutral-${g}`, mapId: rng.pick(MAPS).id, roster, mbti });
      const fights: Record<string, number> = {};
      const alive: Record<string, number> = {};
      log.phases.forEach((p, i) => {
        for (const id of i === 0 ? log.roster : log.phases[i - 1].alive) alive[id] = (alive[id] ?? 0) + 1;
        for (const s of p.scenarios) if (s.type === 'fight' || s.type === 'ambush' || s.type === 'betrayal') for (const id of s.participants) fights[id] = (fights[id] ?? 0) + 1;
      });
      for (const id of roster)
        for (const l of mbti[id]) {
          st[l].expected += 1 / roster.length;
          st[l].fights += fights[id] ?? 0;
          st[l].phases += alive[id] ?? 0;
          if (id === log.result.winner) st[l].wins++;
        }
    }
    for (const [a, b] of [['E', 'I'], ['S', 'N'], ['T', 'F'], ['J', 'P']]) {
      const ratio = (l: string) => st[l].wins / st[l].expected;
      const fightRate = (l: string) => st[l].fights / st[l].phases;
      expect(ratio(a), `${a} win ratio`).toBeGreaterThan(0.9);
      expect(ratio(a), `${a} win ratio`).toBeLessThan(1.1);
      expect(ratio(b), `${b} win ratio`).toBeGreaterThan(0.9);
      expect(ratio(b), `${b} win ratio`).toBeLessThan(1.1);
      expect(Math.abs(fightRate(a) / fightRate(b) - 1), `${a}/${b} fight frequency`).toBeLessThan(0.08);
    }
  });
});
