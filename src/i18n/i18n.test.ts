import { describe, expect, it } from 'vitest';
import { CHARACTERS, SKILLS } from '../engine/data/characters';
import { ITEMS } from '../engine/data/items';
import { MAPS } from '../engine/data/maps';
import { simulate } from '../engine/simulate';
import { TH_CONTENT } from './content-th';
import { DICTS, LANGS, charQuote, formatWhy, rollLabel } from './core';
import { en } from './en';
import { buildFacts } from '../narration/facts';
import { templateNarration } from '../narration/templates';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('UI dictionaries', () => {
  it('every language has exactly the same keys as English', () => {
    const keys = Object.keys(en).sort();
    for (const lang of LANGS) expect(Object.keys(DICTS[lang]).sort(), lang).toEqual(keys);
  });

  it("includes Able's Vecna Shot keys (roll labels, outcomes, math rules, drawer odds) in every language", () => {
    const vecnaKeys = Object.keys(en).filter((k) => /vecna|d20|nat1|nat20/i.test(k));
    expect(vecnaKeys).toEqual(
      expect.arrayContaining([
        'roll.d20',
        'roll.vecnaResult',
        'drawer.vecnaOdds',
        'why.nat20',
        'why.nat1',
        'why.vecnaRolls',
        'why.vecnaMargin',
        'why.vecnaDamage',
        'why.vecnaNat20',
        'why.vecnaSelfNat1',
        'why.vecnaOppNat1',
        ...['nothing', 'damage', 'nat20', 'target_nat1', 'self_nat1', 'both_nat1'].map((o) => `vecna.outcome.${o}`),
      ]),
    );
    for (const lang of LANGS) for (const k of vecnaKeys) expect(DICTS[lang], `${lang}.${k}`).toHaveProperty([k]);
    expect(TH_CONTENT.skills.vecna.description).toContain('d20');
    expect(TH_CONTENT.effects.d20_duel.length).toBeGreaterThan(0);
  });

  it('no empty strings, and placeholders match English', () => {
    for (const lang of LANGS)
      for (const [k, v] of Object.entries(DICTS[lang])) {
        expect(v.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
        expect(placeholders(v), `${lang}.${k}`).toEqual(placeholders(en[k as keyof typeof en]));
      }
  });
});

describe('character profile quotes', () => {
  const THAI = /[฀-๿]/;

  it('every character has a Thai and an English quote, and there are no quotes for unknown characters', () => {
    const quoteIds = Object.keys(en)
      .filter((k) => k.startsWith('quote.'))
      .map((k) => k.slice('quote.'.length))
      .sort();
    expect(quoteIds).toEqual(CHARACTERS.map((c) => c.id).sort());
    for (const c of CHARACTERS) {
      const enQ = charQuote(c.id, 'en');
      const thQ = charQuote(c.id, 'th');
      expect(enQ.trim().length, `${c.id} en`).toBeGreaterThan(0);
      expect(thQ.trim().length, `${c.id} th`).toBeGreaterThan(0);
      expect(THAI.test(thQ), `${c.id} th is Thai`).toBe(true);
      expect(THAI.test(enQ), `${c.id} en has no Thai`).toBe(false);
      expect(thQ).not.toBe(enQ);
    }
  });

  it('keeps the exact wording, including the emoji and the informal Thai', () => {
    expect(charQuote('tahto', 'en')).toBe('A nerd like me knows everything. 🤓');
    expect(charQuote('tahto', 'th')).toBe('เนิร์ดอย่างผมรู้หมดทุกอย่าง 🤓');
    expect(charQuote('vincent', 'th')).toBe('เฮ้ย มึงอย่าลืมคาดเข็มขัด');
    expect(charQuote('weem', 'th')).toBe('1 เหล้า 2 หวาน 1 เปรี้ยว แดกเว้ยยยยยย');
    expect(charQuote('max', 'en')).toBe('yabba dabba doo yes yes yes');
    expect(charQuote('able', 'th')).toBe('เจ้ามีโอกาสอะไรต่อกรกับการเตรียมการนับร้อยปีของข้า?');
  });
});

describe('Thai content', () => {
  it('covers every skill, map, zone, hazard and item, with no extras', () => {
    expect(Object.keys(TH_CONTENT.skills).sort()).toEqual(Object.keys(SKILLS).sort());
    expect(Object.keys(TH_CONTENT.maps).sort()).toEqual(MAPS.map((m) => m.id).sort());
    const zoneKeys = MAPS.flatMap((m) => m.zones.map((z) => `${m.id}.${z.id}`)).sort();
    expect(Object.keys(TH_CONTENT.zones).sort()).toEqual(zoneKeys);
    const hazards = [...new Set(MAPS.flatMap((m) => m.zones.flatMap((z) => z.hazards.map((h) => h.name))))].sort();
    expect(Object.keys(TH_CONTENT.hazards).sort()).toEqual(hazards);
    expect(Object.keys(TH_CONTENT.items).sort()).toEqual(Object.keys(ITEMS).sort());
    const effects = [...new Set(Object.values(SKILLS).map((s) => s.effect))].sort();
    expect(Object.keys(TH_CONTENT.effects).sort()).toEqual(effects);
  });
});

describe('language independence', () => {
  it('the engine produces the same game whatever language is being rendered', () => {
    const input = { seed: 'lang-det', mapId: 'bangkok', roster: CHARACTERS.map((c) => c.id) };
    const first = JSON.stringify(simulate(input));
    // Render the whole game in every language (facts, templates, math panel)…
    const log = simulate(input);
    for (const lang of LANGS)
      for (const p of log.phases)
        for (const s of [...p.events, ...p.scenarios]) {
          templateNarration(buildFacts(s, p, log, lang), s, log.mapId, lang);
          s.rolls.forEach((r) => (rollLabel(r, lang), formatWhy(r.why, lang)));
        }
    // …and the log (and a fresh simulation) are unchanged.
    expect(JSON.stringify(log)).toBe(first);
    expect(JSON.stringify(simulate(input))).toBe(first);
  });

  it('every roll the engine records renders fully in every language', () => {
    for (const mapId of ['paris', 'cairo', 'sydney']) {
      const log = simulate({ seed: `math-${mapId}`, mapId, roster: CHARACTERS.map((c) => c.id) });
      for (const p of log.phases)
        for (const s of [...p.events, ...p.scenarios])
          for (const r of s.rolls)
            for (const lang of LANGS) {
              const label = rollLabel(r, lang);
              const why = formatWhy(r.why, lang);
              expect(label, `${lang} ${r.key}`).not.toMatch(/[{}]/);
              expect(label, `${lang} ${r.key}`).not.toBe(r.key);
              expect(why, `${lang} ${r.key}`).not.toMatch(/[{}]|undefined|NaN/);
            }
    }
  });
});
