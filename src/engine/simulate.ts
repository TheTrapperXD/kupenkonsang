import { BALANCE } from './config';
import { CHARACTER_BY_ID, SKILLS } from './data/characters';
import { ITEMS, ROBLOX_POOL, SUPPLY_DROP_POOL, item, itemValue } from './data/items';
import { getMap } from './data/maps';
import { Rng } from './rng';
import { AREA_EFFECTS, OFFENSIVE_EFFECTS, nerdOptions, pickUpTo, skillEV, vecnaResolve, type NerdContext, type NerdOption } from './skills';
import { traits, type Traits } from './traits';
import type {
  Beat,
  GameLog,
  ItemKind,
  MapDef,
  PhaseKind,
  PhaseLog,
  Roll,
  RollArgs,
  Scenario,
  ScenarioType,
  SkillDef,
  StatusKind,
  WhyPart,
  Tribute,
  ZoneDef,
} from './types';

/**
 * Version of the deployed game engine. It's part of every game id and every game link (`v=`), so saved games and
 * shared links from another version are flagged: replaying them on this engine plays out differently.
 *
 * RULE: do NOT bump this during development. Bump it at most once per deploy, and only if engine behaviour changed
 * since the last deployed version. Before each deploy run `npm run release:check`: it compares the engine against
 * engine-fingerprint.json and tells you whether to bump (see README, "Engine version and releases").
 * v1 = the first deployed release.
 */
export const ENGINE_VERSION = 1;

interface SimulateInput {
  seed: string;
  mapId: string;
  roster: string[];
  /** optional MBTI per character id (defaults to the character data, which is null for now) */
  mbti?: Record<string, string | null>;
}

const B = BALANCE;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 1000) / 1000;

type Side = Tribute[];

interface Combat {
  sides: [Side, Side];
  out: Set<string>; // fled tributes
  ambusher: 0 | 1 | null;
}

/** Run a whole game. Pure & deterministic: same seed + roster + map = identical log. */
export function simulate(input: SimulateInput): GameLog {
  return new Game(input).run();
}

class Game {
  private rng: Rng;
  private map: MapDef;
  private zones: Record<string, ZoneDef>;
  private tributes: Tribute[];
  private byId: Record<string, Tribute>;
  private traitsOf: Record<string, Traits>;
  private roster: string[];
  private phaseIndex = 0;
  private cycle = 0;
  private kind: PhaseKind = 'day';
  private closed = new Set<string>();
  private flooded = new Set<string>();
  private supply: Record<string, string> = {};
  private allianceCounter = 0;
  private scenarioCounter = 0;
  private phases: PhaseLog[] = [];
  private placements: string[] = [];
  private showdown = false;
  private showdownPhases = 0;
  private cur: Scenario | null = null;
  private hpBefore = new Map<string, number>();
  private acted = new Set<string>();
  private phaseDefeated: string[] = [];

  constructor(private input: SimulateInput) {
    this.rng = new Rng(`${input.seed}|${input.mapId}|${input.roster.join(',')}`);
    this.map = getMap(input.mapId);
    this.zones = Object.fromEntries(this.map.zones.map((z) => [z.id, z]));
    this.roster = [...input.roster];
    this.tributes = this.roster.map((id) => {
      const c = CHARACTER_BY_ID[id];
      if (!c) throw new Error(`Unknown character ${id}`);
      return {
        id,
        name: c.name,
        hp: B.base.hp,
        maxHp: B.base.hp,
        zone: this.map.startZone,
        alive: true,
        items: [],
        allianceId: null,
        skillUsedCycle: 0,
        copiedSkill: null,
        drafted: [],
        skillLockedCycle: 0,
        kills: 0,
        statuses: [],
      };
    });
    this.byId = Object.fromEntries(this.tributes.map((t) => [t.id, t]));
    this.traitsOf = Object.fromEntries(
      this.roster.map((id) => [id, traits(input.mbti?.[id] ?? CHARACTER_BY_ID[id].mbti)]),
    );
  }

  // ------------------------------------------------------------------ main loop

  run(): GameLog {
    if (this.tributes.length < 2) throw new Error('Need at least 2 tributes');
    let guard = 0;
    while (this.alive().length > 1 && guard++ < 500) {
      this.runPhase();
      this.phaseIndex++;
      this.kind = this.kind === 'day' ? 'night' : 'day';
    }
    const winner = this.alive()[0];
    return {
      version: ENGINE_VERSION,
      seed: this.input.seed,
      mapId: this.input.mapId,
      roster: this.roster,
      phases: this.phases,
      result: {
        winner: winner.id,
        cycles: this.cycle,
        phases: this.phases.length,
        kills: Object.fromEntries(this.tributes.map((t) => [t.id, t.kills])),
        placements: [...this.placements, winner.id],
      },
    };
  }

  private runPhase() {
    if (this.kind === 'day') this.cycle++;
    const title = `${this.kind === 'day' ? 'Day' : 'Night'} ${this.cycle}`;
    const events: Scenario[] = [];
    const scenarios: Scenario[] = [];
    this.acted.clear();
    this.flooded.clear();
    this.phaseDefeated = [];

    // --- Gamemaker events ---
    if (!this.showdown && this.cycle > B.maxCycles) events.push(this.startShowdown());
    if (this.showdown) this.showdownPhases++;

    if (this.showdown && this.showdownPhases > B.showdownMaxPhases) {
      events.push(this.gamemakersEnd());
    } else {
      if (this.kind === 'day') events.push(...this.crampEvents(), ...this.draftPhase());
      const dissolve = this.maybeDissolveAlliances();
      if (dissolve) events.push(dissolve);
      if (!this.showdown) {
        const closing = this.maybeCloseZone();
        if (closing) events.push(closing);
        const drop = this.maybeSupplyDrop();
        if (drop) events.push(drop);
        events.push(...this.hazards());
      }

      // --- Movement ---
      if (!this.showdown && this.alive().length > 1) this.movement();

      // --- Encounters per zone ---
      for (const zone of this.map.zones) {
        if (this.alive().length <= 1) break;
        scenarios.push(...this.zoneEncounters(zone));
      }
    }

    this.phases.push({
      index: this.phaseIndex,
      cycle: this.cycle,
      kind: this.kind,
      title,
      events,
      scenarios,
      defeated: [...this.phaseDefeated],
      positions: Object.fromEntries(this.tributes.map((t) => [t.id, t.zone])),
      hp: Object.fromEntries(this.tributes.map((t) => [t.id, t.hp])),
      alive: this.alive().map((t) => t.id),
      closedZones: [...this.closed],
    });
  }

  // ------------------------------------------------------------------ helpers

  private alive(): Tribute[] {
    return this.tributes.filter((t) => t.alive);
  }

  /** Share of the roster already defeated: 0 at the start, approaching 1 near the end. Drives late-game pacing. */
  private pressure(): number {
    return 1 - this.alive().length / this.tributes.length;
  }

  private tr(t: Tribute): Traits {
    return this.traitsOf[t.id];
  }

  private openZones(): ZoneDef[] {
    return this.map.zones.filter((z) => !this.closed.has(z.id));
  }

  private openNeighbors(zoneId: string): string[] {
    return this.zones[zoneId].adjacent.filter((z) => !this.closed.has(z));
  }

