import { describe, expect, it } from 'vitest';
import { sampleGames } from '../engine/__tests__/helpers';
import { CHARACTERS } from '../engine/data/characters';
import { simulate } from '../engine/simulate';
import { en } from '../i18n/en';
import { th } from '../i18n/th';
import { chipCauses, hpChanges } from './damage';
import { buildFacts, scenarioNames } from './facts';
import { templateNarration } from './templates';
import { validateNarration } from './validate';

const LANGS = ['en', 'th'] as const;
const NAMES = CHARACTERS.map((c) => c.name);
const namesIn = (text: string) => NAMES.filter((n) => new RegExp(`\\b${n}\\b`).test(text));

describe('every HP change is explained', () => {
  const games = sampleGames(120, 'hp-causes');

  it('every tribute who lost HP has a cause in the chips and in the narration facts, and the causes add up', () => {
    let damaged = 0;
    for (const g of games)
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios]) {
          const changes = hpChanges(s);
          for (const lang of LANGS) {
            const f = buildFacts(s, p, g, lang);
            const people = [...f.participants, ...f.bystanders];
            for (const c of changes) {
              const delta = c.after - c.before;
              if (delta === 0) continue;
              const at = `${g.seed} ${s.id} ${c.id} (${lang})`;
              expect(chipCauses(c, lang), `chip cause for ${at}`).not.toBe('');
              const person = people.find((x) => x.name === CHARACTERS.find((ch) => ch.id === c.id)!.name)!;
              expect(person.hpCauses.length, `hpCauses for ${at}`).toBeGreaterThan(0);
              if (delta < 0) {
                damaged++;
                expect(f.events.some((e) => e.includes(person.name)), `events name ${at}`).toBe(true);
              }
              // the causes account for the whole change (beyond it only when HP was floored at 0 / kept at 1)
              const net = c.heals.reduce((a, h) => a + h.amount, 0) - c.causes.reduce((a, x) => a + x.dmg, 0);
              const floored = s.defeated.includes(c.id) || s.beats.some((b) => b.t === 'survive' && b.who === c.id);
              if (floored) expect(net, at).toBeLessThanOrEqual(delta);
              else expect(net, at).toBe(delta);
            }
          }
        }
    expect(damaged).toBeGreaterThan(500);
  });

  it('chip and fact causes only ever name tributes in the scenario', () => {
    for (const g of games.slice(0, 60))
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios]) {
          const allowed = new Set(scenarioNames(s));
          for (const lang of LANGS) {
            const f = buildFacts(s, p, g, lang);
            const text = [...hpChanges(s).map((c) => chipCauses(c, lang)), ...[...f.participants, ...f.bystanders].flatMap((x) => x.hpCauses)].join(' | ');
            for (const n of namesIn(text)) expect(allowed.has(n), `${g.seed} ${s.id}: names ${n}`).toBe(true);
          }
        }
  });

  it('template narration passes the validator in both languages, including crowded scenarios', () => {
    for (const g of games)
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios])
          for (const lang of LANGS) {
            const f = buildFacts(s, p, g, lang);
            const text = templateNarration(f, s, g.mapId, lang);
            const v = validateNarration(text, { allowedNames: scenarioNames(s), defeated: f.defeated, lang });
            expect(v.reasons, `${g.seed} ${s.id} (${lang}): ${text}`).toEqual([]);
          }
  });

  it('a fight where both sides land hits names both directions in the story', () => {
    let checked = 0;
    for (const g of games.slice(0, 60))
      for (const p of g.phases)
        for (const s of [...p.events, ...p.scenarios]) {
          const plain = s.beats.filter((b): b is Extract<typeof b, { t: 'hit' }> => b.t === 'hit' && !b.via);
          const pairs = new Set(plain.map((b) => `${b.who}>${b.target}`));
          const both = [...pairs].filter((k) => pairs.has(k.split('>').reverse().join('>')));
          if (!both.length) continue;
          const text = templateNarration(buildFacts(s, p, g, 'en'), s, g.mapId, 'en');
          for (const k of both) for (const id of k.split('>')) expect(text, `${g.seed} ${s.id}`).toContain(CHARACTERS.find((c) => c.id === id)!.name);
          if (!/hit back|traded blows/.test(text)) throw new Error(`${g.seed} ${s.id}: exchange not described as one: ${text}`);
          checked++;
        }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('the Mokun / Able case (tribute-60756, Las Vegas, all 15, The Strip on Day 1)', () => {
  const log = simulate({ seed: 'tribute-60756', mapId: 'lasvegas', roster: CHARACTERS.map((c) => c.id) });
  const phase = log.phases[0];
  const s = phase.scenarios.find((x) => x.zone === 'strip' && x.participants.includes('mokun') && x.participants.includes('able'))!;
  const change = (id: string) => hpChanges(s).find((c) => c.id === id)!;

  it('is the scenario from the report', () => {
    expect(s).toBeDefined();
    expect(s.participants).toEqual(['mokun', 'able']);
    expect(s.bystanders).toEqual(['joey', 'vincent', 'pann']);
  });

  it("Mokun's −20 is Able hitting back: 2 hits, 1 miss", () => {
    const m = change('mokun');
    expect(m.after - m.before).toBe(-20);
    expect(m.causes).toEqual([{ source: { kind: 'attack', by: 'able', back: true }, dmg: 20, hits: 2, miss: 1, crit: false }]);
    expect(chipCauses(m, 'en')).toBe('Able hit back');
    expect(chipCauses(m, 'th')).toBe('Able สวนกลับ');
    const a = change('able');
    expect(a.after - a.before).toBe(-22);
    expect(chipCauses(a, 'en')).toBe('from Mokun');
    expect(chipCauses(a, 'th')).toBe('จาก Mokun');
    for (const id of ['joey', 'vincent', 'pann']) {
      expect(chipCauses(change(id), 'en')).toBe("Mokun's No Shower Shot");
      expect(chipCauses(change(id), 'th')).toBe('No Shower Shot ของ Mokun');
    }
  });

  it('the narration facts and the story say it, in English and Thai', () => {
    const fe = buildFacts(s, phase, log, 'en');
    expect(fe.events).toContain('Able hit back at Mokun 2 times for 20 total damage, missing 1.');
    expect(fe.participants.find((p) => p.name === 'Mokun')!.hpCauses).toEqual(['Able hit back: 20 damage (hits 2, misses 1)']);
    const en = templateNarration(fe, s, log.mapId, 'en');
    expect(en).toContain('Mokun and Able traded blows: Mokun hit Able 2 times for 22, missing 1, and Able hit back 2 times for 20, missing 1.');
    expect(en).toContain("Mokun's No Shower Shot hit Joey (9), Vincent (11) and Pann (9).");

    const ft = buildFacts(s, phase, log, 'th');
    expect(ft.events).toContain('Able สวนกลับ Mokun โดน 2 ครั้ง ความเสียหายรวม 20 พลาด 1 ครั้ง');
    const thText = templateNarration(ft, s, log.mapId, 'th');
    expect(thText).toContain('ส่วน Able สวนกลับ โดน 2 ครั้ง รวม 20 พลาด 1 ครั้ง');
  });

  it('the validator accepts the new wording and still rejects invented names and defeats', () => {
    for (const lang of LANGS) {
      const f = buildFacts(s, phase, log, lang);
      const text = templateNarration(f, s, log.mapId, lang);
      const opts = { allowedNames: scenarioNames(s), defeated: f.defeated, lang };
      expect(validateNarration(text, opts)).toEqual({ ok: true, reasons: [] });
      // a tribute who isn't here
      expect(validateNarration(text.replace(/Able/g, 'Titan'), opts).ok).toBe(false);
      // a defeat that didn't happen
      expect(validateNarration(`${text} ${lang === 'en' ? 'Mokun was defeated.' : 'Mokun ตกรอบ'}`, opts).ok).toBe(false);
    }
  });
});

describe('HP-cause strings', () => {
  it('exist in English and Thai with the same placeholders', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('dmg.') || k.startsWith('math.hp') || k === 'math.healed');
    expect(keys.length).toBeGreaterThanOrEqual(18);
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of keys) {
      const thText = (th as Record<string, string>)[k];
      expect(thText, k).toBeTruthy();
      expect(ph(thText), k).toEqual(ph((en as Record<string, string>)[k]));
    }
  });
});
