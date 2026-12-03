import { describe, expect, it } from 'vitest';
import { findInDuels, sampleGames, vecnaUses } from '../engine/__tests__/helpers';
import { CHARACTERS } from '../engine/data/characters';
import { simulate } from '../engine/simulate';
import { LANGS, formatWhy, rollLabel } from '../i18n/core';
import { narrationCacheKey } from '../storage';
import { narrateScenario } from './client';
import { buildFacts, scenarioFacts, scenarioNames } from './facts';
import { templateNarration } from './templates';
import { validateNarration } from './validate';

const ALL = CHARACTERS.map((c) => c.id);

describe('narration validator (English)', () => {
  const base = { allowedNames: ['Satang', 'Pann'], defeated: [] as string[] };

  it('accepts a faithful narration', () => {
    const r = validateNarration('Satang lines up a flaming football and sends it screaming at Pann. The crown absorbs some of it, but Pann staggers back.', base);
    expect(r).toEqual({ ok: true, reasons: [] });
  });

  it('rejects unknown tributes', () => {
    const r = validateNarration('Satang and Joey corner Pann by the fountain.', base);
    expect(r.ok).toBe(false);
    expect(r.reasons.join()).toMatch(/Joey/);
  });

  it('rejects invented defeats', () => {
    expect(validateNarration('Satang strikes and Pann is defeated on the spot.', base).ok).toBe(false);
  });

  it('requires real defeats to be mentioned and attributed correctly', () => {
    const opts = { allowedNames: ['Satang', 'Pann'], defeated: ['Pann'], killers: ['Satang'] };
    expect(validateNarration('Satang fires the ball. Pann is defeated and leaves the Games.', opts).ok).toBe(true);
    expect(validateNarration('Satang fires the ball and Pann retreats.', opts).ok).toBe(false);
  });

  it('rejects graphic wording and invented people', () => {
    expect(validateNarration('Blood everywhere as Satang hits Pann.', base).ok).toBe(false);
    expect(validateNarration('A stranger helps Satang fight Pann.', base).ok).toBe(false);
  });

  it('does not confuse common words with tribute names at sentence start', () => {
    expect(validateNarration('Fight or flight kicks in for Satang. Pann holds his ground.', base).ok).toBe(true);
  });

  it('rejects overly long narration', () => {
    const text = Array.from({ length: 8 }, () => 'Satang runs.').join(' ');
    expect(validateNarration(text, base).ok).toBe(false);
  });
});

describe('narration validator (Thai)', () => {
  const base = { allowedNames: ['Satang', 'Pann', 'Titan'], defeated: [] as string[], lang: 'th' as const };
  const withDefeat = { ...base, defeated: ['Pann'], killers: ['Satang'] };

  it('accepts valid Thai narration (no full stops needed)', () => {
    const r = validateNarration('Satang เสกลูกฟุตบอลไฟพุ่งใส่ Pann เต็มแรง มงกุฎของ Pann ช่วยรับไว้ได้บางส่วน แต่ก็เซถอยไปหลายก้าว', base);
    expect(r).toEqual({ ok: true, reasons: [] });
  });

  it('accepts a real defeat when it is stated', () => {
    expect(validateNarration('Satang ยิงลูกบอลไฟเข้าเต็ม ๆ และ Pann ตกรอบออกจากเกมไปแล้ว', withDefeat)).toEqual({ ok: true, reasons: [] });
  });

  it('rejects invented defeats', () => {
    const r = validateNarration('Satang ยิงลูกบอลไฟใส่ Pann จน Pann ตกรอบทันที', base);
    expect(r.ok).toBe(false);
    expect(r.reasons.join()).toMatch(/nobody was defeated/);
  });

  it('rejects a defeat pinned on the wrong tribute', () => {
    const r = validateNarration('Titan ตกรอบไปก่อน ส่วน Satang ยิงลูกบอลไฟจน Pann ตกรอบ', withDefeat);
    expect(r.ok).toBe(false);
    expect(r.reasons.join()).toMatch(/not defeated/);
  });

  it('requires real defeats to be mentioned', () => {
    expect(validateNarration('Satang ยิงลูกบอลไฟ แต่ Pann ถอยหนีไปได้', withDefeat).ok).toBe(false);
  });

  it('rejects death/graphic wording, unknown names and invented people', () => {
    expect(validateNarration('Satang ฆ่า Pann กลางสนาม', withDefeat).ok).toBe(false);
    expect(validateNarration('เลือดกระเซ็นเมื่อ Satang ยิงใส่ Pann', base).ok).toBe(false);
    expect(validateNarration('Satang กับ Joey รุมเล่นงาน Pann', base).ok).toBe(false);
    expect(validateNarration('คนแปลกหน้าโผล่มาช่วย Satang', base).ok).toBe(false);
  });

  it('rejects text that is not Thai, or far too long', () => {
    expect(validateNarration('Satang hits Pann with a fireball.', base).ok).toBe(false);
    expect(validateNarration('Satang วิ่งไปทางซ้าย '.repeat(40), base).ok).toBe(false);
  });
});