  private distancesFrom(start: string): Record<string, number> {
    const dist: Record<string, number> = { [start]: 0 };
    const q = [start];
    while (q.length) {
      const z = q.shift()!;
      for (const n of this.zones[z].adjacent) {
        if (this.closed.has(n) || dist[n] !== undefined) continue;
        dist[n] = dist[z] + 1;
        q.push(n);
      }
    }
    return dist;
  }

  private terrainMod(zoneId: string, key: 'ambush' | 'hit' | 'vehicle' | 'area' | 'ranged'): number {
    const z = this.zones[zoneId];
    if (key === 'area') return z.terrain.reduce((m, t) => m * B.terrain[t].area, 1);
    return z.terrain.reduce((s, t) => s + B.terrain[t][key], 0);
  }

  private has(t: Tribute, kind: StatusKind): boolean {
    return t.statuses.some((s) => s.kind === kind && s.untilPhase >= this.phaseIndex && (s.rounds === undefined || s.rounds > 0));
  }

  private addStatus(t: Tribute, kind: StatusKind, rounds?: number) {
    t.statuses = t.statuses.filter((s) => s.untilPhase >= this.phaseIndex && s.kind !== kind);
    t.statuses.push({ kind, untilPhase: this.phaseIndex, rounds });
  }

  private skillOf(t: Tribute): SkillDef {
    const own = CHARACTER_BY_ID[t.id].skill;
    if (own.effect === 'copy_skill') return t.copiedSkill ? SKILLS[t.copiedSkill] : own;
    return own;
  }

  private isNerd(t: Tribute): boolean {
    return CHARACTER_BY_ID[t.id].skill.effect === 'copy_skill';
  }

  private canUseSkill(t: Tribute): boolean {
    if (!t.alive || t.skillUsedCycle === this.cycle) return false;
    if (this.cycle <= t.skillLockedCycle) return false; // cramp lockout
    return this.isNerd(t) ? t.drafted.length > 0 : true;
  }

  private weapon(t: Tribute) {
    const id = t.items.find((i) => ITEMS[i].kind === 'weapon');
    return id ? ITEMS[id] : undefined;
  }

  private armor(t: Tribute) {
    const id = t.items.find((i) => ITEMS[i].kind === 'armor');
    return id ? ITEMS[id] : undefined;
  }

  /** Adds an item if there is room or it beats the worst item of that kind. */
  private addItem(t: Tribute, id: string): boolean {
    const kind = item(id).kind;
    const cap = kind === 'survival' ? 2 : 1;
    const same = t.items.filter((i) => ITEMS[i].kind === kind);
    if (same.length < cap) {
      t.items.push(id);
      return true;
    }
    const worst = same.reduce((a, b) => (itemValue(a) <= itemValue(b) ? a : b));
    if (itemValue(id) > itemValue(worst)) {
      t.items[t.items.indexOf(worst)] = id;
      return true;
    }
    return false;
  }

  private wantsItem(t: Tribute, id: string): boolean {
    const kind = item(id).kind;
    const cap = kind === 'survival' ? 2 : 1;
    const same = t.items.filter((i) => ITEMS[i].kind === kind);
    return same.length < cap || same.some((s) => itemValue(s) < itemValue(id));
  }

  // ------------------------------------------------------------------ scenarios & rolls

  private begin(type: ScenarioType, zone: string | null, participants: Tribute[]): Scenario {
    const s: Scenario = {
      id: `p${this.phaseIndex}-s${this.scenarioCounter++}`,
      type,
      zone,
      participants: participants.map((p) => p.id),
      bystanders: [],
      beats: [],
      rolls: [],
      defeated: [],
      hp: [],
    };
    this.hpBefore = new Map(participants.map((p) => [p.id, p.hp]));
    this.cur = s;
    for (const p of participants) this.acted.add(p.id);
    return s;
  }

  private addBystander(t: Tribute) {
    const s = this.cur!;
    if (s.participants.includes(t.id) || s.bystanders.includes(t.id)) return;
    s.bystanders.push(t.id);
    this.hpBefore.set(t.id, t.hp);
  }

  private end(s: Scenario): Scenario {
    s.hp = [...this.hpBefore.entries()].map(([id, before]) => ({ id, before, after: this.byId[id].hp }));
    this.cur = null;
    return s;
  }

  private beat(b: Beat) {
    this.cur?.beats.push(b);
  }

  private record(roll: Roll) {
    this.cur?.rolls.push(roll);
  }

  /** A recorded probability roll. */
  private chance(key: string, args: RollArgs | undefined, p: number, why?: WhyPart[]): boolean {
    const pp = clamp(p, 0, 1);
    const r = this.rng.float();
    const ok = r < pp;
    this.record({ key, args, p: r2(pp), roll: r2(r), ok, why });
    return ok;
  }

  /** A recorded integer range roll. */
  private range(key: string, args: RollArgs | undefined, range: readonly [number, number], why?: WhyPart[]): number {
    const v = this.rng.int(range[0], range[1]);
    this.record({ key, args, roll: v, range: [range[0], range[1]], why });
    return v;
  }

  // ------------------------------------------------------------------ damage & defeat

  private dealDamage(t: Tribute, amount: number, by: Tribute | null, cause: string) {
    if (!t.alive || amount <= 0) return;
    t.hp -= amount;
    if (t.hp > 0) return;
    if (this.alive().length === 1) {
      // Never let the arena end with zero victors.
      t.hp = 1;
      this.beat({ t: 'survive', who: t.id });
      return;
    }
    t.hp = 0;
    t.alive = false;
    t.defeatedAtPhase = this.phaseIndex;
    t.defeatedBy = by && by.id !== t.id ? by.id : null;
    if (by && by.id !== t.id) by.kills++;
    this.placements.push(t.id);
    this.phaseDefeated.push(t.id);
    this.cur?.defeated.push(t.id);
    this.beat({ t: 'defeat', victim: t.id, by: t.defeatedBy, cause });
    this.leaveAlliance(t);
    // Victor claims the best item from the fallen.
    if (by && by.alive && by.id !== t.id && B.combat.lootTheFallen) {
      const best = [...t.items].sort((a, b) => itemValue(b) - itemValue(a)).find((i) => this.wantsItem(by, i));
      if (best && this.addItem(by, best)) this.beat({ t: 'loot', who: by.id, item: best, from: t.id });
    }
    t.items = [];
  }

  private leaveAlliance(t: Tribute) {
    const a = t.allianceId;
    if (!a) return;
    t.allianceId = null;
    const rest = this.alive().filter((x) => x.allianceId === a);
    if (rest.length === 1) rest[0].allianceId = null;
  }

  private heal(t: Tribute, amount: number, source: string) {
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (t.hp > before) this.beat({ t: 'heal', who: t.id, amount: t.hp - before, source });
  }

  private useSurvivalItems(t: Tribute) {
    while (t.alive && t.hp / t.maxHp < B.rest.useSurvivalBelow) {
      const id = t.items.find((i) => ITEMS[i].kind === 'survival');
      if (!id) return;
      t.items.splice(t.items.indexOf(id), 1);
      this.heal(t, ITEMS[id].heal ?? 0, id);
    }
  }

  // ------------------------------------------------------------------ gamemaker events

  /** Day start: anyone whose skill is locked by a cramp this cycle gets a short "still cramping" event. */
  private crampEvents(): Scenario[] {
    const out: Scenario[] = [];
    for (const t of this.alive()) {
      if (t.skillLockedCycle !== this.cycle) continue;
      const s = this.begin('cramp', t.zone, [t]);
      this.beat({ t: 'crampRest', who: t.id, skill: 'liverpool' });
      this.acted.delete(t.id);
      out.push(this.end(s));
    }
    return out;
  }

