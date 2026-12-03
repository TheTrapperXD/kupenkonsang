import { CHARACTERS } from '../engine/data/characters';
import type { Lang } from '../i18n/core';

interface ValidationResult {
  ok: boolean;
  reasons: string[];
}

interface ValidateOptions {
  allowedNames: string[];
  defeated: string[];
  killers?: string[];
  lang?: Lang;
  /** Skills used through Nerd Shot in this scenario, with their original owner (who may not even be playing). */
  copiedSkills?: { skill: string; owner: string }[];
}

/**
 * A copied skill must be named by skill name only: its owner may not be in this scenario (or this match).
 * Returns one targeted reason per absent owner that the text names, plus those names (so they aren't reported twice).
 */
function absentOwnerCheck(text: string, opts: ValidateOptions, lang: Lang): { reasons: string[]; names: Set<string> } {
  const allowed = new Set(opts.allowedNames);
  const mentioned = new Set(mentionedNames(text, lang));
  const names = new Set<string>();
  const reasons: string[] = [];
  for (const { skill, owner } of opts.copiedSkills ?? []) {
    if (allowed.has(owner) || names.has(owner) || !mentioned.has(owner)) continue;
    names.add(owner);
    reasons.push(`names ${owner}, but ${skill} was copied via Nerd Shot and ${owner} is not in this scenario: call it "${skill}" only`);
  }
  return { reasons, names };
}

// ---------------------------------------------------------------- English

/** Names that are also common English words; ignore them at the start of a sentence. */
const AMBIGUOUS = new Set(['Fight', 'Max', 'Mark', 'Titan', 'Able']);

const EN_DEFEAT_WORDS = /\b(defeated|eliminated|killed|kills|dies|died|dead|slain|knocked out of the games|cannon (?:fires|booms|sounds))\b/i;
/** Ways a narration may say someone left the Games. */
const EN_DEFEAT_MENTION = /\b(defeated|eliminated|out of the games|knocked out|falls|fell|goes down|went down|is out|are out|cannon)\b/i;
const EN_GRAPHIC = /\b(blood|bloody|bleed(?:s|ing)?|gore|gory|corpse|guts|entrails|decapitat\w*|behead\w*|dismember\w*|murder\w*|massacre\w*|brains?)\b/i;
const EN_NEW_PEOPLE = /\b(a stranger|another tribute|a new tribute|mysterious figure|unknown tribute|a seventeenth|an extra tribute)\b/i;

// ---------------------------------------------------------------- Thai
// Thai has no spaces between words and no full stops, so checks are done on character windows, not sentences.

/** Words that mean someone is OUT of the Games. Only allowed when the engine recorded a defeat. */
const TH_DEFEAT_WORDS = /(ตกรอบ|ออกจากเกม|ถูกกำจัด|พ่ายแพ้|หมดสิทธิ์ไปต่อ|ร่วงจากเกม|เสียงปืนใหญ่)/g;
/** Death / gore wording is never allowed (eliminations are "defeated"). */
const TH_GRAPHIC = /(ตาย|เสียชีวิต|ฆ่า|สังหาร|ฆาตกรรม|เลือด|ศพ|ไส้|ตัดหัว|เครื่องใน|ชำแหละ)/;
const TH_NEW_PEOPLE = /(คนแปลกหน้า|บรรณาการคนใหม่|บรรณาการอีกคน|ผู้เข้าแข่งขันคนใหม่|ร่างปริศนา|ชายปริศนา|หญิงปริศนา)/;
const THAI_CHARS = /[฀-๿]/;
const TH_MAX_CHARS = 600;
/** How far (in characters) a name may be from a defeat word to count as "that person was defeated". */
const TH_WINDOW = 60;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Names of known characters mentioned in the text (case-sensitive, word boundary).
 * By default an ambiguous name at the very start of an English sentence ("Fight broke out", "Able to dodge…") is skipped;
 * pass includeAmbiguous to count it anyway (used when checking who a defeat sentence is about).
 */
