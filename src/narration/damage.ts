/**
 * Where every HP change in a scenario came from, read straight from the engine's beats (display only: nothing here
 * affects the game). Each `hit` beat carries exactly the damage that was subtracted, and `heal` beats the HP gained, so
 * these causes add up to each tribute's HP change (apart from the floor at 0 on a defeat and the last-survivor save).
 * Used by the HP chips, the "Show the math" panel and the narration facts.
 */
import { SKILLS } from '../engine/data/characters';
import type { Beat, Scenario } from '../engine/types';
import { charName, hazardLabel, itemLabel, skillName, translate, type Lang } from '../i18n/core';

export type DamageSource =
  /** a plain weapon attack; `back` = the target had already struck this attacker in this scenario (a counterattack) */
  | { kind: 'attack'; by: string; back: boolean }
  /** damage from a tribute's skill (area or single-target) */
  | { kind: 'skill'; by: string; skill: string }
  /** an arena hazard (no attacker) */
  | { kind: 'hazard'; hazard: string }
  /** a solo mishap */
  | { kind: 'accident' }
  /** Hardware Shot's homemade bomb going off on its own maker */
  | { kind: 'backfire' }
  /**
   * An instant defeat with no damage roll (King Shot's crown laser, a Vecna natural 20 / natural 1, the Gamemakers):
   * the HP the hits don't account for. `by` is null for one's own natural 1 or the Gamemakers.
   */
  | { kind: 'instant'; by: string | null; cause: string; survived?: boolean };

export interface DamageCause {
  source: DamageSource;
  dmg: number;
  hits: number;
  /** misses by this attacker on this target (plain attacks only) */
  miss: number;
  crit: boolean;
}

export interface HpChange {
  id: string;
  before: number;
  after: number;
  /** in order of first appearance; includes attackers who only missed (dmg 0) */
  causes: DamageCause[];
  heals: { source: string; amount: number }[];
}

type HitOrMiss = Extract<Beat, { t: 'hit' | 'miss' }>;

function sourceOf(b: HitOrMiss, struck: Set<string>): DamageSource {
  if (!b.via) return { kind: 'attack', by: b.who, back: struck.has(`${b.target}>${b.who}`) };
  if (b.via === 'backfire') return { kind: 'backfire' };
  if (b.via === 'mishap') return { kind: 'accident' };
  if (b.who && SKILLS[b.via]) return { kind: 'skill', by: b.who, skill: b.via };
  return { kind: 'hazard', hazard: b.via };
}

const keyOf = (s: DamageSource) =>
  s.kind === 'attack' ? `attack:${s.by}` : s.kind === 'skill' ? `skill:${s.by}:${s.skill}` : s.kind === 'hazard' ? `hazard:${s.hazard}` : s.kind;

/** Every tribute in the scenario's HP list, with what hurt or healed them. */
export function hpChanges(s: Scenario): HpChange[] {
  const byId = new Map<string, HpChange>(s.hp.map((h) => [h.id, { id: h.id, before: h.before, after: h.after, causes: [], heals: [] }]));
  const index = new Map<string, DamageCause>();
  // plain attacks seen so far ("a>b"), to tell an opening attack from a counterattack
  const struck = new Set<string>();
  const defeats = new Map<string, Extract<Beat, { t: 'defeat' }>>();
  const survivals = new Map<string, { by: string | null; cause: string }>();
  for (const b of s.beats) {
    if (b.t === 'heal') {
      byId.get(b.who)?.heals.push({ source: b.source, amount: b.amount });
      continue;
    }
    if (b.t === 'defeat') {
      defeats.set(b.victim, b);
      continue;
    }
    if (b.t === 'survive') {
      // the last tribute standing is kept at 1 HP: what would have defeated them is the last skill aimed at them
      const by = [...s.beats.slice(0, s.beats.indexOf(b))].reverse().find((x) => x.t === 'skill' && x.targets?.includes(b.who));
      survivals.set(b.who, by?.t === 'skill' ? { by: by.who, cause: SKILLS[by.skill]?.name ?? by.skill } : { by: null, cause: '' });
      continue;
    }
    if (b.t !== 'hit' && b.t !== 'miss') continue;
    const change = byId.get(b.target);
    if (!change) continue;
    const source = sourceOf(b, struck);
    if (!b.via) struck.add(`${b.who}>${b.target}`);
    const k = `${b.target}|${keyOf(source)}`;
    let c = index.get(k);
    if (!c) {
      c = { source, dmg: 0, hits: 0, miss: 0, crit: false };
      index.set(k, c);
      change.causes.push(c);
    }
    if (b.t === 'hit') {
      c.dmg += b.dmg;
      c.hits++;
      if (b.crit) c.crit = true;
    } else c.miss++;
  }
  // a defeat (or a last-survivor save) that the hits don't fully account for was an instant defeat: attribute the
  // rest of the HP to it
  const unexplained = (c: HpChange) => c.before - c.after - (c.causes.reduce((a, x) => a + x.dmg, 0) - c.heals.reduce((a, h) => a + h.amount, 0));
  for (const [victim, d] of defeats) {
    const change = byId.get(victim);
    const rest = change ? unexplained(change) : 0;
    if (change && rest > 0) change.causes.push({ source: { kind: 'instant', by: d.by, cause: d.cause }, dmg: rest, hits: 0, miss: 0, crit: false });
  }
  for (const [who, sv] of survivals) {
    const change = byId.get(who);
    const rest = change ? unexplained(change) : 0;
    if (change && rest > 0) change.causes.push({ source: { kind: 'instant', ...sv, survived: true }, dmg: rest, hits: 0, miss: 0, crit: false });
  }
  return [...byId.values()];
}