describe('template narration', () => {
  it.each(LANGS)('always passes the validator for real scenarios (%s)', (lang) => {
    for (const seed of ['t1', 't2', 't3', 't4']) {
      for (const mapId of ['paris', 'amazon', 'lasvegas', 'bangkok']) {
        const log = simulate({ seed, mapId, roster: ALL });
        for (const p of log.phases)
          for (const s of [...p.events, ...p.scenarios]) {
            const facts = buildFacts(s, p, log, lang);
            const text = templateNarration(facts, s, log.mapId, lang);
            const killers = s.beats.flatMap((b) => (b.t === 'defeat' && b.by ? [CHARACTERS.find((c) => c.id === b.by)!.name] : []));
            const v = validateNarration(text, { allowedNames: scenarioNames(s), defeated: facts.defeated, killers, lang });
            expect(v.reasons, `${lang} ${s.id}: ${text}`).toEqual([]);
          }
      }
    }
  });

  it('writes Thai templates without English filler words', () => {
    const log = simulate({ seed: 'th-words', mapId: 'tokyo', roster: ALL });
    const p = log.phases[0];
    for (const s of [...p.events, ...p.scenarios]) {
      const text = templateNarration(buildFacts(s, p, log, 'th'), s, log.mapId, 'th');
      expect(text).toMatch(/[฀-๿]/);
      expect(text).not.toMatch(/\b(the|and|was|defeated|found|attack)\b/);
    }
  });

  it.each(LANGS)('falls back to templates when no Worker URL is configured (%s)', async (lang) => {
    const log = simulate({ seed: 'fb', mapId: 'tokyo', roster: ALL });
    const p = log.phases[0];
    const n = await narrateScenario(p.scenarios[0], p, log, 'test', lang);
    expect(n.source).toBe('template');
    expect(n.text.length).toBeGreaterThan(10);
  });

  it('caches English and Thai narration under different keys', () => {
    expect(narrationCacheKey('en', 'g1', 'p0-s1')).not.toBe(narrationCacheKey('th', 'g1', 'p0-s1'));
  });
});

