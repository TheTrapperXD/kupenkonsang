import { hashString } from '../engine/rng';
import type { Scenario } from '../engine/types';
import { joinList, thaiSpacing, type Lang } from '../i18n/core';
import { storyFacts, type Fact, type NarrationFacts } from './facts';

/** Template narration: always available, never contradicts the engine. */

const OPENERS: Record<Lang, Record<string, string[]>> = {
  en: {
    fight: [
      'At {zone}, {names} collide head-on.',
      'There is no talking it out at {zone} — {names} square up.',
      '{zone} turns into a brawl as {names} go at each other.',
    ],
    ambush: ['Someone was waiting in the shadows of {zone}.', 'At {zone}, an ambush springs on {names}.', '{zone} goes quiet for a heartbeat — then the ambush hits.'],
    betrayal: ['Trust runs out at {zone}.', 'At {zone}, an alliance cracks wide open.'],
    alliance: ['At {zone}, {names} lower their weapons and shake on it.', '{names} decide they are stronger together at {zone}.'],
    avoid: ['At {zone}, {names} lock eyes — and decide today is not the day.', '{names} cross paths at {zone} and carefully back away.'],
    loot: ['Scavenging time at {zone} for {names}.', 'With nobody else around, {zone} is all yours, {names}.'],
    solo: ['A quiet stretch at {zone} for {names}.', 'Things are calm at {zone} for {names} — mostly.'],
    hazard: ['The arena itself turns hostile at {zone}.', 'The Gamemakers have a surprise for {zone}.'],
    supply: ['Something glints high above the arena.', 'Somewhere a sponsor is feeling generous.'],
    zone_closed: ['The arena shrinks.', 'A siren wails as the Gamemakers close in.'],
    draft: ['{names} flips through the playbook.', '{names} studies the competition.'],
    cramp: ['Not every opponent in the arena is a person.', 'The physio would not approve.'],
    gamemaker: ['The Gamemakers intervene.', 'A voice booms across the arena.'],
  },
  th: {
    fight: ['ที่{zone} {names} ปะทะกันซึ่ง ๆ หน้า', 'ไม่มีการเจรจาที่{zone} {names} ตั้งการ์ดเข้าใส่กัน', '{zone}กลายเป็นสังเวียนเมื่อ {names} เปิดศึก'],
    ambush: ['มีคนซุ่มรออยู่ในเงามืดของ{zone}', 'ที่{zone} {names} เจอการซุ่มโจมตี', '{zone}เงียบไปชั่วอึดใจ ก่อนการซุ่มโจมตีจะเริ่มขึ้น'],
    betrayal: ['ความไว้ใจสิ้นสุดลงที่{zone}', 'ที่{zone} พันธมิตรแตกร้าวต่อหน้าต่อตา'],
    alliance: ['ที่{zone} {names} ลดอาวุธลงแล้วจับมือกัน', '{names} ตัดสินใจร่วมทีมกันที่{zone}'],
    avoid: ['ที่{zone} {names} สบตากัน แล้วตัดสินใจว่ายังไม่ใช่วันนี้', '{names} เดินสวนกันที่{zone} แล้วค่อย ๆ ถอยห่าง'],
    loot: ['ได้เวลาหาของที่{zone}สำหรับ {names}', 'ไม่มีใครอยู่แถวนั้น {zone}จึงเป็นของ {names}'],
    solo: ['ช่วงเวลาเงียบสงบที่{zone}สำหรับ {names}', 'ที่{zone}ดูสงบสำหรับ {names} — ก็เกือบ ๆ นั่นแหละ'],
    hazard: ['สนามเองกลายเป็นศัตรูที่{zone}', 'เกมเมกเกอร์มีเซอร์ไพรส์ให้{zone}'],
    supply: ['มีบางอย่างส่องประกายอยู่เหนือสนาม', 'วันนี้มีสปอนเซอร์ใจดี'],
    zone_closed: ['สนามแคบลงอีกแล้ว', 'เสียงไซเรนดังขึ้นเมื่อเกมเมกเกอร์บีบพื้นที่'],
    draft: ['{names} พลิกตำราหาทางรอด', '{names} ศึกษาคู่แข่งอย่างละเอียด'],
    cramp: ['บางครั้งคู่แข่งที่ร้ายที่สุดก็คือกล้ามเนื้อตัวเอง', 'นักกายภาพคงส่ายหัว'],
    gamemaker: ['เกมเมกเกอร์เข้าแทรกแซง', 'เสียงประกาศดังก้องไปทั่วสนาม'],
  },
};