/** Short label for one cause, e.g. "from Able", "Able hit back", "Mokun's No Shower Shot", "hazard: Runaway Limo". */
export function causeLabel(src: DamageSource, lang: Lang): string {
  switch (src.kind) {
    case 'attack':
      return translate(lang, src.back ? 'dmg.hitBack' : 'dmg.from', { name: charName(src.by) });
    case 'skill':
      return translate(lang, 'dmg.skill', { name: charName(src.by), skill: skillName(src.skill) });
    case 'hazard':
      return translate(lang, 'dmg.hazard', { hazard: hazardLabel(src.hazard, lang) });
    case 'accident':
      return translate(lang, 'dmg.accident');
    case 'backfire':
      return translate(lang, 'dmg.backfire');
    case 'instant': {
      const skill = Object.values(SKILLS).find((s) => s.name === src.cause);
      const what = skill
        ? src.by
          ? translate(lang, 'dmg.skill', { name: charName(src.by), skill: skill.name })
          : skill.name
        : src.cause === 'own natural 1'
          ? translate(lang, 'dmg.ownNat1')
          : src.cause === 'the Gamemakers'
            ? translate(lang, 'dmg.gamemakers')
            : src.cause;
      return translate(lang, src.survived ? 'dmg.instantSurvived' : 'dmg.instant', { label: what });
    }
  }
}

/** What a heal came from: rest, or the item that was used. */
export function healLabel(source: string, lang: Lang): string {
  return source === 'rest' ? translate(lang, 'dmg.rest') : itemLabel(source, lang);
}

/**
 * The cause text shown on an HP chip: the label alone when there is one cause, each with its amount when there are
 * several ("Mokun's No Shower Shot 9 · from Mark 20"). Misses (no damage) are left out; heals are added as "+n".
 */
export function chipCauses(c: HpChange, lang: Lang): string {
  const dmg = c.causes.filter((x) => x.dmg > 0);
  const parts = dmg.map((x) => (dmg.length + c.heals.length > 1 ? `${causeLabel(x.source, lang)} ${x.dmg}` : causeLabel(x.source, lang)));
  for (const h of c.heals) parts.push(dmg.length + c.heals.length > 1 ? `${healLabel(h.source, lang)} +${h.amount}` : healLabel(h.source, lang));
  return parts.join(' · ');
}

/** One line per cause for the narration facts and the math panel, e.g. "Able hit back: 20 damage (2 hits, 1 miss)". */
export function causeDetail(x: DamageCause, lang: Lang): string {
  const label = causeLabel(x.source, lang);
  if (x.source.kind === 'attack')
    return translate(lang, x.hits ? (x.crit ? 'dmg.detailAttackCrit' : 'dmg.detailAttack') : 'dmg.detailMissed', { label, dmg: x.dmg, hits: x.hits, miss: x.miss });
  return translate(lang, 'dmg.detail', { label, dmg: x.dmg });
}