  /** What Tahto sees right now (fight or solo). Deterministic: no randomness. */
  private nerdContext(t: Tribute, c: Combat | null): NerdContext {
    const missingGear = !this.weapon(t) || !this.armor(t);
    if (!c) {
      return {
        mode: 'solo', hpRatio: t.hp / t.maxHp, losing: false, ambushed: false, forced: this.kind === 'night' || this.showdown, targetable: 0, enemiesInFight: 0,
        enemiesInZone: 0, alliesInZone: 0, weakestTargetHp: Infinity, invisibleEnemies: 0, terrain: this.zones[t.zone].terrain, missingGear,
      };
    }
    const enemies = this.enemies(c, t);
    const visible = enemies.filter((e) => this.targetable(t, e));
    const mySide = this.liveSide(c, this.sideOf(c, t));
    const others = this.alive().filter((o) => o.zone === t.zone && o.id !== t.id);
    const allies = others.filter((o) => mySide.includes(o) || (!!t.allianceId && o.allianceId === t.allianceId));
    return {
      mode: 'fight',
      hpRatio: t.hp / t.maxHp,
      losing: this.sideHp(mySide) < this.sideHp(enemies),
      ambushed: c.ambusher !== null && c.ambusher !== this.sideOf(c, t),
      forced: this.kind === 'night' || this.showdown || t.hp / t.maxHp < B.skillUse.urgentHp,
      targetable: visible.length,
      enemiesInFight: enemies.length,
      enemiesInZone: others.length - allies.length,
      alliesInZone: allies.length,
      weakestTargetHp: visible.length ? Math.min(...visible.map((e) => e.hp)) : Infinity,
      invisibleEnemies: enemies.length - visible.length,
      terrain: this.zones[t.zone].terrain,
      missingGear,
    };
  }

  /** Commit Tahto's pick: log the scores and reason in "Show the math" and in the story. */
  private commitNerdPick(t: Tribute, pick: NerdOption, options: NerdOption[]) {
    t.copiedSkill = pick.skill;
    this.record({
      key: 'nerdPick',
      args: { who: t.id, skill: pick.skill, options: t.drafted.join(',') },
      roll: pick.score,
      why: [{ k: 'nerdReason', s: pick.reason }, ...options.map((o) => ({ k: 'nerdScore', s: o.skill, v: o.usable ? o.score : undefined }))],
    });
    this.beat({ t: 'nerdPick', who: t.id, picked: pick.skill, reason: pick.reason, drawn: [...t.drafted] });
  }

  private draftPhase(): Scenario[] {
    const out: Scenario[] = [];
    // Nerd Shot draws from EVERY other skill (14), whether or not its owner is in this match. Nerd Shot itself is
    // excluded (copying it would do nothing). Fixed order (SKILLS key order) + the seeded RNG keep games deterministic.
    const pool = Object.values(SKILLS)
      .filter((sk) => sk.effect !== 'copy_skill')
      .map((sk) => sk.id);
    for (const t of this.alive()) {
      if (!this.isNerd(t)) continue;
      t.copiedSkill = null;
      t.drafted = [];
      if (this.cycle <= t.skillLockedCycle) continue; // cramped: no skill this cycle, so no draft
      const s = this.begin('draft', t.zone, [t]);
      const n = Math.min(B.skills.nerd.draws, pool.length);
      const drawn = this.rng.sample(pool, n);
      drawn.forEach((sid, i) =>
        this.record({ key: 'draw', args: { n: i + 1, skill: sid }, roll: r2(skillEV(sid)), why: [{ k: 'evHeuristic' }] }),
      );
      // Held until the moment of use; picked then by nerdOptions() for the actual scenario.
      t.drafted = drawn;
      if (drawn.length) this.beat({ t: 'draft', who: t.id, drawn });
      this.acted.delete(t.id);
      out.push(this.end(s));
    }
    return out;
  }

  private maybeDissolveAlliances(): Scenario | null {
    const alive = this.alive();
    const allied = alive.filter((t) => t.allianceId);
    if (!allied.length) return null;
    const allSame = alive.every((t) => t.allianceId && t.allianceId === alive[0].allianceId);
    if (alive.length > B.encounters.dissolveAtAlive && !allSame && !this.showdown) return null;
    const s = this.begin('gamemaker', null, []);
    for (const t of allied) t.allianceId = null;
    this.beat({ t: 'dissolve', members: allied.map((t) => t.id) });
    return this.end(s);
  }

  private maybeCloseZone(): Scenario | null {
    if (this.cycle < B.zoneClosing.startCycle) return null;
    if (this.kind === 'night' && this.cycle < B.zoneClosing.nightlyFromCycle) return null;
    const open = this.openZones();
    if (open.length <= 1) return null;
    const dist = this.distancesFrom(this.map.startZone);
    const candidates = open.filter((z) => {
      if (z.id === this.map.startZone) return false;
      // keep the remaining open graph connected
      this.closed.add(z.id);
      const d = this.distancesFrom(this.map.startZone);
      const ok = open.every((o) => o.id === z.id || d[o.id] !== undefined);
      this.closed.delete(z.id);
      return ok;
    });
    if (!candidates.length) return null;
    const maxD = Math.max(...candidates.map((z) => dist[z.id] ?? 0));
    const far = candidates.filter((z) => (dist[z.id] ?? 0) === maxD);
    const zone = this.rng.pick(far);
    this.closed.add(zone.id);
    delete this.supply[zone.id];
    const inside = this.alive().filter((t) => t.zone === zone.id);
    const s = this.begin('zone_closed', zone.id, []);
    const d2 = this.distancesFrom(this.map.startZone);
    for (const t of inside) {
      const nb = this.openNeighbors(zone.id).sort((a, b) => (d2[a] ?? 99) - (d2[b] ?? 99));
      t.zone = nb[0] ?? this.map.startZone;
    }
    this.beat({ t: 'zone_closed', zone: zone.id, moved: inside.map((t) => t.id) });
    return this.end(s);
  }

  private maybeSupplyDrop(): Scenario | null {
    const r = this.rng.float();
    if (r >= B.loot.supplyDropChance) return null;
    const open = this.openZones().filter((z) => !this.supply[z.id]);
    if (!open.length) return null;
    const zone = this.rng.pick(open);
    const it = this.rng.pick(SUPPLY_DROP_POOL);
    this.supply[zone.id] = it;
    const s = this.begin('supply', zone.id, []);
    this.record({ key: 'supplyDrop', p: B.loot.supplyDropChance, roll: r2(r), ok: true });
    this.beat({ t: 'supply', zone: zone.id, item: it });
    return this.end(s);
  }