/** Openers for a scenario where Vecna Shot was rolled, by outcome. They never name who is defeated (the facts do). */
const VECNA_OPENERS: Record<Lang, Record<string, string[]>> = {
  en: {
    nothing: ['At {zone}, a d20 clatters across the ground and fate shrugs.', 'The dice come out at {zone}, and the dice say no.'],
    damage: ['At {zone}, {names} let the dice decide.', 'A d20 tumbles across {zone}, and this time it picks a side.'],
    nat20: ['At {zone}, a d20 lands on 20 and the whole arena hears it.', 'A natural 20 at {zone}. The Whispered One smiles.'],
    target_nat1: ['At {zone}, the dice turn cruel.', 'Two d20s spin at {zone}, and one of them lands on the worst face.'],
    self_nat1: ['At {zone}, the dice turn on the one who threw them.', 'Vecna is not known for loyalty, as {zone} is about to learn.'],
    both_nat1: ['At {zone}, two d20s land on 1 at the same moment.', 'Nobody at {zone} has ever seen dice this unlucky.'],
  },
  th: {
    nothing: ['ที่{zone} ลูกเต๋า d20 กลิ้งไปกับพื้น แต่โชคชะตาแค่ยักไหล่', 'ลูกเต๋าถูกทอยที่{zone} และคำตอบคือไม่'],
    damage: ['ที่{zone} {names} ปล่อยให้ลูกเต๋าเป็นคนตัดสิน', 'd20 กลิ้งไปทั่ว{zone} และครั้งนี้มันเลือกข้างแล้ว'],
    nat20: ['ที่{zone} ลูกเต๋าหยุดที่ 20 จนได้ยินกันทั้งสนาม', 'ได้ 20 แต้มเต็มที่{zone} ป่านนี้ Vecna คงยิ้มอยู่'],
    target_nat1: ['ที่{zone} ลูกเต๋าเริ่มใจร้าย', 'd20 สองลูกหมุนอยู่ที่{zone} และลูกหนึ่งหยุดที่แต้มที่แย่ที่สุด'],
    self_nat1: ['ที่{zone} ลูกเต๋าหันกลับมาเล่นงานคนทอยเอง', 'Vecna ไม่เคยขึ้นชื่อเรื่องความภักดี และ{zone}กำลังจะได้รู้'],
    both_nat1: ['ที่{zone} d20 สองลูกหยุดที่ 1 พร้อมกัน', 'ไม่มีใครที่{zone}เคยเห็นลูกเต๋าซวยขนาดนี้'],
  },
};

const FALLBACK: Record<Lang, { zone: string; names: string; quiet: string; manyDefeated: (names: string) => string }> = {
  en: { zone: 'the arena', names: 'the tributes', quiet: 'Nothing else stirs.', manyDefeated: (n) => `${n} were all defeated here.` },
  th: { zone: 'สนาม', names: 'เหล่าบรรณาการ', quiet: 'ไม่มีอะไรเคลื่อนไหวอีก', manyDefeated: (n) => `${n} ตกรอบทั้งหมดที่นี่` },
};

const PRIORITY: Record<Fact['kind'], number> = {
  defeat: 0,
  betray: 1,
  // the d20 line explains the dice opener, so it always makes the cut
  vecna: 1,
  vecnaSpecial: 1,
  skill: 2,
  instantDefeat: 2,
  ally: 2,
  draft: 2,
  nerdPick: 2,
  crampRest: 2,
  cramp: 3,
  dissolve: 2,
  showdown: 2,
  supply: 2,
  hazard: 2,
  zone_closed: 2,
  flee: 3,
  loot: 4,
  survive: 4,
  attack: 5,
  avoid: 5,
  attackMiss: 6,
  envHit: 7,
  areaHit: 7,
  alliesCaught: 6,
  heal: 7,
  stun: 8,
  nothing: 9,
  // damage summaries are always shown, outside the budget
  damage: 0,
};

/** The validator's limits (validate.ts); the template always stays within them. */
const MAX_SENTENCES = 5;
const MAX_CHARS: Record<Lang, number> = { en: 900, th: 600 };
const countSentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length;