function mentionedNames(text: string, lang: Lang = 'en', includeAmbiguous = false): string[] {
  const found = new Set<string>();
  const chunks = lang === 'th' ? [text] : splitSentences(text);
  for (const chunk of chunks) {
    for (const c of CHARACTERS) {
      // \b works next to Thai letters too (they are non-word characters for JS regex).
      const re = new RegExp(`\\b${escapeRe(c.name)}\\b`, 'g');
      let m: RegExpExecArray | null;
      while ((m = re.exec(chunk))) {
        if (
          lang === 'en' &&
          !includeAmbiguous &&
          AMBIGUOUS.has(c.name) &&
          m.index === 0 &&
          !/['’]s\b/.test(chunk.slice(m.index + c.name.length, m.index + c.name.length + 2))
        ) {
          // e.g. "Fight broke out" — ambiguous at sentence start
          continue;
        }
        found.add(c.name);
      }
    }
  }
  return [...found];
}

/** Positions of every allowed/known name in the text. */
function namePositions(text: string): { name: string; index: number }[] {
  const out: { name: string; index: number }[] = [];
  for (const c of CHARACTERS) {
    const re = new RegExp(`\\b${escapeRe(c.name)}\\b`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) out.push({ name: c.name, index: m.index });
  }
  return out;
}

/**
 * Checks AI narration against the engine's resolved outcome:
 *  - reasonable length (EN: 1-5 sentences; TH: must be Thai, at most ~600 characters)
 *  - only names that are in this scenario
 *  - no invented defeats; every real defeat is mentioned
 *  - nothing graphic, no invented extra people
 */
export function validateNarration(text: string, opts: ValidateOptions): ValidationResult {
  return (opts.lang ?? 'en') === 'th' ? validateThai(text, opts) : validateEnglish(text, opts);
}

function validateEnglish(text: string, opts: ValidateOptions): ValidationResult {
  const reasons: string[] = [];
  const t = text.trim();
  if (!t) return { ok: false, reasons: ['empty text'] };
  if (t.length > 900) reasons.push('too long (max ~4 sentences)');
  const sentences = splitSentences(t);
  if (sentences.length > 5) reasons.push(`too many sentences (${sentences.length}); write 2-4`);

  const allowed = new Set(opts.allowedNames);
  const owners = absentOwnerCheck(t, opts, 'en');
  reasons.push(...owners.reasons);
  const unknown = mentionedNames(t, 'en').filter((n) => !allowed.has(n) && !owners.names.has(n));
  if (unknown.length) reasons.push(`mentions tributes not in this scenario: ${unknown.join(', ')}`);

  if (EN_GRAPHIC.test(t)) reasons.push('graphic wording; keep eliminations non-graphic ("defeated")');
  if (EN_NEW_PEOPLE.test(t)) reasons.push('introduces a character that does not exist');

  if (opts.defeated.length === 0) {
    if (EN_DEFEAT_WORDS.test(t)) reasons.push('describes a defeat, but nobody was defeated in this scenario');
  } else {
    for (const d of opts.defeated) {
      const nameRe = new RegExp(`\\b${escapeRe(d)}\\b`);
      const named = sentences.some((s) => nameRe.test(s) && EN_DEFEAT_MENTION.test(s));
      const group = opts.defeated.length > 1 && sentences.some((s) => EN_DEFEAT_MENTION.test(s) && opts.defeated.every((x) => s.includes(x)));
      if (!named && !group) reasons.push(`does not say that ${d} was defeated`);
    }
    // sentences that talk about a defeat must be about a defeated tribute (or their victor)
    const okNames = new Set([...opts.defeated, ...(opts.killers ?? [])]);
    for (const s of sentences) {
      if (!EN_DEFEAT_WORDS.test(s)) continue;
      // "Able is defeated by his own roll" starts with an ambiguous name, so count names at sentence start here
      const names = mentionedNames(s, 'en', true);
      if (names.length && !names.some((n) => okNames.has(n))) {
        reasons.push(`implies a defeat for someone who was not defeated: "${s}"`);
      }
    }
  }
  return { ok: reasons.length === 0, reasons };
}

function validateThai(text: string, opts: ValidateOptions): ValidationResult {
  const reasons: string[] = [];
  const t = text.trim();
  if (!t) return { ok: false, reasons: ['empty text'] };
  if (!THAI_CHARS.test(t)) reasons.push('not written in Thai');
  if (t.length > TH_MAX_CHARS) reasons.push(`too long (${t.length} characters; keep it to 2-4 short sentences)`);
  if ((t.match(/\n/g) ?? []).length > 3) reasons.push('too many paragraphs; write one short paragraph');

  const allowed = new Set(opts.allowedNames);
  const owners = absentOwnerCheck(t, opts, 'th');
  reasons.push(...owners.reasons);
  const unknown = mentionedNames(t, 'th').filter((n) => !allowed.has(n) && !owners.names.has(n));
  if (unknown.length) reasons.push(`mentions tributes not in this scenario: ${unknown.join(', ')}`);

  if (TH_GRAPHIC.test(t)) reasons.push('graphic or death wording; say ตกรอบ / ออกจากเกม instead');
  if (TH_NEW_PEOPLE.test(t)) reasons.push('introduces a character that does not exist');

  const defeatHits = [...t.matchAll(TH_DEFEAT_WORDS)].map((m) => m.index ?? 0);
  if (opts.defeated.length === 0) {
    if (defeatHits.length) reasons.push('describes a defeat (ตกรอบ/ออกจากเกม…), but nobody was defeated in this scenario');
    return { ok: reasons.length === 0, reasons };
  }

  const positions = namePositions(t);
  // every defeated tribute must be named near a defeat word
  for (const d of opts.defeated) {
    const near = positions
      .filter((p) => p.name === d)
      .some((p) => defeatHits.some((h) => h >= p.index - TH_WINDOW / 2 && h <= p.index + d.length + TH_WINDOW));
    if (!near) reasons.push(`does not say that ${d} was defeated (ตกรอบ/ออกจากเกม)`);
  }
  // each defeat word must be about a defeated tribute (or their victor)
  const okNames = new Set([...opts.defeated, ...(opts.killers ?? [])]);
  for (const h of defeatHits) {
    const nearby = positions.filter((p) => p.index >= h - TH_WINDOW && p.index <= h);
    if (nearby.length && !nearby.some((p) => okNames.has(p.name))) {
      reasons.push(`implies a defeat for someone who was not defeated: "${t.slice(Math.max(0, h - TH_WINDOW), h + 12)}"`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}