  private hazards(): Scenario[] {
    const out: Scenario[] = [];
    for (const zone of this.openZones()) {
      const inside = this.alive().filter((t) => t.zone === zone.id);
      if (!inside.length) continue;
      for (const h of zone.hazards) {
        const p = h.chance * zone.modifiers[this.kind].hazard * B.hazards.chanceMult;
        const r = this.rng.float();
        if (r >= p) continue;
        const s = this.begin('hazard', zone.id, inside);
        this.record({
          key: 'hazardStrikes',
          args: { hazard: h.name },
          p: r2(p),
          roll: r2(r),
          ok: true,
          why: [{ k: 'base', v: h.chance }, { k: 'phaseMult', v: zone.modifiers[this.kind].hazard, s: this.kind }],
        });
        const hit: string[] = [];
        const dodged: string[] = [];
        for (const t of inside) {
          if (!t.alive) continue;
          if (this.chance('evades', { who: t.id }, B.hazards.saveChance)) {
            dodged.push(t.id);
          } else {
            hit.push(t.id);
            const dmg = this.range('hazardDamage', { hazard: h.name, target: t.id }, h.damage);
            this.beat({ t: 'hit', who: '', target: t.id, dmg, via: h.name });
            this.dealDamage(t, dmg, null, h.name);
          }
        }
        // hazard beat goes first for readability
        this.cur!.beats.unshift({ t: 'hazard', name: h.name, hit, dodged });
        for (const t of inside) this.acted.delete(t.id);
        out.push(this.end(s));
        break; // at most one hazard per zone per phase
      }
    }
    return out;
  }

  private startShowdown(): Scenario {
    this.showdown = true;
    const s = this.begin('gamemaker', this.map.startZone, []);
    for (const z of this.map.zones) if (z.id !== this.map.startZone) this.closed.add(z.id);
    this.supply = {};
    for (const t of this.alive()) {
      t.zone = this.map.startZone;
      t.allianceId = null;
    }
    this.beat({ t: 'showdown' });
    return this.end(s);
  }

  private gamemakersEnd(): Scenario {
    const s = this.begin('gamemaker', this.map.startZone, this.alive());
    const ordered = [...this.alive()].sort((a, b) => b.hp - a.hp || this.roster.indexOf(a.id) - this.roster.indexOf(b.id));
    for (const t of ordered.slice(1).reverse()) this.dealDamage(t, t.hp, null, 'the Gamemakers');
    return this.end(s);
  }

  // ------------------------------------------------------------------ movement

  private movement() {
    const alive = this.alive();
    const occupancy: Record<string, number> = {};
    for (const t of alive) occupancy[t.zone] = (occupancy[t.zone] ?? 0) + 1;
    const dist = this.distancesFrom(this.map.startZone);
    const M = B.movement;
    const units = this.unitsOf(alive);
    const pressure = this.pressure();
    for (const unit of units) {
      const leader = unit[0];
      const tr = this.tr(leader);
      const hpR = unit.reduce((s, t) => s + t.hp / t.maxHp, 0) / unit.length;
      const here = leader.zone;
      const options = [...(this.closed.has(here) ? [] : [here]), ...this.openNeighbors(here)];
      if (!options.length) continue;
      let best = options[0];
      let bestScore = -Infinity;
      for (const z of options) {
        const others = (occupancy[z] ?? 0) - (z === here ? unit.length : 0);
        let score = z === here ? M.stayBias : 0;
        // E/I flavour only: E likes lively landmarks, I likes cover. Crowd size is NOT part of it.
        const temperament = (tr.social - 0.5) * 2; // +1 E, -1 I, 0 neutral
        const terrain = this.zones[z].terrain;
        if (temperament > 0 && terrain.some((x) => x === 'open' || x === 'urban')) score += M.temperamentWeight * temperament;
        if (temperament < 0 && terrain.some((x) => x === 'dense' || x === 'forest' || x === 'indoor' || x === 'underground'))
          score -= M.temperamentWeight * temperament;
        if (hpR > 0.7) score += others * M.huntWeight * (1 + pressure * M.pressureHunt);
        if (hpR < 0.5) score -= others * M.hideWhenHurtWeight;
        score += this.zones[z].lootTier * M.lootTierWeight * (0.5 + tr.risk) * (this.cycle <= 1 ? 1 : 0.5);
        if (this.supply[z]) score += M.supplyDropWeight * (0.5 + tr.risk);
        const closer = (dist[here] ?? 0) - (dist[z] ?? 0);
        if (alive.length <= M.convergeAtAlive) score += M.convergeWeight * closer;
        score += M.pressureConverge * pressure * closer;
        score += this.rng.float() * M.noise * (1.5 - tr.plan);
        if (score > bestScore) {
          bestScore = score;
          best = z;
        }
      }
      if (best !== here) {
        occupancy[here]--;
        occupancy[best] = (occupancy[best] ?? 0) + unit.length;
        for (const t of unit) t.zone = best;
      }
    }
  }

  /** Group tributes into units: allies in the same zone travel together. */
  private unitsOf(list: Tribute[]): Tribute[][] {
    const units: Tribute[][] = [];
    const seen = new Set<string>();
    for (const t of list) {
      if (seen.has(t.id)) continue;
      const unit = t.allianceId ? list.filter((o) => o.allianceId === t.allianceId && o.zone === t.zone) : [t];
      unit.forEach((u) => seen.add(u.id));
      units.push(unit);
    }
    return units;
  }

  // ------------------------------------------------------------------ encounters

  private zoneEncounters(zone: ZoneDef): Scenario[] {
    const out: Scenario[] = [];
    const present = this.alive().filter((t) => t.zone === zone.id && !this.acted.has(t.id));
    if (!present.length) return out;
    let units = this.unitsOf(present);

    // Betrayals inside alliances
    if (!this.showdown) {
      const late = this.alive().length <= 5;
      const next: Tribute[][] = [];
      for (const unit of units) {
        if (unit.length < 2) {
          next.push(unit);
          continue;
        }
        let betrayed = false;
        for (const m of unit) {
          const tr = this.tr(m);
          const p =
            B.encounters.betrayBase +
            (tr.loyalty < 0.5 ? B.encounters.betrayThinkerBonus : 0) -
            (tr.loyalty > 0.5 ? B.encounters.betrayBase / 2 : 0) +
            (late ? B.encounters.betrayLateBonus : 0);
          const r = this.rng.float();
          if (r >= p) continue;
          const target = this.rng.pick(unit.filter((u) => u.id !== m.id));
          const s = this.begin('betrayal', zone.id, [m, target]);
          this.record({ key: 'betray', args: { who: m.id }, p: r2(p), roll: r2(r), ok: true });
          this.beat({ t: 'betray', who: m.id, target: target.id });
          this.leaveAlliance(m);
          this.resolveCombat([m], [target], 0);
          out.push(this.end(s));
          const rest = unit.filter((u) => u.id !== m.id && u.id !== target.id);
          if (rest.length) next.push(rest);
          betrayed = true;
          break;
        }
        if (!betrayed) next.push(unit);
      }
      units = next;
    }

    units = this.rng.shuffle(units);
    while (units.length) {
      const u = units.shift()!.filter((t) => t.alive && t.zone === zone.id);
      if (!u.length) continue;
      units = units.map((x) => x.filter((t) => t.alive && t.zone === zone.id)).filter((x) => x.length);
      if (!units.length || (!this.showdown && this.rng.chance(B.encounters.soloWhenCrowded * (1 - this.pressure() * B.encounters.pressureSoloDrop)))) {
        out.push(this.solo(zone, u));
      } else {
        const v = units.shift()!;
        out.push(this.interact(zone, u, v));
      }
    }
    return out;
  }

