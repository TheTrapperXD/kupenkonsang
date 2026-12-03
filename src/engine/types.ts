export type PhaseKind = 'day' | 'night';

export type TerrainTag =
  | 'urban'
  | 'water'
  | 'forest'
  | 'dense'
  | 'open'
  | 'high-ground'
  | 'indoor'
  | 'desert'
  | 'underground';

// ---------- Items ----------

export type ItemKind = 'weapon' | 'armor' | 'survival';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  tier: 1 | 2 | 3;
  /** weapon: bonus damage per hit */
  attack?: number;
  /** weapon: bonus hit chance */
  hit?: number;
  /** armor: flat damage reduction per hit */
  defense?: number;
  /** survival: HP restored when used */
  heal?: number;
}

// ---------- Maps ----------

export interface HazardDef {
  id: string;
  name: string;
  /** chance per phase that this hazard strikes an occupied zone */
  chance: number;
  damage: [number, number];
}

export interface PhaseModifier {
  /** + makes ambushes easier (darker / more cover), - harder */
  ambush: number;
  /** multiplier on hazard chances */
  hazard: number;
}

export interface ZoneDef {
  id: string;
  name: string;
  terrain: TerrainTag[];
  adjacent: string[];
  lootTier: 1 | 2 | 3;
  loot: { item: string; weight: number }[];
  hazards: HazardDef[];
  modifiers: { day: PhaseModifier; night: PhaseModifier };
  /** position for the map view, 0..100 */
  x: number;
  y: number;
}

export interface MapDef {
  id: string;
  name: string;
  country: string;
  blurb: string;
  startZone: string;
  zones: ZoneDef[];
}

// ---------- Characters & skills ----------

export type SkillEffect =
  | 'ranged_attack'
  | 'copy_skill'
  | 'laser'
  | 'vehicle'
  | 'grapple'
  | 'strength_buff'
  | 'sniper'
  | 'invisibility'
  | 'berserk'
  | 'toxic_area'
  | 'random_gadget'
  | 'craft_item'
  | 'flood_area'
  | 'shockwave_area'
  | 'd20_duel';

export type SkillTag = 'instant' | 'timed' | 'area' | 'random';

export interface SkillDef {
  id: string;
  name: string;
  effect: SkillEffect;
  /** instant = resolves immediately; chain = lasts the rest of the phase; cycle = lasts the Day+Night cycle */
  duration: 'instant' | 'chain' | 'cycle';
  targets: 'single' | 'area' | 'self' | 'party' | 'enemies';
  tags: SkillTag[];
  usesPerCycle: 1;
  /** numbers come from BALANCE.skills */
  modifiers: Readonly<Record<string, unknown>>;
  description: string;
}

export interface CharacterDef {
  id: string;
  name: string;
  /** null = neutral behaviour. Only changes behaviour weights + narration voice, never power. */
  mbti: string | null;
  color: string;
  skill: SkillDef;
}

// ---------- Runtime state ----------

export type StatusKind =
  | 'invisible'
  | 'protein'
  | 'whiskey'
  | 'car'
  | 'robot_arm'
  | 'chains'
  | 'swim'
  | 'stunned';

export interface Status {
  kind: StatusKind;
  /** global phase index after which the status expires */
  untilPhase: number;
  /** for stun: remaining rounds */
  rounds?: number;
}

export interface Tribute {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  zone: string;
  alive: boolean;
  items: string[];
  allianceId: string | null;
  /** cycle number in which the skill was last used (0 = never) */
  skillUsedCycle: number;
  /** Tahto: the skill he picked for this cycle's one use (set at the moment of use) */
  copiedSkill: string | null;
  /** Tahto: the 3 skills drawn at the start of the cycle, held until he picks one */
  drafted: string[];
  /** skill unavailable while cycle <= this (Liverpool Shot cramp) */
  skillLockedCycle: number;
  kills: number;
  statuses: Status[];
  defeatedAtPhase?: number;
  defeatedBy?: string | null;
}

// ---------- Log ----------

/** Language-neutral arguments for a roll label. Character ids, skill ids, item ids and English hazard names. */
export type RollArgs = Record<string, string | number>;

/** One term of a "why" breakdown, e.g. { k: 'terrain', v: 0.03 } → "+3% terrain". Rendered by the UI in any language. */
export interface WhyPart {
  k: string;
  v?: number;
  s?: string;
}

export interface Roll {
  /** label key, rendered by the UI (see src/i18n: math.roll.<key>) */
  key: string;
  args?: RollArgs;
  /** probability of success, if a chance roll */
  p?: number;
  /** the random number rolled (0..1) for chance rolls, or the integer rolled for ranges */
  roll: number;
  ok?: boolean;
  range?: [number, number];
  /** structured breakdown of how p / the value was computed */
  why?: WhyPart[];
}

export type Beat =
  | {
      t: 'skill';
      who: string;
      skill: string;
      outcome: string;
      targets?: string[];
      detail?: string;
      allies?: string[];
      /** Vecna Shot: [caster's d20, opponent's d20] */
      d20?: [number, number];
    }
  | { t: 'draft'; who: string; drawn: string[] }
  | { t: 'nerdPick'; who: string; picked: string; reason: string; drawn: string[] }
  | { t: 'cramp'; who: string; skill: string }
  | { t: 'crampRest'; who: string; skill: string }
  | { t: 'hit'; who: string; target: string; dmg: number; crit?: boolean; via?: string }
  | { t: 'miss'; who: string; target: string; via?: string }
  | { t: 'defeat'; victim: string; by: string | null; cause: string }
  | { t: 'flee'; who: string[]; ok: boolean; via?: string }
  | { t: 'loot'; who: string; item: string; from?: string }
  | { t: 'heal'; who: string; amount: number; source: string }
  | { t: 'hazard'; name: string; hit: string[]; dodged: string[] }
  | { t: 'ally'; members: string[] }
  | { t: 'dissolve'; members: string[] }
  | { t: 'betray'; who: string; target: string }
  | { t: 'avoid'; a: string[]; b: string[] }
  | { t: 'zone_closed'; zone: string; moved: string[] }
  | { t: 'supply'; zone: string; item: string }
  | { t: 'nothing'; who: string }
  | { t: 'stun'; who: string; target: string }
  | { t: 'survive'; who: string }
  | { t: 'showdown' };

export type ScenarioType =
  | 'loot'
  | 'solo'
  | 'ambush'
  | 'fight'
  | 'alliance'
  | 'avoid'
  | 'betrayal'
  | 'hazard'
  | 'supply'
  | 'zone_closed'
  | 'draft'
  | 'cramp'
  | 'gamemaker';

export interface Scenario {
  id: string;
  type: ScenarioType;
  zone: string | null;
  /** tribute ids directly involved */
  participants: string[];
  /** tribute ids caught by area effects from another scenario's zone */
  bystanders: string[];
  beats: Beat[];
  rolls: Roll[];
  defeated: string[];
  hp: { id: string; before: number; after: number }[];
}

export interface PhaseLog {
  index: number;
  cycle: number;
  kind: PhaseKind;
  title: string;
  events: Scenario[];
  scenarios: Scenario[];
  defeated: string[];
  positions: Record<string, string>;
  hp: Record<string, number>;
  alive: string[];
  closedZones: string[];
}

export interface GameResult {
  winner: string;
  cycles: number;
  phases: number;
  kills: Record<string, number>;
  /** ids in order of defeat (first defeated first); winner last */
  placements: string[];
}

export interface GameLog {
  version: number;
  seed: string;
  mapId: string;
  roster: string[];
  phases: PhaseLog[];
  result: GameResult;
}
