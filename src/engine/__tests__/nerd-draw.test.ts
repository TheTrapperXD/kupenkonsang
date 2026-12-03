import { describe, expect, it } from 'vitest';
import { CHARACTERS, MAPS, Rng, SKILLS } from '..';
import { LANGS, formatWhy, rollLabel, skillName } from '../../i18n/core';
import { buildFacts, copiedSkills, scenarioNames } from '../../narration/facts';
import { templateNarration } from '../../narration/templates';
import { validateNarration } from '../../narration/validate';
import { simulate } from '../simulate';
import { nerdOptions, skillEV, type NerdContext } from '../skills';
import type { GameLog } from '../types';
import { allBeats } from './helpers';

const OTHER_SKILLS = Object.keys(SKILLS).filter((s) => s !== 'nerd');
const ownerOf = (skill: string) => CHARACTERS.find((c) => c.skill.id === skill)!;
const others = CHARACTERS.map((c) => c.id).filter((id) => id !== 'tahto');

/** Small games with Tahto and a few others, so most skills' owners are absent. */
const games: GameLog[] = (() => {
  const rng = new Rng('nerd-draw');
  return Array.from({ length: 700 }, (_, i) =>
    simulate({ seed: `nd-${i}`, mapId: rng.pick(MAPS).id, roster: ['tahto', ...rng.sample(others, rng.int(3, 6))] }),
  );
})();

describe("Tahto's Nerd Shot draws from all skills", () => {
  it('draws 3 distinct skills from the 14 other skills, never Nerd Shot', () => {
    expect(OTHER_SKILLS).toHaveLength(14);
    let drafts = 0;
    for (const g of games)
      for (const { b } of allBeats(g)) {
        if (b.t !== 'draft') continue;
        drafts++;
        expect(b.drawn).toHaveLength(3);
        expect(new Set(b.drawn).size).toBe(3);
        expect(b.drawn).not.toContain('nerd');
        for (const s of b.drawn) expect(OTHER_SKILLS).toContain(s);
      }
    expect(drafts).toBeGreaterThan(500);
  });

  it('draws (and uses) skills whose owners are not in the match, covering all 14', () => {
    const drawnAbsent = new Set<string>();
    const usedAbsent = new Set<string>();
    for (const g of games)
      for (const { b } of allBeats(g)) {
        if (b.t === 'draft') for (const s of b.drawn) if (!g.roster.includes(ownerOf(s).id)) drawnAbsent.add(s);
        if (b.t === 'skill' && b.who === 'tahto' && !g.roster.includes(ownerOf(b.skill).id)) usedAbsent.add(b.skill);
      }
    expect([...drawnAbsent].sort()).toEqual([...OTHER_SKILLS].sort());
    expect([...usedAbsent].sort()).toEqual([...OTHER_SKILLS].sort()); // each of the 14 works with its owner absent
  });

  it('is deterministic: same seed + roster + map gives the same draws (and game)', () => {
    for (let i = 0; i < 20; i++) {
      const input = games[i].roster && { seed: `nd-${i}`, mapId: games[i].mapId, roster: games[i].roster };
      const again = simulate(input);
      expect(JSON.stringify(again)).toBe(JSON.stringify(games[i]));
    }
    const draws = (g: GameLog) => [...allBeats(g)].filter(({ b }) => b.t === 'draft').map(({ b }) => (b.t === 'draft' ? b.drawn.join(',') : ''));
    const roster = ['tahto', 'satang', 'pann', 'joey'];
    expect(draws(simulate({ seed: 'same', mapId: 'paris', roster }))).toEqual(draws(simulate({ seed: 'same', mapId: 'paris', roster })));
    expect(draws(simulate({ seed: 'same', mapId: 'paris', roster }))).not.toEqual(draws(simulate({ seed: 'other', mapId: 'paris', roster })));
  });
});