  private solo(zone: ZoneDef, unit: Tribute[]): Scenario {
    const s = this.begin('loot', zone.id, unit);
    // Crafting (Max's Roblox Shot, or Tahto copying it)
    for (const t of unit) {
      if (!this.canUseSkill(t)) continue;
      if (this.isNerd(t)) {
        // Solo, only crafting is possible; like everyone else he crafts if gear is missing, or at Night (last chance).
        const options = nerdOptions(t.drafted, this.nerdContext(t, null));
        const pick = options.find((o) => o.usable) ?? null;
        if (pick && (this.nerdContext(t, null).missingGear || this.kind === 'night')) {
          this.commitNerdPick(t, pick, options);
          this.useCraft(t, zone);
        }
      } else if (this.skillOf(t).effect === 'craft_item') this.useCraft(t, zone);
    }
    // Supply drop
    const drop = this.supply[zone.id];
    if (drop) {
      const taker = unit.find((t) => this.wantsItem(t, drop)) ?? unit[0];
      if (this.addItem(taker, drop)) {
        delete this.supply[zone.id];
        this.beat({ t: 'loot', who: taker.id, item: drop, from: 'supply' });
      }
    }
    if (this.chance('soloEvent', undefined, B.loot.soloEventChance)) {
      s.type = 'solo';
      const ev = this.rng.pick(['rest', 'rest', 'mishap', 'nothing'] as const);
      for (const t of unit) {
        if (ev === 'rest') this.heal(t, this.range('rest', { who: t.id }, B.rest.heal), 'rest');
        else if (ev === 'mishap') {
          if (!this.chance('avoidMishap', { who: t.id }, B.hazards.saveChance)) {
            const dmg = this.range('mishapDamage', { target: t.id }, B.hazards.soloEventDamage);
            this.beat({ t: 'hit', who: '', target: t.id, dmg, via: 'mishap' });
            this.dealDamage(t, dmg, null, 'an accident');
          } else this.beat({ t: 'nothing', who: t.id });
        } else this.beat({ t: 'nothing', who: t.id });
      }
    } else {
      for (const t of unit) {
        if (this.chance('finds', { who: t.id }, B.loot.findChance)) {
          const it = this.rng.weighted(zone.loot.map((l) => ({ value: l.item, weight: l.weight })));
          if (this.addItem(t, it)) this.beat({ t: 'loot', who: t.id, item: it });
          else this.beat({ t: 'nothing', who: t.id });
        } else this.beat({ t: 'nothing', who: t.id });
      }
    }
    for (const t of unit) this.useSurvivalItems(t);
    return this.end(s);
  }

  private useCraft(t: Tribute, zone: ZoneDef) {
    t.skillUsedCycle = this.cycle;
    const kind: ItemKind = !this.weapon(t) ? 'weapon' : !this.armor(t) ? 'armor' : 'survival';
    const it = ROBLOX_POOL[zone.lootTier][kind];
    this.record({ key: 'craft', args: { who: t.id, tier: zone.lootTier, kind }, roll: zone.lootTier, why: [{ k: 'craftRule' }] });
    const ok = this.addItem(t, it);
    this.beat({ t: 'skill', who: t.id, skill: this.skillOf(t).id, outcome: ok ? 'crafted' : 'crafted_spare', detail: it });
  }

  private interact(zone: ZoneDef, u: Tribute[], v: Tribute[]): Scenario {
    const E = B.encounters;
    const s = this.begin('fight', zone.id, [...u, ...v]);
    const late = this.showdown || this.alive().length <= E.dissolveAtAlive;
    const hpR = (side: Tribute[]) => side.reduce((a, t) => a + t.hp / t.maxHp, 0) / side.length;

    if (!late) {
      if (u.length + v.length <= E.maxAllianceSize) {
        const allyMult = 1 - this.pressure() * E.pressureAllianceDrop;
        const p = E.allianceBase * allyMult;
        if (this.chance('alliance', undefined, p, [{ k: 'base', v: E.allianceBase }, ...(allyMult < 1 ? [{ k: 'pressure', v: allyMult }] : [])])) {
          s.type = 'alliance';
          const id = u[0].allianceId ?? v[0].allianceId ?? `a${++this.allianceCounter}`;
          for (const t of [...u, ...v]) t.allianceId = id;
          this.beat({ t: 'ally', members: [...u, ...v].map((t) => t.id) });
          return this.end(s);
        }
      }
      const hurt = hpR(u) < 0.5 && hpR(v) < 0.5 ? 0.15 : 0;
      const pressureMult = 1 - this.pressure() * E.pressureAvoidDrop;
      const pAvoid = (E.avoidBase + hurt) * pressureMult;
      if (
        this.chance('avoid', undefined, pAvoid, [
          { k: 'base', v: E.avoidBase },
          ...(hurt ? [{ k: 'bothHurt', v: hurt }] : []),
          ...(pressureMult < 1 ? [{ k: 'pressure', v: pressureMult }] : []),
        ])
      ) {
        s.type = 'avoid';
        this.beat({ t: 'avoid', a: u.map((t) => t.id), b: v.map((t) => t.id) });
        return this.end(s);
      }
    }

    const base = this.kind === 'night' ? E.ambushNight : E.ambushDay;
    const zm = zone.modifiers[this.kind].ambush;
    const tm = this.terrainMod(zone.id, 'ambush');
    let ambusher: 0 | 1 | null = null;
    if (this.chance('ambush', undefined, base + zm + tm, [{ k: 'phaseBase', v: base, s: this.kind }, { k: 'zone', v: zm }, { k: 'terrain', v: tm }])) {
      ambusher = this.chance('firstStrike', undefined, 0.5) ? 0 : 1;
      s.type = 'ambush';
    }
    this.resolveCombat(u, v, ambusher);
    return this.end(s);
  }

  // ------------------------------------------------------------------ combat

  private resolveCombat(a: Side, b: Side, ambusher: 0 | 1 | null) {
    const c: Combat = { sides: [a, b], out: new Set(), ambusher };
    const order =
      ambusher === 1
        ? [...this.rng.shuffle(b), ...this.rng.shuffle(a)]
        : [...this.rng.shuffle(a), ...this.rng.shuffle(b)];

    // Pre-fight: skills
    for (const t of order) {
      if (!this.inFight(c, t)) continue;
      if (this.enemies(c, t).length === 0) break;
      this.maybeUseSkill(c, t);
    }

    for (let round = 1; round <= B.combat.rounds; round++) {
      if (this.liveSide(c, 0).length === 0 || this.liveSide(c, 1).length === 0) break;
      const ambushRound = round === 1 && ambusher !== null;
      const attackers = this.rng.shuffle(
        ambushRound ? this.liveSide(c, ambusher!) : [...this.liveSide(c, 0), ...this.liveSide(c, 1)],
      );
      for (const att of attackers) {
        if (!this.inFight(c, att)) continue;
        const stun = att.statuses.find((x) => x.kind === 'stunned' && x.untilPhase >= this.phaseIndex && (x.rounds ?? 0) > 0);
        if (stun) {
          stun.rounds = (stun.rounds ?? 1) - 1;
          continue;
        }
        const swings = this.has(att, 'whiskey') ? 1 + B.skills.whiskey.extraAttacks : 1;
        for (let k = 0; k < swings && this.inFight(c, att); k++) {
          const targets = this.enemies(c, att).filter((e) => this.targetable(att, e));
          if (!targets.length) break;
          const target = this.pickTarget(att, targets);
          this.attack(att, target, ambushRound);
        }
      }
      if (round < B.combat.rounds) this.fleeCheck(c);
    }
    for (const t of [...a, ...b]) this.useSurvivalItems(t);
  }

  private inFight(c: Combat, t: Tribute) {
    return t.alive && !c.out.has(t.id);
  }

  private sideOf(c: Combat, t: Tribute): 0 | 1 {
    return c.sides[0].includes(t) ? 0 : 1;
  }

