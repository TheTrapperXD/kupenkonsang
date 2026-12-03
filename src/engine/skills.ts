import { BALANCE } from './config';
import { SKILLS } from './data/characters';
import type { Rng } from './rng';

const avg = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

// ---------------------------------------------------------------- Vecna Shot (d20 duel)

export type VecnaOutcome = 'nothing' | 'damage' | 'nat20' | 'target_nat1' | 'self_nat1' | 'both_nat1';

interface VecnaResult {
  outcome: VecnaOutcome;
  /** caster roll − opponent roll (can be ≤ 0) */
  margin: number;
  /** magic damage to the opponent ('damage' outcome only) */
  damage: number;
  /** true when the damage hit BALANCE.skills.vecna.damageCap */
  capped: boolean;
}

/**
 * The whole Vecna Shot rule as a pure function of the two d20 rolls (caster first). Priority:
 *  1. caster natural 20 → opponent defeated (even against the opponent's 20)
 *  2. caster natural 1 → caster defeated (both defeated if the opponent also rolled 1)
 *  3. opponent natural 1 → opponent defeated
 *  4. caster higher → margin × marginMult magic damage (capped); otherwise (tie / lower, incl. opponent 20) nothing
 */
export function vecnaResolve(caster: number, opponent: number): VecnaResult {
  const V = BALANCE.skills.vecna;
  const margin = caster - opponent;
  const none = { margin, damage: 0, capped: false };
  if (caster === 20) return { outcome: 'nat20', ...none };
  if (caster === 1) return { outcome: opponent === 1 ? 'both_nat1' : 'self_nat1', ...none };
  if (opponent === 1) return { outcome: 'target_nat1', ...none };
  if (margin <= 0) return { outcome: 'nothing', ...none };
  const raw = margin * V.marginMult;
  return { outcome: 'damage', margin, damage: Math.min(raw, V.damageCap), capped: raw > V.damageCap };
}

/** Exact odds over all 400 roll pairs, plus the average damage per use. Used by the EV heuristic, the drawer and tests. */
export function vecnaOdds(): Record<VecnaOutcome, number> & { avgDamage: number } {
  const n: Record<VecnaOutcome, number> = { nothing: 0, damage: 0, nat20: 0, target_nat1: 0, self_nat1: 0, both_nat1: 0 };
  let dmg = 0;
  for (let a = 1; a <= 20; a++)
    for (let o = 1; o <= 20; o++) {
      const r = vecnaResolve(a, o);
      n[r.outcome]++;
      dmg += r.damage;
    }
  const out = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v / 400])) as Record<VecnaOutcome, number>;
  return { ...out, avgDamage: dmg / 400 };
}

/**
 * Static expected-value heuristic: the base of the Nerd Shot scenario score (see nerdOptions below).
 * Roughly "expected damage-equivalent value in a typical fight".
 */
export function skillEV(skillId: string): number {
  const s = BALANCE.skills;
  const baseHit = BALANCE.base.hitChance;
  const baseDmg = avg(BALANCE.base.attackDamage);
  const rounds = s.nerd.evEffectiveRounds;
  const typicalAreaTargets = s.nerd.evAreaTargets;
  switch (SKILLS[skillId]?.effect) {
    case 'ranged_attack':
      return s.liverpool.hit * (avg(s.liverpool.damage) + avg(s.liverpool.burn));
    case 'laser':
      return s.king.hit * avg(s.king.damage) + s.king.hit * s.king.instantDefeat * BALANCE.base.hp * 0.6;
    case 'vehicle':
      return s.car.ramHit * avg(s.car.ramDamage) + 6;
    case 'grapple':
      return s.enzo.hit * avg(s.enzo.damage) + s.enzo.chainHitBonus * baseDmg * rounds;
    case 'strength_buff':
      return (s.protein.damageMult - 1) * baseDmg * baseHit * rounds + s.protein.hitBonus * baseDmg * rounds;
    case 'sniper':
      return s.valorant.hit * avg(s.valorant.damage);
    case 'invisibility':
      return s.nerd.evInvisibility;
    case 'berserk':
      return (s.whiskey.damageMult * (1 + s.whiskey.extraAttacks) - 1) * baseDmg * baseHit * rounds - 4;
    case 'toxic_area':
      return avg(s.toxic.damage) * typicalAreaTargets;
    case 'random_gadget':
      return (s.hardware.armDamageMult - 1) * baseDmg * rounds * baseHit + avg(s.hardware.taserDamage) * s.hardware.taserHit / 3 + avg(s.hardware.bombDamage) / 3 + 6;
    case 'craft_item':
      return s.nerd.evCraft;
    case 'flood_area':
      return avg(s.flood.damage) * typicalAreaTargets + s.flood.userHitBonus * baseDmg * rounds;
    case 'shockwave_area':
      return avg(s.guitar.damage) * typicalAreaTargets + s.guitar.stunChance * 6;
    case 'd20_duel': {
      // expected magic damage + instant defeats valued like King Shot's (HP × 0.6); the self-defeat risk is a pick cost below
      const o = vecnaOdds();
      return o.avgDamage + (o.nat20 + o.target_nat1 + o.both_nat1) * BALANCE.base.hp * 0.6;
    }
    default:
      return 0;
  }
}