describe('every skill Tahto can draw is scored', () => {
  const fight: NerdContext = {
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
  // the situations in which each kind of skill is allowed (same use rules as everyone)
  const usableIn = (skill: string): NerdContext =>
    SKILLS[skill].effect === 'craft_item' ? { ...fight, mode: 'solo', missingGear: true } : SKILLS[skill].effect === 'invisibility' ? { ...fight, ambushed: true } : fight;

  it.each(OTHER_SKILLS)('%s has an expected value and a usable, finite score', (skill) => {
    expect(skillEV(skill)).toBeGreaterThan(0);
    const [opt] = nerdOptions([skill], usableIn(skill));
    expect(opt.usable).toBe(true);
    expect(Number.isFinite(opt.score)).toBe(true);
    expect(opt.score).toBeGreaterThan(0);
  });
});

describe('narration never names the owner of a copied skill who is not playing', () => {
  const NAMES = CHARACTERS.map((c) => c.name);
  /** Character names in the text. A name that is also a common word ("Fight", "Max"…) at the start of a sentence isn't counted, unless possessive. */
  const namesIn = (text: string) => {
    const stripped = text.replace(/(^|[.!?]\s+)(Fight|Max|Mark|Titan|Able)\b(?!['’]s)/g, '$1');
    return NAMES.filter((n) => new RegExp(`\\b${n}\\b`).test(stripped));
  };

  it.each(LANGS)('facts, skill descriptions, templates and "Show the math" (%s)', (lang) => {
    let copied = 0;
    for (const g of games.slice(0, 350)) {
      const inMatch = new Set(g.roster.map((id) => CHARACTERS.find((c) => c.id === id)!.name));
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios]) {
          if (!s.beats.some((b) => (b.t === 'skill' && b.who === 'tahto') || b.t === 'draft' || b.t === 'nerdPick')) continue;
          copied += copiedSkills(s).length;
          const facts = buildFacts(s, p, g, lang);
          const text = [
            templateNarration(facts, s, g.mapId, lang),
            ...facts.events,
            ...facts.skillsUsed.map((x) => x.description),
            ...s.rolls.map((r) => `${rollLabel(r, lang)} ${formatWhy(r.why, lang)}`),
          ].join(' \n ');
          for (const n of namesIn(text)) expect(inMatch.has(n), `${lang} ${g.seed} ${s.id}: names ${n}, who is not playing:\n${text}`).toBe(true);
          // and the AI only ever gets names from this scenario
          for (const n of scenarioNames(s)) expect(inMatch.has(n)).toBe(true);
        }
    }
    expect(copied).toBeGreaterThan(100);
  });

  it('a copied skill is described as the user\'s ("Tahto is immune"), not the owner\'s', () => {
    const g = games.find((x) => [...allBeats(x)].some(({ b }) => b.t === 'skill' && b.who === 'tahto' && b.skill === 'toxic' && !x.roster.includes('mokun')))!;
    const p = g.phases.find((ph) => ph.scenarios.some((s) => s.beats.some((b) => b.t === 'skill' && b.who === 'tahto' && b.skill === 'toxic')))!;
    const s = p.scenarios.find((sc) => sc.beats.some((b) => b.t === 'skill' && b.who === 'tahto' && b.skill === 'toxic'))!;
    for (const lang of LANGS) {
      const d = buildFacts(s, p, g, lang).skillsUsed.find((x) => x.skill === skillName('toxic'))!.description;
      expect(d).toContain('Tahto');
      expect(d).not.toContain('Mokun');
    }
  });

  it('the validator rejects naming an absent owner ("Mokun\'s No Shower Shot"), in English and Thai', () => {
    const base = { allowedNames: ['Tahto', 'Pann'], defeated: [] as string[], copiedSkills: [{ skill: 'No Shower Shot', owner: 'Mokun' }] };
    const en = validateNarration("Tahto unleashes Mokun's No Shower Shot and Pann gags.", base);
    expect(en.ok).toBe(false);
    expect(en.reasons.join()).toMatch(/copied via Nerd Shot.*call it "No Shower Shot" only/);
    expect(en.reasons.join()).not.toMatch(/mentions tributes not in this scenario/); // reported once, with the better reason
    const th = validateNarration('Tahto ปล่อย No Shower Shot ของ Mokun ใส่ Pann จนต้องกลั้นหายใจ', { ...base, lang: 'th' });
    expect(th.ok).toBe(false);
    expect(th.reasons.join()).toMatch(/copied via Nerd Shot/);
    // skill name only is fine, in both languages
    expect(validateNarration('Tahto unleashes No Shower Shot and Pann gags.', base).ok).toBe(true);
    expect(validateNarration('Tahto ปล่อย No Shower Shot ใส่ Pann จนต้องกลั้นหายใจ', { ...base, lang: 'th' }).ok).toBe(true);
    // if the owner is actually in this scenario, naming them isn't a problem
    expect(validateNarration("Tahto copies Mokun's No Shower Shot right in front of Mokun.", { ...base, allowedNames: ['Tahto', 'Mokun'] }).ok).toBe(true);
  });
});