  private liveSide(c: Combat, i: 0 | 1): Tribute[] {
    return c.sides[i].filter((t) => this.inFight(c, t));
  }

  private enemies(c: Combat, t: Tribute): Tribute[] {
    return this.liveSide(c, this.sideOf(c, t) === 0 ? 1 : 0);
  }

  private sideHp(side: Tribute[]): number {
    if (!side.length) return 0;
    return side.reduce((s, t) => s + t.hp / t.maxHp, 0) / side.length;
  }

  private targetable(att: Tribute, e: Tribute): boolean {
    return !this.has(e, 'invisible') || this.has(att, 'swim');
  }

  private pickTarget(att: Tribute, list: Tribute[]): Tribute {
    if (list.length === 1) return list[0];
    if (this.rng.chance(B.combat.focusWeakest * this.tr(att).plan * 2)) {
      return list.reduce((m, t) => (t.hp < m.hp ? t : m));
    }
    return this.rng.pick(list);
  }

  private hitChance(att: Tribute, ambushRound: boolean): { p: number; why: WhyPart[] } {
    const parts: WhyPart[] = [{ k: 'base', v: B.base.hitChance }];
    let p = B.base.hitChance;
    const add = (v: number, k: string) => {
      if (!v) return;
      p += v;
      parts.push({ k, v });
    };
    add(this.weapon(att)?.hit ?? 0, 'weapon');
    add(this.terrainMod(att.zone, 'hit'), 'terrain');
    if (this.kind === 'night') add(B.combat.nightHitMod, 'night');
    if (ambushRound) add(B.combat.ambushHitBonus, 'ambush');
    if (this.has(att, 'chains')) add(B.skills.enzo.chainHitBonus, 'chains');
    if (this.has(att, 'protein')) add(B.skills.protein.hitBonus, 'protein');
    if (this.has(att, 'whiskey')) add(B.skills.whiskey.hitMod, 'whiskey');
    if (this.has(att, 'invisible')) add(B.skills.invisibility.hitBonus, 'invisible');
    if (this.has(att, 'swim')) add(B.skills.flood.userHitBonus, 'swim');
    else if (this.flooded.has(att.zone)) add(B.skills.flood.enemyHitMod, 'flooded');
    return { p: clamp(p, B.combat.minHit, B.combat.maxHit), why: parts };
  }

  private attack(att: Tribute, target: Tribute, ambushRound: boolean) {
    const { p, why } = this.hitChance(att, ambushRound);
    if (!this.chance('hit', { who: att.id, target: target.id }, p, why)) {
      this.beat({ t: 'miss', who: att.id, target: target.id });
      return;
    }
    const w = this.weapon(att);
    let dmg = this.range('baseDamage', { who: att.id }, B.base.attackDamage);
    const parts: WhyPart[] = [{ k: 'roll', v: dmg }];
    if (w?.attack) {
      const wa = this.has(att, 'whiskey') ? w.attack * B.skills.whiskey.weaponMult : w.attack;
      dmg += wa;
      parts.push({ k: 'weaponDmg', v: wa, s: w.id });
    }
    let mult = 1;
    if (this.has(att, 'protein')) mult *= B.skills.protein.damageMult;
    if (this.has(att, 'whiskey')) mult *= B.skills.whiskey.damageMult;
    if (this.has(att, 'robot_arm')) mult *= B.skills.hardware.armDamageMult;
    if (this.has(att, 'invisible')) mult *= B.skills.invisibility.attackMult;
    const critP = B.base.critChance + (this.has(att, 'invisible') ? B.skills.invisibility.critBonus : 0);
    const crit = this.chance('crit', { who: att.id }, critP);
    if (crit) mult *= B.base.critMult;
    if (mult !== 1) parts.push({ k: 'mult', v: r2(mult) });
    dmg *= mult;
    const def = (this.armor(target)?.defense ?? 0) + (this.has(target, 'robot_arm') ? B.skills.hardware.armDefense : 0);
    if (def) {
      dmg -= def;
      parts.push({ k: 'armor', v: def });
    }
    if (this.has(target, 'whiskey')) {
      dmg *= B.skills.whiskey.incomingMult;
      parts.push({ k: 'drunkTarget', v: B.skills.whiskey.incomingMult });
    }
    if (this.has(target, 'protein')) {
      dmg *= B.skills.protein.incomingMult;
      parts.push({ k: 'toughTarget', v: B.skills.protein.incomingMult });
    }
    const final = Math.max(1, Math.round(dmg));
    this.record({ key: 'damage', args: { target: target.id }, roll: final, why: parts });
    this.beat({ t: 'hit', who: att.id, target: target.id, dmg: final, crit: crit || undefined });
    this.dealDamage(target, final, att, 'attack');
  }

  private fleeCheck(c: Combat) {
    if (this.showdown) return;
    for (const i of [0, 1] as const) {
      const own = this.liveSide(c, i);
      const other = this.liveSide(c, i === 0 ? 1 : 0);
      if (!own.length || !other.length) continue;
      const ownHp = this.sideHp(own);
      if (ownHp >= B.combat.fleeHpRatio || ownHp >= this.sideHp(other)) continue;
      let p = B.combat.fleeChance;
      const parts: WhyPart[] = [{ k: 'base', v: p }];
      const fleeMult = 1 - this.pressure() * B.combat.pressureFleeDrop;
      if (other.some((e) => this.has(e, 'chains'))) {
        p -= B.skills.enzo.preventFleePenalty;
        parts.push({ k: 'chained', v: -B.skills.enzo.preventFleePenalty });
      }
      if (this.flooded.has(own[0].zone) && !own.some((t) => this.has(t, 'swim'))) {
        p += B.skills.flood.enemyFleeMod;
        parts.push({ k: 'flooded', v: B.skills.flood.enemyFleeMod });
      }
      if (own.some((t) => this.has(t, 'whiskey'))) {
        p += B.skills.whiskey.fleeMod;
        parts.push({ k: 'drunk', v: B.skills.whiskey.fleeMod });
      }
      if (fleeMult < 1) {
        p *= fleeMult;
        parts.push({ k: 'pressure', v: fleeMult });
      }
      const ok = this.chance('flee', { group: own.map((t) => t.id).join(',') }, p, parts);
      this.beat({ t: 'flee', who: own.map((t) => t.id), ok });
      if (ok) this.escape(c, own);
      return;
    }
  }

  private escape(c: Combat, who: Tribute[]) {
    const from = who[0].zone;
    const nb = this.openNeighbors(from);
    const dest = nb.length ? this.rng.pick(nb) : from;
    for (const t of who) {
      c.out.add(t.id);
      t.zone = dest;
    }
  }

  // ------------------------------------------------------------------ skills