describe('standoff wording', () => {
  it.each(LANGS)('never says "both" when three or more tributes back off (%s)', (lang) => {
    let checked = 0;
    for (const log of sampleGames(150, 'standoff'))
      for (const p of log.phases)
        for (const s of p.scenarios) {
          if (s.type !== 'avoid' || s.participants.length < 3) continue;
          checked++;
          const facts = buildFacts(s, p, log, lang);
          const math = s.rolls.map((r) => `${rollLabel(r, lang)} ${formatWhy(r.why, lang)}`).join(' ');
          const text = `${templateNarration(facts, s, log.mapId, lang)} ${facts.events.join(' ')} ${math}`;
          expect(text, text).not.toMatch(lang === 'en' ? /both/i : /ทั้งสอง|ทั้งคู่/);
          // everyone is listed once, in one list ("A, B and C"), not "A and B and C"
          const line = facts.events.find((e) => e.includes(lang === 'en' ? 'avoided a fight' : 'เลือกไม่ปะทะ'))!;
          for (const n of facts.participants.map((x) => x.name)) expect(line.split(n).length - 1, `${n} in ${line}`).toBe(1);
          expect(line.split(lang === 'en' ? ' and ' : ' และ ').length - 1, line).toBe(1);
        }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('Vecna Shot narration', () => {
  const OUTCOMES = ['nothing', 'damage', 'nat20', 'target_nat1', 'self_nat1', 'both_nat1'] as const;
  const uses = vecnaUses(sampleGames(800, 'vecna-narr'));
  const pick = (outcome: string, lastTwo = false) =>
    lastTwo
      ? findInDuels(['able', 'pann'], (u) => u.outcome === outcome)
      : (uses.find((u) => u.outcome === outcome && u.aliveBefore.length > 2) ?? findInDuels(['able', 'pann'], (u) => u.outcome === outcome));
  const cases = [...OUTCOMES.map((o) => [o, false] as const), ['both_nat1', true] as const];

  it.each(LANGS.flatMap((lang) => cases.map(([o, lastTwo]) => [lang, o, lastTwo] as const)))(
    '%s facts + template pass the validator: %s (final two: %s)',
    (lang, outcome, lastTwo) => {
      const u = pick(outcome, lastTwo);
      expect(u).toBeTruthy();
      const { log, s, beat } = u!;
      const p = log.phases.find((ph) => [...ph.events, ...ph.scenarios].includes(s))!;
      const [a, o] = beat.d20!;
      const fact = scenarioFacts(s, log.mapId, lang).find((f) => f.text.includes('Vecna Shot') && f.text.includes(`${a}`) && f.text.includes(`${o}`));
      expect(fact, 'a fact line with both rolls').toBeDefined();
      if (outcome === 'damage') expect(fact!.text).toContain(beat.detail!);
      const facts = buildFacts(s, p, log, lang);
      const text = templateNarration(facts, s, log.mapId, lang);
      const killers = s.beats.flatMap((b) => (b.t === 'defeat' && b.by ? [CHARACTERS.find((c) => c.id === b.by)!.name] : []));
      const v = validateNarration(text, { allowedNames: scenarioNames(s), defeated: facts.defeated, killers, lang });
      expect(v.reasons, `${lang} ${outcome}: ${text}`).toEqual([]);
      if (outcome === 'self_nat1' || outcome === 'both_nat1') expect(facts.defeated).toContain('Able');
      if (lastTwo) expect(facts.defeated).toEqual(['Able']);
    },
  );

  it('the validator accepts natural wording for every outcome (English)', () => {
    const names = ['Able', 'Pann'];
    const ok = (text: string, defeated: string[], killers: string[] = []) =>
      expect(validateNarration(text, { allowedNames: names, defeated, killers }).reasons, text).toEqual([]);
    ok("Able rolls a 4 against Pann's 15. The dice shrug, and nothing happens.", []);
    ok('Able rolls high, and the margin turns into a burst of magic that hits Pann hard.', []);
    ok('Able rolls a natural 20. Pann is defeated before the die stops spinning.', ['Pann'], ['Able']);
    ok('Pann rolls a natural 1 against Able and is defeated on the spot.', ['Pann'], ['Able']);
    ok('Able rolls a natural 1 and is defeated by his own Vecna Shot. Pann can only stare.', ['Able']);
    ok('Able is defeated by his own roll.', ['Able']);
    ok('Both dice land on 1. Able and Pann are both defeated.', ['Able', 'Pann'], ['Able']);
    ok('Both dice land on 1: Able is defeated, while Pann hangs on with 1 HP.', ['Able']);
  });

  it('the validator accepts natural wording for every outcome (Thai)', () => {
    const names = ['Able', 'Pann'];
    const ok = (text: string, defeated: string[], killers: string[] = []) =>
      expect(validateNarration(text, { allowedNames: names, defeated, killers, lang: 'th' }).reasons, text).toEqual([]);
    ok('Able ทอยได้ 4 ส่วน Pann ได้ 15 ลูกเต๋าไม่เข้าข้างใคร ไม่มีอะไรเกิดขึ้น', []);
    ok('Able ทอยแต้มสูงกว่า พลังเวทพุ่งเข้าใส่ Pann อย่างจัง', []);
    ok('Able ทอยได้ 20 แต้มเต็ม Pann ตกรอบทันทีก่อนลูกเต๋าจะหยุดหมุน', ['Pann'], ['Able']);
    ok('Pann ทอยได้แค่ 1 แต้มและตกรอบไปตรงนั้นเลย', ['Pann'], ['Able']);
    ok('Able ทอยได้แค่ 1 แต้ม เลยตกรอบเพราะสกิลของตัวเอง ส่วน Pann ได้แต่ยืนมอง', ['Able']);
    ok('ลูกเต๋าทั้งสองลูกหยุดที่ 1 Able และ Pann ตกรอบทั้งคู่', ['Able', 'Pann'], ['Able']);
  });

  it('still rejects invented or misattributed Vecna Shot defeats', () => {
    expect(validateNarration('Able rolls a natural 1 and is defeated.', { allowedNames: ['Able', 'Pann'], defeated: [] }).ok).toBe(false);
    expect(validateNarration('Pann rolls a natural 1 and is defeated.', { allowedNames: ['Able', 'Pann'], defeated: ['Able'] }).ok).toBe(false);
    expect(validateNarration('Pann ทอยได้ 1 แต้มเลยตกรอบ', { allowedNames: ['Able', 'Pann'], defeated: ['Able'], lang: 'th' }).ok).toBe(false);
    expect(validateNarration('Able ทอยได้ 1 แต้มเลยตกรอบ', { allowedNames: ['Able', 'Pann'], defeated: [], lang: 'th' }).ok).toBe(false);
  });

  it('does not mistake "Able to…" at the start of a sentence for the tribute', () => {
    expect(validateNarration('Able to read the room, Satang steps back. Pann holds his ground.', { allowedNames: ['Satang', 'Pann'], defeated: [] }).ok).toBe(true);
  });
});