/** Join damage lines into fewer sentences ("A. B." → "A; b.") when a big scenario has too many of them. */
function mergeInto(lines: Fact[], n: number, lang: Lang): Fact[] {
  if (lines.length <= n || n < 1) return lines;
  const per = Math.ceil(lines.length / n);
  const out: Fact[] = [];
  for (let i = 0; i < lines.length; i += per) {
    const group = lines.slice(i, i + per);
    const text =
      lang === 'th'
        ? group.map((g) => g.text).join(' ')
        : group.map((g, k) => (k < group.length - 1 ? g.text.replace(/[.!?]$/, '') : g.text)).join('; ');
    out.push({ kind: 'damage', beat: group[0].beat, text });
  }
  return out;
}

/**
 * An opener, every damage event (fight exchanges in both directions, skills, hazards, accidents), up to two other key
 * facts in order, and the defeat line(s). Damage is never dropped, so every HP change in the chips is in the story.
 */
export function templateNarration(f: NarrationFacts, scenario: Scenario, mapId: string, lang: Lang = 'en'): string {
  // Crowded scenarios get progressively more compact until the text fits the validator's limits: name every area
  // victim → drop the extra (non-damage) facts → big area hits as a count → only strikes that landed → no opener →
  // every area hit as a count. Every level still says who hurt whom, both directions of each exchange.
  const all = Infinity;
  const levels = [
    { compact: false, extras: true, opener: true, areaNamedMax: all },
    { compact: false, extras: false, opener: true, areaNamedMax: all },
    { compact: false, extras: false, opener: true, areaNamedMax: 4 },
    { compact: true, extras: false, opener: true, areaNamedMax: 4 },
    { compact: true, extras: false, opener: false, areaNamedMax: 4 },
    { compact: true, extras: false, opener: false, areaNamedMax: 1 },
  ];
  let text = '';
  for (const lv of levels) {
    text = compose(f, scenario, mapId, lang, lv);
    if (text.length <= MAX_CHARS[lang] && (lang === 'th' || countSentences(text) <= MAX_SENTENCES)) break;
  }
  return text;
}

function compose(
  f: NarrationFacts,
  scenario: Scenario,
  mapId: string,
  lang: Lang,
  lv: { compact: boolean; extras: boolean; opener: boolean; areaNamedMax: number },
): string {
  const { damage, other } = storyFacts(scenario, mapId, lang, { compact: lv.compact, areaNamedMax: lv.areaNamedMax });
  const facts = other;
  const d20 = scenario.beats.find((b) => b.t === 'skill' && b.d20);
  const vecnaOutcome = d20?.t === 'skill' ? d20.outcome.replace(/^d20_/, '') : null;
  const variants = (vecnaOutcome && VECNA_OPENERS[lang][vecnaOutcome]) || OPENERS[lang][f.scenarioType] || OPENERS[lang].fight;
  const fb = FALLBACK[lang];
  const names = joinList(lang, f.participants.map((p) => p.name));
  const opener = variants[hashString(scenario.id) % variants.length]
    .replaceAll('{zone}', f.zone ?? fb.zone)
    .replaceAll('{names}', names || fb.names);

  const indexed = facts.map((fact, i) => ({ ...fact, i, p: PRIORITY[fact.kind] ?? 6 }));
  const defeats = indexed.filter((e) => e.kind === 'defeat');
  const defeatLine = defeats.length ? 1 : 0;
  // some openers are two sentences ("A natural 20 at …. The Whispered One smiles.")
  const openerSentences = lv.opener ? countSentences(opener) : 0;
  // damage always fits: merge it if a crowded scenario would need more sentences than the validator allows
  const dmg = mergeInto(damage, MAX_SENTENCES - openerSentences - defeatLine, lang);
  const room = MAX_SENTENCES - openerSentences - defeatLine - dmg.length;
  const budget = !lv.extras ? 0 : dmg.length ? Math.max(0, Math.min(2, room)) : Math.max(1, 3 - defeatLine);
  const extras = indexed
    .filter((e) => e.kind !== 'defeat')
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .slice(0, budget);
  const others = [...extras, ...dmg]
    .sort((a, b) => (a.beat ?? 0) - (b.beat ?? 0))
    .map((e) => e.text);

  const sentences = lv.opener ? [opener, ...others] : others;
  if (defeats.length === 1) sentences.push(defeats[0].text);
  else if (defeats.length > 1) sentences.push(fb.manyDefeated(joinList(lang, f.defeated)));
  if (sentences.length === (lv.opener ? 1 : 0)) sentences.push(fb.quiet);
  const text = sentences.join(' ');
  return lang === 'th' ? thaiSpacing(text) : text;
}