  private maybeUseSkill(c: Combat, t: Tribute) {
    if (!this.canUseSkill(t)) return;
    let sk = this.skillOf(t);
    let nerd: { pick: NerdOption; options: NerdOption[] } | null = null;
    if (this.isNerd(t)) {
      // Tahto picks from his 3 held skills for THIS scenario (scoring rule in skills.ts, constants in config.ts).
      const options = nerdOptions(t.drafted, this.nerdContext(t, c));
      let pick: NerdOption | null = null;
      for (const o of options) if (o.usable && (!pick || o.score > pick.score)) pick = o;
      if (!pick) return;
      nerd = { pick, options };
      sk = SKILLS[pick.skill];
    }
    const tr = this.tr(t);
    const night = this.kind === 'night';
    const hpR = t.hp / t.maxHp;
    const urgent = hpR < B.skillUse.urgentHp;
    const enemies = this.enemies(c, t);
    const losing = this.sideHp(this.liveSide(c, this.sideOf(c, t))) < this.sideHp(enemies);
    const forced = night || urgent || this.showdown;
    const dayRoll = (_label: string) =>
      forced ||
      this.chance('skillNow', { who: t.id, skill: sk.id }, B.skillUse.dayChance, [
        { k: 'dayRule', v: B.skillUse.dayChance, s: String(B.skillUse.urgentHp) },
      ]);

    let want = false;
    if (OFFENSIVE_EFFECTS.has(sk.effect)) {
      if (!enemies.some((e) => this.targetable(t, e)) && sk.effect !== 'strength_buff' && sk.effect !== 'berserk' && sk.effect !== 'random_gadget') return;
      if (!forced && tr.plan > 0.5 && enemies.length === 1 && hpR > 0.7 && this.rng.chance(B.skillUse.planHoldChance)) return;
      want = dayRoll(sk.name);
    } else if (AREA_EFFECTS.has(sk.effect)) {
      const others = this.alive().filter((o) => o.zone === t.zone && o.id !== t.id);
      const mySide = this.liveSide(c, this.sideOf(c, t));
      const allies = others.filter((o) => mySide.includes(o) || (t.allianceId && o.allianceId === t.allianceId));
      const ev = others.length - allies.length - allies.length * tr.loyalty * 2;
      if (ev <= 0 && !urgent) return;
      want = dayRoll(sk.name);
    } else if (sk.effect === 'invisibility') {
      // Stealth is saved for emergencies: ambushed, hurt, or the last chance this cycle.
      want = forced || (c.ambusher !== null && c.ambusher !== this.sideOf(c, t));
    } else if (sk.effect === 'vehicle') {
      const ambushed = c.ambusher !== null && c.ambusher !== this.sideOf(c, t);
      want = ambushed || dayRoll(sk.name);
    } else if (sk.effect === 'craft_item') {
      want = !this.weapon(t) || !this.armor(t) || night;
    }
    if (!want) return;
    if (nerd) this.commitNerdPick(t, nerd.pick, nerd.options);
    this.useSkill(c, t, sk, urgent, losing);
  }