export const OFFENSIVE_EFFECTS = new Set([
  'ranged_attack',
  'd20_duel',
  'laser',
  'sniper',
  'grapple',
  'strength_buff',
  'berserk',
  'random_gadget',
]);
export const AREA_EFFECTS = new Set(['toxic_area', 'flood_area', 'shockwave_area']);

/**
 * Up to `max` items from `pool`, chosen uniformly at random with the given seeded RNG (partial Fisher-Yates).
 * Returns the pool unchanged, without drawing any random numbers, when it already fits.
 */
export function pickUpTo<T>(rng: Rng, pool: readonly T[], max: number): T[] {
  if (pool.length <= max) return pool.slice();
  const out = pool.slice();
  for (let i = 0; i < max; i++) {
    const j = rng.int(i, out.length - 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, max);
}

// ---------------------------------------------------------------- Tahto's Nerd Shot: scenario-based pick

export type NerdReason =
  | 'area'
  | 'escape'
  | 'ambushed'
  | 'finisher'
  | 'water'
  | 'highGround'
  | 'tracking'
  | 'craft'
  | 'buff'
  | 'bestValue';

/** What Tahto can see at the moment he decides to use his skill. Built by the engine; no randomness. */
export interface NerdContext {
  mode: 'fight' | 'solo';
  hpRatio: number;
  losing: boolean;
  ambushed: boolean;
  /** night, hurt (below urgentHp) or Final Showdown: everyone fires their skill */
  forced: boolean;
  /** visible enemies in this fight */
  targetable: number;
  /** all enemies in this fight (visible or not) */
  enemiesInFight: number;
  /** other tributes in the zone who are not on Tahto's side */
  enemiesInZone: number;
  /** allies / same-side tributes in the zone (area skills would hit them) */
  alliesInZone: number;
  /** lowest HP among visible enemies (Infinity if none) */
  weakestTargetHp: number;
  invisibleEnemies: number;
  terrain: readonly string[];
  missingGear: boolean;
}

export interface NerdOption {
  skill: string;
  usable: boolean;
  score: number;
  reason: NerdReason;
}

/** Average damage a single-target skill deals on a hit (used for the "finisher" check). */
function avgSingleTargetDamage(skillId: string): number {
  const s = BALANCE.skills;
  switch (SKILLS[skillId]?.effect) {
    case 'ranged_attack':
      return avg(s.liverpool.damage) + avg(s.liverpool.burn);
    case 'laser':
      return avg(s.king.damage);
    case 'sniper':
      return avg(s.valorant.damage);
    case 'grapple':
      return avg(s.enzo.damage);
    case 'vehicle':
      return avg(s.car.ramDamage);
    default:
      return 0;
  }
}

/**
 * Deterministic, scenario-based scoring of each drawn skill: expected value (skillEV) + situational bonuses
 * from BALANCE.skills.nerd.pick. The reason is the largest bonus that applied ("bestValue" if none).
 */
export function nerdOptions(drawn: readonly string[], ctx: NerdContext): NerdOption[] {
  const P = BALANCE.skills.nerd.pick;
  const urgent = ctx.hpRatio < BALANCE.skillUse.urgentHp;
  return drawn.map((id) => {
    const effect = SKILLS[id]?.effect;
    const bonuses: [NerdReason, number][] = [];
    let usable: boolean;
    let extra = 0;
    if (ctx.mode === 'solo') {
      usable = effect === 'craft_item';
    } else {
      switch (effect) {
        case 'ranged_attack':
        case 'laser':
        case 'sniper':
        case 'd20_duel':
          usable = ctx.targetable > 0;
          break;
        case 'grapple':
        case 'vehicle':
          usable = ctx.targetable > 0 || (urgent && ctx.losing);
          break;
        case 'strength_buff':
        case 'berserk':
        case 'random_gadget':
          usable = ctx.enemiesInFight > 0;
          break;
        case 'toxic_area':
        case 'flood_area':
        case 'shockwave_area':
          usable = ctx.enemiesInZone > 0;
          break;
        // same rules everyone follows: stealth only when ambushed or forced; crafting mid-fight only if gear is missing or forced
        case 'invisibility':
          usable = ctx.ambushed || ctx.forced;
          break;
        case 'craft_item':
          usable = ctx.missingGear || ctx.forced;
          break;
        default:
          usable = false;
      }
    }
    if (usable && ctx.mode === 'fight') {
      const dmg = avgSingleTargetDamage(id);
      if (dmg > 0 && ctx.targetable > 0 && ctx.weakestTargetHp <= dmg) bonuses.push(['finisher', P.finisherBonus]);
      if ((effect === 'vehicle' || effect === 'grapple' || effect === 'invisibility') && urgent && ctx.losing) bonuses.push(['escape', P.escapeBonus]);
      if ((effect === 'invisibility' || effect === 'vehicle') && ctx.ambushed) bonuses.push(['ambushed', P.ambushedBonus]);
      if (effect === 'toxic_area' || effect === 'flood_area' || effect === 'shockwave_area') {
        const crowd = P.areaPerExtraEnemy * Math.max(0, ctx.enemiesInZone - 1);
        if (crowd > 0) bonuses.push(['area', crowd]);
        extra -= P.areaAllyPenalty * ctx.alliesInZone;
        if (ctx.invisibleEnemies > 0) bonuses.push(['tracking', P.trackingBonus]);
      }
      if (effect === 'flood_area' && ctx.terrain.includes('water')) bonuses.push(['water', P.waterBonus]);
      if (effect === 'sniper' && ctx.terrain.includes('high-ground')) bonuses.push(['highGround', P.highGroundBonus]);
      if ((effect === 'strength_buff' || effect === 'berserk') && ctx.hpRatio >= P.buffHealthyAt) bonuses.push(['buff', P.buffHealthyBonus]);
    }
    if (usable && effect === 'craft_item' && ctx.missingGear) bonuses.push(['craft', P.craftMissingBonus]);
    if (effect === 'ranged_attack') extra -= P.crampCost * BALANCE.skills.liverpool.crampChance;
    // Vecna Shot: Tahto rolls his own d20 too, so his own natural 1 (and the double 1) defeats him
    if (effect === 'd20_duel') {
      const o = vecnaOdds();
      extra -= P.vecnaSelfDefeatCost * (o.self_nat1 + o.both_nat1);
    }
    const bonusSum = bonuses.reduce((s, [, v]) => s + v, 0);
    const top = bonuses.reduce<[NerdReason, number] | null>((m, b) => (!m || b[1] > m[1] ? b : m), null);
    return {
      skill: id,
      usable,
      score: Math.round((skillEV(id) + bonusSum + extra) * 100) / 100,
      reason: top ? top[0] : 'bestValue',
    };
  });
}

/** The highest-scoring usable option; ties keep draw order. Null if nothing drawn is usable right now. */
export function nerdPick(drawn: readonly string[], ctx: NerdContext): NerdOption | null {
  let best: NerdOption | null = null;
  for (const o of nerdOptions(drawn, ctx)) if (o.usable && (!best || o.score > best.score)) best = o;
  return best;
}
