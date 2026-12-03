/**
 * Language core (no React). Used by the UI, the narration layer and tests.
 * The engine never imports this: games are identical in every language, only rendering changes.
 */
import { CHARACTERS, CHARACTER_BY_ID, SKILLS } from '../engine/data/characters';
import { ITEMS } from '../engine/data/items';
import { getMap } from '../engine/data/maps';
import type { MapDef, Roll, WhyPart } from '../engine/types';
import { TH_CONTENT } from './content-th';
import { en, type Dict, type MsgKey } from './en';
import { th } from './th';

export type Lang = 'en' | 'th';
export const LANGS: Lang[] = ['en', 'th'];
export const DICTS: Record<Lang, Dict> = { en, th };

export function isLang(v: unknown): v is Lang {
  return v === 'en' || v === 'th';
}

/** Replace {placeholders}. Unknown placeholders are left as-is. */
function fmt(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translate(lang: Lang, key: MsgKey, vars?: Record<string, string | number>): string {
  return fmt(DICTS[lang][key] ?? en[key], vars);
}

/**
 * Thai typesetting puts a space between Thai script and Latin words/numbers ("ปิด MBK เซ็นเตอร์").
 * Applied to generated Thai narration so place/item names never glue onto Thai words.
 */
export function thaiSpacing(text: string): string {
  return text.replace(/([฀-๿])([A-Za-z0-9])/g, '$1 $2').replace(/([A-Za-z0-9])([฀-๿])/g, '$1 $2');
}

/** "A, B and C" / "A, B และ C" */
export function joinList(lang: Lang, items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${translate(lang, 'common.list.and')} ${items[items.length - 1]}`;
}

// ---------------------------------------------------------------- content

/** Character names are never translated. */
export const charName = (id: string) => CHARACTER_BY_ID[id]?.name ?? id;
/** Skill names ("Liverpool Shot") are never translated. */
export const skillName = (id: string) => SKILLS[id]?.name ?? id;

export function skillDescription(id: string, lang: Lang): string {
  if (lang === 'th') return TH_CONTENT.skills[id as keyof typeof TH_CONTENT.skills]?.description ?? SKILLS[id]?.description ?? id;
  return SKILLS[id]?.description ?? id;
}

/** The character whose own skill this is (the "owner"). */
export const skillOwner = (skillId: string) => CHARACTERS.find((c) => c.skill.id === skillId) ?? null;

/**
 * A skill's description as it applies to whoever used it. Descriptions are written for the owner ("Mokun is immune",
 * "everyone except Jonathan"); when Tahto uses a copy through Nerd Shot, the owner's name becomes the user's
 * ("Tahto is immune"), which is exactly what the engine does. So narration never names an owner who may not be playing.
 */
export function skillDescriptionFor(skillId: string, userId: string, lang: Lang): string {
  const text = skillDescription(skillId, lang);
  const owner = skillOwner(skillId);
  const user = CHARACTER_BY_ID[userId];
  if (!owner || !user || owner.id === user.id) return text;
  return text.replace(new RegExp(`\\b${owner.name}\\b`, 'g'), user.name);
}

/** A character's profile quote in the given language (display only; from the UI dictionaries, keys `quote.<id>`). */
export function charQuote(id: string, lang: Lang): string {
  const key = `quote.${id}` as MsgKey;
  return key in en ? translate(lang, key) : '';
}

export function effectLabel(effect: string, lang: Lang): string {
  if (lang === 'th') return TH_CONTENT.effects[effect as keyof typeof TH_CONTENT.effects] ?? effect.replace(/_/g, ' ');
  return effect.replace(/_/g, ' ');
}

export function mapText(m: MapDef, lang: Lang): { name: string; country: string; blurb: string } {
  if (lang === 'th') {
    const t = TH_CONTENT.maps[m.id as keyof typeof TH_CONTENT.maps];
    if (t) return t;
  }
  return { name: m.name, country: m.country, blurb: m.blurb };
}

export function mapLabelI18n(m: MapDef, lang: Lang): string {
  const t = mapText(m, lang);
  return translate(lang, 'common.mapLabel', { name: t.name, country: t.country });
}

export function zoneLabel(mapId: string, zoneId: string | null, lang: Lang): string | null {
  if (!zoneId) return null;
  if (lang === 'th') {
    const t = TH_CONTENT.zones[`${mapId}.${zoneId}`];
    if (t) return t;
  }
  return getMap(mapId).zones.find((z) => z.id === zoneId)?.name ?? zoneId;
}

export function itemLabel(id: string, lang: Lang): string {
  if (lang === 'th') return TH_CONTENT.items[id] ?? ITEMS[id]?.name ?? id;
  return ITEMS[id]?.name ?? id;
}

/** Hazards are identified by their English name (that's what the engine logs). */
export function hazardLabel(englishName: string, lang: Lang): string {
  if (lang === 'th') return TH_CONTENT.hazards[englishName] ?? englishName;
  return englishName;
}

// ---------------------------------------------------------------- "show the math"

const pctStr = (v: number) => `${Math.round(v * 1000) / 10}%`;
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
const multStr = (v: number) => `×${Math.round(v * 100) / 100}`;

/** How each why-part's number is shown. Anything not listed is a signed percentage modifier. */
const WHY_FORMAT: Record<string, 'pct' | 'flat' | 'mult' | 'none' | 'signed'> = {
  base: 'pct',
  phaseBase: 'pct',
  phaseMult: 'mult',
  dayRule: 'pct',
  roll: 'flat',
  weaponDmg: 'flat',
  armor: 'flat',
  mult: 'flat',
  drunkTarget: 'flat',
  toughTarget: 'flat',
  terrainMult: 'flat',
  pressure: 'mult',
  evHeuristic: 'none',
  craftRule: 'none',
  gadgetWeights: 'none',
  nerdReason: 'none',
  nerdScore: 'none',
  nat20: 'none',
  nat1: 'none',
  vecnaRolls: 'none',
  vecnaMargin: 'flat',
  vecnaDamage: 'none',
  vecnaCap: 'flat',
  vecnaNat20: 'none',
  vecnaOpp20: 'none',
  vecnaSelfNat1: 'none',
  vecnaOppNat1: 'none',
  vecnaNoEffect: 'none',
  vecnaLastStand: 'none',
};

export function formatWhy(parts: WhyPart[] | undefined, lang: Lang): string {
  if (!parts?.length) return '';
  const out: string[] = [];
  for (const p of parts) {
    const kind = WHY_FORMAT[p.k] ?? 'signed';
    if (kind === 'signed' && !p.v) continue; // zero modifiers are noise
    const key = `why.${p.k}` as MsgKey;
    if (!(key in en)) continue;
    const v =
      p.v === undefined ? '' : kind === 'pct' ? pctStr(p.v) : kind === 'mult' ? multStr(p.v) : kind === 'flat' ? String(p.v) : signedPct(p.v);
    const vars: Record<string, string | number> = { v };
    if (p.k === 'phaseBase' || p.k === 'phaseMult') vars.phase = translate(lang, p.s === 'night' ? 'word.night' : 'word.day');
    else if (p.k === 'weaponDmg') vars.item = itemLabel(p.s ?? '', lang);
    else if (p.k === 'dayRule') vars.s = pctStr(Number(p.s ?? 0));
    else if (p.k === 'nerdReason') vars.s = translate(lang, `nerd.reason.${p.s}` as MsgKey);
    else if (p.k === 'nerdScore') {
      vars.skill = skillName(p.s ?? '');
      vars.v = p.v === undefined ? '✗' : String(p.v);
    }
    else if (p.k === 'vecnaRolls') [vars.a, vars.o] = (p.s ?? '').split(':');
    else if (p.k === 'vecnaDamage') [vars.margin, vars.mult, vars.dmg] = (p.s ?? '').split(':');
    else if (p.s !== undefined) vars.s = p.s;
    out.push(translate(lang, key, vars));
  }
  return out.join(' ');
}

export function rollLabel(r: Roll, lang: Lang): string {
  const key = `roll.${r.key}` as MsgKey;
  const a = r.args ?? {};
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(a)) {
    if (k === 'who' || k === 'target') vars[k] = charName(String(v));
    else if (k === 'skill') vars[k] = skillName(String(v));
    else if (k === 'hazard') vars[k] = hazardLabel(String(v), lang);
    else if (k === 'item') vars[k] = itemLabel(String(v), lang);
    else if (k === 'kind') vars[k] = translate(lang, `kind.${v}` as MsgKey);
    else if (k === 'gadget') vars[k] = translate(lang, `gadget.${v}` as MsgKey);
    else if (k === 'group') vars[k] = String(v).split(',').map(charName).join(' & ');
    else if (k === 'options') vars[k] = String(v).split(',').map(skillName).join(' / ');
    else if (k === 'outcome') vars[k] = translate(lang, `vecna.outcome.${v}` as MsgKey);
    else vars[k] = v;
  }
  return key in en ? translate(lang, key, vars) : r.key;
}

export function phaseTitle(kind: 'day' | 'night', cycle: number, lang: Lang): string {
  return translate(lang, kind === 'day' ? 'phase.day' : 'phase.night', { n: cycle });
}