  private useSkill(c: Combat, t: Tribute, sk: SkillDef, urgent: boolean, losing: boolean) {
    const S = B.skills;
    const zone = this.zones[t.zone];
    const targets = () => this.enemies(c, t).filter((e) => this.targetable(t, e));
    const pickOne = () => {
      const list = targets();
      return list.length ? this.pickTarget(t, list) : null;
    };
    const skillBeat = (outcome: string, tg?: Tribute[], detail?: string) =>
      this.beat({ t: 'skill', who: t.id, skill: sk.id, outcome, targets: tg?.map((x) => x.id), detail });
    t.skillUsedCycle = this.cycle;

    switch (sk.effect) {
      case 'ranged_attack': {
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        const rm = this.terrainMod(t.zone, 'ranged');
        if (this.chance('skillHit', { skill: sk.id, target: tg.id }, S.liverpool.hit + rm, [{ k: 'base', v: S.liverpool.hit }, { k: 'terrain', v: rm }])) {
          const dmg = this.range('fireballDamage', undefined, S.liverpool.damage) + this.range('burn', undefined, S.liverpool.burn);
          skillBeat('hit', [tg], `${dmg}`);
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
          this.dealDamage(tg, dmg, t, sk.name);
        } else skillBeat('miss', [tg]);
        // Cramp: part of the skill, so it applies to whoever kicked (Satang, or Tahto via Nerd Shot).
        if (this.chance('cramp', { who: t.id, skill: sk.id }, S.liverpool.crampChance)) {
          t.skillLockedCycle = this.cycle + 1;
          this.beat({ t: 'cramp', who: t.id, skill: sk.id });
        }
        return;
      }
      case 'laser': {
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        if (this.chance('skillHit', { skill: sk.id, target: tg.id }, S.king.hit)) {
          if (this.chance('instantDefeat', undefined, S.king.instantDefeat)) {
            skillBeat('instant_defeat', [tg]);
            this.dealDamage(tg, tg.hp, t, sk.name);
          } else {
            const dmg = this.range('laserDamage', undefined, S.king.damage);
            skillBeat('hit', [tg], `${dmg}`);
            this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
            this.dealDamage(tg, dmg, t, sk.name);
          }
        } else skillBeat('miss', [tg]);
        return;
      }
      case 'sniper': {
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        const rm = this.terrainMod(t.zone, 'ranged');
        if (this.chance('skillHit', { skill: sk.id, target: tg.id }, S.valorant.hit + rm, [{ k: 'base', v: S.valorant.hit }, { k: 'terrain', v: rm }])) {
          const dmg = this.range('sniperDamage', undefined, S.valorant.damage);
          skillBeat('hit', [tg], `${dmg}`);
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
          this.dealDamage(tg, dmg, t, sk.name);
        } else skillBeat('miss', [tg]);
        return;
      }
      case 'grapple': {
        if (urgent && losing && !this.showdown) {
          const ok = this.chance('grappleAway', { who: t.id }, S.enzo.escapeChance);
          skillBeat(ok ? 'escape' : 'escape_failed');
          if (ok) {
            this.beat({ t: 'flee', who: [t.id], ok: true, via: sk.id });
            this.escape(c, [t]);
          }
          return;
        }
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        this.addStatus(t, 'chains');
        if (this.chance('chainsHook', { target: tg.id }, S.enzo.hit)) {
          const dmg = this.range('chainDamage', undefined, S.enzo.damage);
          skillBeat('hit', [tg], `${dmg}`);
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
          this.dealDamage(tg, dmg, t, sk.name);
        } else skillBeat('miss', [tg]);
        return;
      }
      case 'strength_buff':
        this.addStatus(t, 'protein');
        return skillBeat('activated');
      case 'berserk':
        this.addStatus(t, 'whiskey');
        return skillBeat('activated');
      case 'invisibility': {
        this.addStatus(t, 'invisible');
        if (urgent && !this.showdown) {
          const ok = this.chance('slipAway', { who: t.id }, S.invisibility.fleeChance);
          skillBeat(ok ? 'escape' : 'activated');
          if (ok) {
            this.beat({ t: 'flee', who: [t.id], ok: true, via: sk.id });
            this.escape(c, [t]);
          }
        } else skillBeat('activated');
        return;
      }
      case 'vehicle': {
        this.addStatus(t, 'car');
        const vm = this.terrainMod(t.zone, 'vehicle');
        if (urgent && losing && !this.showdown) {
          const side = this.liveSide(c, this.sideOf(c, t)).slice(0, S.car.seats);
          if (!side.includes(t)) side[side.length - 1] = t;
          const ok = this.chance('carGetaway', undefined, S.car.escapeChance + vm, [{ k: 'base', v: S.car.escapeChance }, { k: 'terrain', v: vm }]);
          skillBeat(ok ? 'escape' : 'escape_failed', side.filter((x) => x !== t));
          if (ok) {
            this.beat({ t: 'flee', who: side.map((x) => x.id), ok: true, via: sk.id });
            this.escape(c, side);
          }
          return;
        }
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        if (this.chance('carRam', { target: tg.id }, S.car.ramHit + vm, [{ k: 'base', v: S.car.ramHit }, { k: 'terrain', v: vm }])) {
          const dmg = this.range('ramDamage', undefined, S.car.ramDamage);
          skillBeat('hit', [tg], `${dmg}`);
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
          this.dealDamage(tg, dmg, t, sk.name);
        } else skillBeat('miss', [tg]);
        return;
      }
      case 'toxic_area':
      case 'flood_area':
      case 'shockwave_area': {
        const inZone = this.alive().filter((o) => o.zone === t.zone && o.id !== t.id);
        // No Shower Shot gasses at most maxTargets of them (the user is never in the pool); flood and shockwave hit everyone
        const victims = sk.effect === 'toxic_area' ? pickUpTo(this.rng, inZone, S.toxic.maxTargets) : inZone;
        const areaMult = this.terrainMod(t.zone, 'area');
        let range: readonly [number, number] = S.toxic.damage;
        let mult = areaMult;
        if (sk.effect === 'flood_area') {
          range = S.flood.damage;
          if (zone.terrain.includes('water')) mult *= S.flood.waterMult;
          this.flooded.add(t.zone);
          this.addStatus(t, 'swim');
        } else if (sk.effect === 'shockwave_area') range = S.guitar.damage;
        const mySide = c.sides[this.sideOf(c, t)];
        const alliesHit = victims.filter((v) => mySide.includes(v) || (!!t.allianceId && v.allianceId === t.allianceId));
        this.beat({ t: 'skill', who: t.id, skill: sk.id, outcome: 'area', targets: victims.map((v) => v.id), allies: alliesHit.length ? alliesHit.map((v) => v.id) : undefined });
        for (const v of victims) {
          if (!c.sides[0].includes(v) && !c.sides[1].includes(v)) this.addBystander(v);
          const base = this.range('areaDamage', { skill: sk.id, target: v.id }, range, mult !== 1 ? [{ k: 'terrainMult', v: r2(mult) }] : undefined);
          const dmg = Math.max(1, Math.round(base * mult));
          this.beat({ t: 'hit', who: t.id, target: v.id, dmg, via: sk.id });
          this.dealDamage(v, dmg, t, sk.name);
          if (sk.effect === 'shockwave_area' && v.alive && this.chance('stunned', { who: v.id }, S.guitar.stunChance)) {
            this.addStatus(v, 'stunned', 1);
            this.beat({ t: 'stun', who: t.id, target: v.id });
          }
        }
        return;
      }
      case 'random_gadget': {
        const H = S.hardware;
        const total = H.weights.arm + H.weights.taser + H.weights.bomb;
        const r = this.rng.float() * total;
        const gadget = r < H.weights.arm ? 'arm' : r < H.weights.arm + H.weights.taser ? 'taser' : 'bomb';
        this.record({ key: 'gadget', args: { gadget }, roll: r2(r / total), why: [{ k: 'gadgetWeights', s: `${H.weights.arm}:${H.weights.taser}:${H.weights.bomb}` }] });
        if (gadget === 'arm') {
          this.addStatus(t, 'robot_arm');
          return skillBeat('robotic_arm');
        }
        if (gadget === 'taser') {
          const tg = pickOne();
          if (!tg) return skillBeat('taser_no_target');
          if (this.chance('taserHit', { target: tg.id }, H.taserHit)) {
            const dmg = this.range('taserDamage', undefined, H.taserDamage);
            skillBeat('taser', [tg], `${dmg}`);
            this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
            this.dealDamage(tg, dmg, t, sk.name);
            if (tg.alive) {
              this.addStatus(tg, 'stunned', H.taserStunRounds);
              this.beat({ t: 'stun', who: t.id, target: tg.id });
            }
          } else skillBeat('taser_miss', [tg]);
          return;
        }
        const tgs = targets();
        skillBeat('bomb', tgs);
        for (const tg of tgs) {
          const dmg = this.range('bombDamage', { target: tg.id }, H.bombDamage);
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg, via: sk.id });
          this.dealDamage(tg, dmg, t, sk.name);
        }
        if (this.chance('backfire', undefined, H.bombSelfHurtChance)) {
          const dmg = Math.round(this.range('backfireDamage', undefined, H.bombDamage) * H.bombSelfDamageMult);
          this.beat({ t: 'hit', who: t.id, target: t.id, dmg, via: 'backfire' });
          this.dealDamage(t, dmg, t, 'own bomb');
        }
        return;
      }
      case 'd20_duel': {
        // Vecna Shot: the target comes from the normal target selection; both sides roll a d20 from the engine RNG.
        const tg = pickOne();
        if (!tg) return skillBeat('no_target');
        const d20 = (who: Tribute) => {
          const v = this.rng.int(1, 20);
          this.record({ key: 'd20', args: { who: who.id }, roll: v, range: [1, 20], why: v === 20 ? [{ k: 'nat20' }] : v === 1 ? [{ k: 'nat1' }] : undefined });
          return v;
        };
        const a = d20(t);
        const o = d20(tg);
        const targetHpBefore = tg.hp;
        const res = vecnaResolve(a, o);
        this.beat({ t: 'skill', who: t.id, skill: sk.id, outcome: `d20_${res.outcome}`, targets: [tg.id], detail: res.damage ? `${res.damage}` : undefined, d20: [a, o] });
        if (res.outcome === 'damage') {
          this.beat({ t: 'hit', who: t.id, target: tg.id, dmg: res.damage, via: sk.id });
          this.dealDamage(tg, res.damage, t, sk.name);
        }
        // The caster's own natural 1 resolves first, so if these are the last two the target hangs on at 1 HP.
        if (res.outcome === 'self_nat1' || res.outcome === 'both_nat1') this.dealDamage(t, t.hp, t, 'own natural 1');
        if (res.outcome === 'nat20' || res.outcome === 'target_nat1' || res.outcome === 'both_nat1') this.dealDamage(tg, tg.hp, t, sk.name);
        const why: WhyPart[] = [{ k: 'vecnaRolls', s: `${a}:${o}` }, { k: 'vecnaMargin', v: res.margin }];
        if (res.outcome === 'damage') {
          why.push({ k: 'vecnaDamage', s: `${res.margin}:${S.vecna.marginMult}:${res.damage}` });
          if (res.capped) why.push({ k: 'vecnaCap', v: S.vecna.damageCap });
        }
        if (res.outcome === 'nat20') why.push({ k: 'vecnaNat20' });
        if (o === 20 && a !== 20) why.push({ k: 'vecnaOpp20' });
        if (res.outcome === 'self_nat1' || res.outcome === 'both_nat1') why.push({ k: 'vecnaSelfNat1' });
        if (res.outcome === 'target_nat1' || res.outcome === 'both_nat1') why.push({ k: 'vecnaOppNat1' });
        if (res.outcome === 'nothing') why.push({ k: 'vecnaNoEffect' });
        if (res.outcome === 'both_nat1' && tg.alive) why.push({ k: 'vecnaLastStand' });
        // Result column: the magic damage, or for an instant defeat the HP the opponent actually lost
        const shown = res.outcome === 'damage' ? res.damage : targetHpBefore - tg.hp;
        this.record({ key: 'vecnaResult', args: { who: t.id, target: tg.id, outcome: res.outcome }, roll: shown, why });
        return;
      }
      case 'craft_item':
        t.skillUsedCycle = 0; // useCraft sets it
        this.useCraft(t, zone);
        return;
      default:
        return;
    }
  }
}
