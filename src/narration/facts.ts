import { CHARACTER_BY_ID, SKILLS } from '../engine/data/characters';
import { getMap } from '../engine/data/maps';
import { voice } from '../engine/traits';
import type { Beat, GameLog, PhaseLog, Scenario } from '../engine/types';
import {
  charName,
  hazardLabel,
  itemLabel,
  joinList,
  mapLabelI18n,
  phaseTitle,
  skillDescriptionFor,
  skillOwner,
  skillName,
  thaiSpacing,
  translate,
  zoneLabel,
  type Lang,
} from '../i18n/core';
import type { MsgKey } from '../i18n/en';
import { causeDetail, healLabel, hpChanges } from './damage';

/** What the AI (and the template narrator) is allowed to know about one resolved scenario. */
export interface NarrationFacts {
  scenarioType: string;
  phase: string;
  map: string;
  zone: string | null;
  participants: PersonFacts[];
  bystanders: PersonFacts[];
  skillsUsed: { user: string; skill: string; description: string }[];
  /** Ordered, already-resolved facts. The narration must not contradict or add to these. */
  events: string[];
  defeated: string[];
  items: string[];
}

export interface PersonFacts {
  name: string;
  hpBefore: number;
  hpAfter: number;
  defeated: boolean;
  voice: string;
  /** every cause of this tribute's HP change in this scenario, e.g. "Able hit back: 20 damage (hits 2, misses 1)" */
  hpCauses: string[];
}

export interface NarrationRequest {
  lang: Lang;
  facts: NarrationFacts;
  history: string[];
  allowedNames: string[];
  feedback?: string;
}

/** A fact line plus a language-neutral kind (used for template priorities and the results timeline). */
export interface Fact {
  kind:
    | 'skill'
    | 'instantDefeat'
    | 'vecna'
    | 'vecnaSpecial'
    | 'alliesCaught'
    | 'draft'
    | 'nerdPick'
    | 'cramp'
    | 'crampRest'
    | 'envHit'
    | 'areaHit'
    | 'defeat'
    | 'flee'
    | 'loot'
    | 'heal'
    | 'hazard'
    | 'ally'
    | 'dissolve'
    | 'betray'
    | 'avoid'
    | 'zone_closed'
    | 'supply'
    | 'nothing'
    | 'stun'
    | 'survive'
    | 'showdown'
    | 'attack'
    | 'attackMiss'
    /** template-only: a compact summary of the scenario's damage (fight exchanges, area skills, accidents) */
    | 'damage';
  text: string;
  /** index of the beat this fact came from (for attacks: the first beat of that attacker→target pair) */
  beat?: number;
}

export const name = charName;

/** One attacker→target direction of plain attacks. */
export interface Strikes {
  n: number;
  dmg: number;
  miss: number;
  crit: boolean;
}
/** Plain attacks between two tributes: `a` struck first; `back` is b's reply (if any). */
export interface PairSummary {
  a: string;
  b: string;
  ab?: Strikes;
  back?: Strikes;
}

/** By default area summaries name every victim; templates lower this (to give a count and a damage range) when space is short. */
const AREA_NAMED_MAX = Infinity;

// ---------------------------------------------------------------- phrase packs

interface Phrases {
  skill(who: string, skill: string, copied: boolean, targets: string[], outcome: string, item?: string, dmg?: string): string;
  /** Vecna Shot: who rolled `a`, the target rolled `o`. outcome is the beat outcome without the "d20_" prefix. */
  vecna(who: string, skill: string, copied: boolean, target: string, a: number, o: number, outcome: string, dmg?: string): string;
  alliesCaught(who: string, allies: string[]): string;
  draft(who: string, drawn: string[]): string;
  nerdPick(who: string, picked: string, drawn: string[], reason: string): string;
  cramp(who: string, skill: string): string;
  crampRest(who: string, skill: string): string;
  envHit(source: string, target: string, dmg: number): string;
  backfire(target: string, dmg: number): string;
  areaHit(target: string, dmg: number, skill: string): string;
  defeat(victim: string, by: string | null, cause: string): string;
  fleeOk(who: string[], via?: string): string;
  fleeFail(who: string[]): string;
  lootSupply(who: string, item: string): string;
  lootFrom(who: string, from: string, item: string): string;
  found(who: string, item: string): string;
  heal(who: string, amount: number, source: string): string;
  hazard(name: string, hit: string[], dodged: string[]): string;
  ally(members: string[]): string;
  dissolve(members: string[]): string;
  betray(who: string, target: string): string;
  avoid(a: string[], b: string[]): string;
  zoneClosed(zone: string, moved: string[]): string;
  supply(item: string, zone: string): string;
  nothing(who: string): string;
  stun(target: string, who: string): string;
  survive(who: string): string;
  showdown(): string;
  /** `back`: b had already attacked a in this scenario, so this is a counterattack */
  attackHits(a: string, b: string, n: number, dmg: number, crit: boolean, miss: number, back?: boolean): string;
  attackMiss(a: string, b: string, miss: number, back?: boolean): string;
  /** template summary of a fight: every attacker→target pair, both directions of an exchange together */
  /** `brief`: damage only ("A hit B (7)"), for crowded scenarios */
  fightSummary(pairs: PairSummary[], brief?: boolean): string;
  /** template summary of an area skill (or a bomb hitting several): who used it and who took how much */
  areaSummary(who: string, skill: string, copied: boolean, hit: { name: string; dmg: number }[], namedMax?: number): string;
  cause(cause: string): string;
  rest: string;
  accident: string;
  histDefeat(phase: string, victim: string, by: string | null): string;
  histAlly(phase: string, members: string[]): string;
  histBetray(phase: string, who: string, target: string): string;
}

const EN_OUTCOME: Record<string, string> = {
  hit: 'hit',
  miss: 'missed',
  instant_defeat: 'landed the 15% instant-defeat crown laser',
  escape: 'used it to escape',
  escape_failed: 'tried to escape with it but failed',
  activated: 'activated it',
  area: 'unleashed it across the whole zone',
  crafted: 'crafted',
  crafted_spare: 'crafted a spare',
  robotic_arm: 'built a robotic arm',
  taser: 'zapped with an electric taser',
  taser_miss: 'missed with an electric taser',
  taser_no_target: 'built a taser but had no target',
  bomb: 'threw a homemade bomb',
  no_target: 'found no visible target',
};

const TH_OUTCOME: Record<string, string> = {
  hit: 'เข้าเป้า',
  miss: 'พลาดเป้า',
  instant_defeat: 'ยิงเลเซอร์มงกุฎเข้าเต็ม ๆ และติดโอกาสพิเศษ 15%',
  escape: 'ใช้หลบหนีออกไป',
  escape_failed: 'พยายามใช้หนีแต่ไม่สำเร็จ',
  activated: 'เปิดใช้พลัง',
  area: 'ปล่อยพลังใส่ทั้งโซน',
  crafted: 'ประกอบได้',
  crafted_spare: 'ประกอบของสำรองได้',
  robotic_arm: 'สร้างแขนกล',
  taser: 'ช็อตด้วยปืนไฟฟ้า',
  taser_miss: 'ช็อตด้วยปืนไฟฟ้าแต่พลาด',
  taser_no_target: 'สร้างปืนช็อตแต่ไม่มีเป้า',
  bomb: 'ขว้างระเบิดทำเอง',
  no_target: 'มองไม่เห็นเป้าหมายเลย',
};

const EN_CAUSE: Record<string, string> = {
  'own natural 1': 'their own natural 1 on Vecna Shot',
};

const EN: Phrases = {
  skill: (who, skill, copied, targets, outcome, item, dmg) =>
    `${who} used ${skill}${copied ? ' (copied via Nerd Shot)' : ''}${targets.length ? ` targeting ${joinList('en', targets)}` : ''}: ${EN_OUTCOME[outcome] ?? outcome}${item ? ` a ${item}` : dmg ? ` for ${dmg} damage` : ''}.`,
  vecna: (who, skill, copied, target, a, o, outcome, dmg) => {
    const base = `${who} used ${skill}${copied ? ' (copied via Nerd Shot)' : ''} on ${target}, rolling ${a} against ${target}'s ${o}`;
    switch (outcome) {
      case 'damage':
        return `${base}: ${target} took ${dmg} magic damage.`;
      case 'nat20':
        return `${base}: a natural 20 for ${who}!`;
      case 'target_nat1':
        return `${base}: a natural 1 for ${target}!`;
      case 'self_nat1':
        return `${base}: a natural 1 for ${who}, and the dice turned on the one who threw them.`;
      case 'both_nat1':
        return `${base}: a natural 1 for both of them!`;
      default:
        return `${base}: ${a === o ? 'a tie' : 'not high enough'}, so nothing happened.`;
    }
  },
  alliesCaught: (who, allies) => `The blast caught ${who}'s own ally ${joinList('en', allies)} too.`,
  draft: (who, drawn) => `${who}'s Nerd Shot drew ${joinList('en', drawn)}, keeping all three ready for the right moment.`,
  nerdPick: (who, picked, drawn, reason) => `${who} picked ${picked} out of ${joinList('en', drawn)}: ${reason}.`,
  cramp: (who, skill) => `${who} pulled up with a cramp after the kick, so no ${skill} next cycle.`,
  crampRest: (who, skill) => `${who} is still nursing that cramp: no ${skill} this cycle.`,
  envHit: (source, target, dmg) => `${source} hit ${target} for ${dmg} damage.`,
  backfire: (target, dmg) => `The bomb backfired on ${target} for ${dmg} damage.`,
  areaHit: (target, dmg, skill) => `${target} took ${dmg} damage from ${skill}.`,
  defeat: (victim, by, cause) => (by ? `${victim} was defeated by ${by} (${cause}).` : `${victim} was defeated by ${cause}.`),
  fleeOk: (who, via) => `${joinList('en', who)} escaped${via ? ` using ${via}` : ''} to a nearby zone.`,
  fleeFail: (who) => `${joinList('en', who)} tried to flee but couldn't get away.`,
  lootSupply: (who, item) => `${who} grabbed the sponsor supply drop: ${item}.`,
  lootFrom: (who, from, item) => `${who} took ${from}'s ${item}.`,
  found: (who, item) => `${who} found ${item}.`,
  heal: (who, amount, source) => `${who} recovered ${amount} HP (${source}).`,
  hazard: (n, hit, dodged) =>
    `Arena hazard: ${n} struck` +
    (hit.length ? `, catching ${joinList('en', hit)}` : '') +
    (dodged.length ? `${hit.length ? ' while' : ', but'} ${joinList('en', dodged)} dodged` : '') +
    '.',
  ally: (m) => `${joinList('en', m)} formed an alliance.`,
  dissolve: (m) => `The Gamemakers dissolved every alliance (${joinList('en', m)}): from now on it is every tribute for themselves.`,
  betray: (who, target) => `${who} betrayed their ally ${target}.`,
  avoid: (a, b) => `${joinList('en', [...a, ...b])} spotted each other but avoided a fight.`,
  zoneClosed: (zone, moved) => `The Gamemakers sealed ${zone}` + (moved.length ? `, forcing ${joinList('en', moved)} to clear out.` : '.'),
  supply: (item, zone) => `A sponsor parachute carrying ${item} drifted down onto ${zone}.`,
  nothing: (who) => `${who} came up empty-handed.`,
  stun: (target, who) => `${target} was stunned by ${who}.`,
  survive: (who) => `${who} refused to fall and hung on with 1 HP.`,
  showdown: () => 'Final Showdown: the arena collapsed and every survivor was forced back to the Cornucopia with no alliances and no escape.',
  attackHits: (a, b, n, dmg, crit, miss, back) =>
    `${a} ${back ? 'hit back at' : 'hit'} ${b} ${n === 1 ? 'once' : `${n} times`} for ${dmg}${n === 1 ? '' : ' total'} damage${crit ? ' (with a critical hit)' : ''}${miss ? `, missing ${miss}` : ''}.`,
  attackMiss: (a, b, miss, back) => `${a} ${back ? 'tried to hit back at' : 'swung at'} ${b} but missed${miss > 1 ? ` ${miss} times` : ''}.`,
  fightSummary: (pairs, brief) => {
    const times = (n: number) => (n === 1 ? 'once' : `${n} times`);
    const strike = (s: Strikes) => (brief ? `(${s.dmg})` : `${times(s.n)} for ${s.dmg}${s.crit ? ' (with a critical hit)' : ''}${s.miss ? `, missing ${s.miss}` : ''}`);
    const one = ({ a, b, ab, back }: PairSummary) => {
      const first = ab?.n ? `${a} hit ${b} ${strike(ab)}` : `${a} swung at ${b} and missed${(ab?.miss ?? 0) > 1 ? ` ${ab!.miss} times` : ''}`;
      if (!back) return first;
      const reply = back.n ? `${b} hit back ${strike(back)}` : `${b} swung back and missed${back.miss > 1 ? ` ${back.miss} times` : ''}`;
      return `${a} and ${b} traded blows: ${first}, and ${reply}`;
    };
    return `${pairs.map(one).join('; ')}.`;
  },
  areaSummary: (who, skill, copied, hit, namedMax = AREA_NAMED_MAX) => {
    const via = `${who}'s ${skill}${copied ? ' (copied via Nerd Shot)' : ''}`;
    if (hit.length > namedMax) {
      const ds = hit.map((h) => h.dmg);
      const [lo, hi] = [Math.min(...ds), Math.max(...ds)];
      return `${via} hit ${hit.length} tributes for ${lo === hi ? lo : `${lo}–${hi}`} each.`;
    }
    return `${via} hit ${joinList('en', hit.map((h) => `${h.name} (${h.dmg})`))}.`;
  },
  cause: (c) => EN_CAUSE[c] ?? c,
  rest: 'rest',
  accident: 'An accident',
  histDefeat: (p, v, by) => `${p}: ${v} was defeated${by ? ` by ${by}` : ''}.`,
  histAlly: (p, m) => `${p}: ${joinList('en', m)} allied.`,
  histBetray: (p, w, t) => `${p}: ${w} betrayed ${t}.`,
};

const TH_CAUSE: Record<string, string> = {
  attack: 'การโจมตี',
  'an accident': 'อุบัติเหตุ',
  'own bomb': 'ระเบิดของตัวเอง',
  'the Gamemakers': 'เกมเมกเกอร์',
  'own natural 1': 'ทอยได้ 1 แต้มเองจาก Vecna Shot',
};

/** Thai has no full stops: sentences are separated by a space. */
const TH: Phrases = {
  skill: (who, skill, copied, targets, outcome, item, dmg) =>
    `${who} ใช้ ${skill}${copied ? ' (ลอกมาด้วย Nerd Shot)' : ''}${targets.length ? ` ใส่ ${joinList('th', targets)}` : ''} — ${TH_OUTCOME[outcome] ?? outcome}${item ? ` ${item}` : dmg ? ` ความเสียหาย ${dmg}` : ''}`,
  vecna: (who, skill, copied, target, a, o, outcome, dmg) => {
    const base = `${who} ใช้ ${skill}${copied ? ' (ลอกมาด้วย Nerd Shot)' : ''} ใส่ ${target} ทอย d20 ได้ ${a} ต่อ ${o}`;
    switch (outcome) {
      case 'damage':
        return `${base} — ${target} โดนความเสียหายเวทมนตร์ ${dmg}`;
      case 'nat20':
        return `${base} — ${who} ทอยได้ 20 แต้มเต็ม`;
      case 'target_nat1':
        return `${base} — ${target} ทอยได้แค่ 1 แต้ม`;
      case 'self_nat1':
        return `${base} — ${who} ทอยได้แค่ 1 แต้ม ลูกเต๋าหันมาเล่นงานคนทอยเอง`;
      case 'both_nat1':
        return `${base} — ทั้งสองคนทอยได้ 1 แต้มพร้อมกัน`;
      default:
        return `${base} — ${a === o ? 'เสมอกัน' : 'แต้มไม่ถึง'} ไม่มีอะไรเกิดขึ้น`;
    }
  },
  alliesCaught: (who, allies) => `แรงระเบิดโดน ${joinList('th', allies)} ซึ่งเป็นพันธมิตรของ ${who} ไปด้วย`,
  draft: (who, drawn) => `Nerd Shot ของ ${who} สุ่มได้ ${joinList('th', drawn)} เก็บไว้ทั้งสามใบรอจังหวะที่ใช่`,
  nerdPick: (who, picked, drawn, reason) => `${who} เลือก ${picked} จาก ${joinList('th', drawn)}: ${reason}`,
  cramp: (who, skill) => `${who} เป็นตะคริวหลังเตะ รอบหน้าใช้ ${skill} ไม่ได้`,
  crampRest: (who, skill) => `${who} ยังมีอาการตะคริวอยู่ รอบนี้ใช้ ${skill} ไม่ได้`,
  envHit: (source, target, dmg) => `${source}ทำให้ ${target} เสียพลัง ${dmg}`,
  backfire: (target, dmg) => `ระเบิดย้อนเข้าตัว ${target} เสียพลัง ${dmg}`,
  areaHit: (target, dmg, skill) => `${target} โดน ${skill} เสียพลัง ${dmg}`,
  defeat: (victim, by, cause) => (by ? `${victim} ตกรอบ โดยฝีมือ ${by} (${cause})` : `${victim} ตกรอบเพราะ${cause}`),
  fleeOk: (who, via) => `${joinList('th', who)} หนีไปโซนใกล้เคียงได้สำเร็จ${via ? ` ด้วย ${via}` : ''}`,
  fleeFail: (who) => `${joinList('th', who)} พยายามหนีแต่หนีไม่พ้น`,
  lootSupply: (who, item) => `${who} คว้าของจากร่มชูชีพสปอนเซอร์ได้: ${item}`,
  lootFrom: (who, from, item) => `${who} ยึด${item}ของ ${from} มาได้`,
  found: (who, item) => `${who} เจอ${item}`,
  heal: (who, amount, source) => `${who} ฟื้นพลัง ${amount} HP (${source})`,
  hazard: (n, hit, dodged) =>
    `ภัยในสนาม: ${n}` + (hit.length ? ` โดน ${joinList('th', hit)}` : '') + (dodged.length ? ` ส่วน ${joinList('th', dodged)} หลบทัน` : ''),
  ally: (m) => `${joinList('th', m)} จับมือเป็นพันธมิตรกัน`,
  dissolve: (m) => `เกมเมกเกอร์ยุบทุกพันธมิตร (${joinList('th', m)}) ต่อจากนี้ทุกคนต้องเอาตัวรอดเอง`,
  betray: (who, target) => `${who} หักหลังพันธมิตรอย่าง ${target}`,
  avoid: (a, b) => `${joinList('th', [...a, ...b])} เห็นกันแต่เลือกไม่ปะทะ`,
  zoneClosed: (zone, moved) => `เกมเมกเกอร์ปิด${zone}` + (moved.length ? ` ทำให้ ${joinList('th', moved)} ต้องย้ายออก` : ''),
  supply: (item, zone) => `ร่มชูชีพจากสปอนเซอร์พร้อม${item}ลอยลงมาที่${zone}`,
  nothing: (who) => `${who} หาอะไรไม่เจอเลย`,
  stun: (target, who) => `${target} ถูก ${who} ทำจนมึนงง`,
  survive: (who) => `${who} ฮึดสู้สุดใจ ยื้อไว้ได้ด้วย HP 1`,
  showdown: () => 'ศึกตัดสิน: สนามพังทลาย ผู้รอดชีวิตทุกคนถูกบังคับกลับไปที่คอร์นูโคเปีย ไม่มีพันธมิตร ไม่มีทางหนี',
  attackHits: (a, b, n, dmg, crit, miss, back) =>
    `${a} ${back ? 'สวนกลับ' : 'โจมตี'} ${b} โดน ${n} ครั้ง ความเสียหายรวม ${dmg}${crit ? ' (มีคริติคอล)' : ''}${miss ? ` พลาด ${miss} ครั้ง` : ''}`,
  attackMiss: (a, b, miss, back) => `${a} ${back ? 'สวนกลับใส่' : 'ฟาดใส่'} ${b} แต่พลาด${miss > 1 ? `ทั้ง ${miss} ครั้ง` : ''}`,
  fightSummary: (pairs, brief) => {
    const strike = (s: Strikes) => (brief ? `(${s.dmg})` : `โดน ${s.n} ครั้ง รวม ${s.dmg}${s.crit ? ' (มีคริติคอล)' : ''}${s.miss ? ` พลาด ${s.miss} ครั้ง` : ''}`);
    const one = ({ a, b, ab, back }: PairSummary) => {
      const first = ab?.n ? `${a} โจมตี ${b} ${strike(ab)}` : `${a} ฟาดใส่ ${b} แต่พลาด${(ab?.miss ?? 0) > 1 ? `ทั้ง ${ab!.miss} ครั้ง` : ''}`;
      if (!back) return first;
      const reply = back.n ? `${b} สวนกลับ ${strike(back)}` : `${b} สวนกลับแต่พลาด${back.miss > 1 ? `ทั้ง ${back.miss} ครั้ง` : ''}`;
      return `${a} กับ ${b} แลกหมัดกัน ${first} ส่วน ${reply}`;
    };
    return pairs.map(one).join(' ');
  },
  areaSummary: (who, skill, copied, hit, namedMax = AREA_NAMED_MAX) => {
    const via = `${skill}${copied ? ' (ลอกมาด้วย Nerd Shot)' : ''} ของ ${who}`;
    if (hit.length > namedMax) {
      const ds = hit.map((h) => h.dmg);
      const [lo, hi] = [Math.min(...ds), Math.max(...ds)];
      return `${via} โดนบรรณาการ ${hit.length} คน คนละ ${lo === hi ? lo : `${lo}–${hi}`}`;
    }
    return `${via} โดน ${joinList('th', hit.map((h) => `${h.name} (${h.dmg})`))}`;
  },
  cause: (c) => TH_CAUSE[c] ?? (Object.values(SKILLS).some((s) => s.name === c) ? c : hazardLabel(c, 'th')),
  rest: 'พักผ่อน',
  accident: 'อุบัติเหตุ',
  histDefeat: (p, v, by) => `${p}: ${v} ตกรอบ${by ? ` โดยฝีมือ ${by}` : ''}`,
  histAlly: (p, m) => `${p}: ${joinList('th', m)} เป็นพันธมิตรกัน`,
  histBetray: (p, w, t) => `${p}: ${w} หักหลัง ${t}`,
};

export const PHRASES: Record<Lang, Phrases> = { en: EN, th: TH };

// ---------------------------------------------------------------- facts

/** Vecna Shot outcomes that end someone's Games on the spot (shown on the results timeline). */
const VECNA_INSTANT = new Set(['nat20', 'target_nat1', 'self_nat1', 'both_nat1']);

/** Turn engine beats into short factual sentences in the given language. */
export function scenarioFacts(s: Scenario, mapId: string, lang: Lang = 'en'): Fact[] {
  const P = PHRASES[lang];
  const out: (Fact | { kind: '__attack'; key: string; beat: number })[] = [];
  const hits = new Map<string, { dmg: number; n: number; miss: number; crit: number; back: boolean }>();
  const item = (id: string) => itemLabel(id, lang);
  const names = (ids: string[]) => ids.map(name);
  const pushAttack = (b: Extract<Beat, { t: 'hit' | 'miss' }>, beat: number) => {
    const key = `${b.who}>${b.target}`;
    let h = hits.get(key);
    if (!h) {
      // the target already went at this attacker in this scenario: this is a counterattack
      h = { dmg: 0, n: 0, miss: 0, crit: 0, back: hits.has(`${b.target}>${b.who}`) };
      hits.set(key, h);
      out.push({ kind: '__attack', key, beat });
    }
    if (b.t === 'hit') {
      h.dmg += b.dmg;
      h.n++;
      if (b.crit) h.crit++;
    } else h.miss++;
  };

  for (const [i, b] of s.beats.entries()) {
    const add = (f: Fact) => out.push({ ...f, beat: i });
    switch (b.t) {
      case 'skill': {
        if (b.d20) {
          const outcome = b.outcome.replace(/^d20_/, '');
          const target = b.targets?.[0] ?? '';
          add({
            kind: VECNA_INSTANT.has(outcome) ? 'vecnaSpecial' : 'vecna',
            text: P.vecna(name(b.who), skillName(b.skill), CHARACTER_BY_ID[b.who]?.skill.id !== b.skill, name(target), b.d20[0], b.d20[1], outcome, b.detail),
          });
          break;
        }
        const crafted = b.outcome === 'crafted' || b.outcome === 'crafted_spare';
        const copied = CHARACTER_BY_ID[b.who]?.skill.id !== b.skill;
        add({
          kind: b.outcome === 'instant_defeat' ? 'instantDefeat' : 'skill',
          text: P.skill(name(b.who), skillName(b.skill), copied, names(b.targets ?? []), b.outcome, crafted && b.detail ? item(b.detail) : undefined, !crafted ? b.detail : undefined),
        });
        if (b.allies?.length) add({ kind: 'alliesCaught', text: P.alliesCaught(name(b.who), names(b.allies)) });
        break;
      }
      case 'draft':
        add({ kind: 'draft', text: P.draft(name(b.who), b.drawn.map(skillName)) });
        break;
      case 'nerdPick':
        add({
          kind: 'nerdPick',
          text: P.nerdPick(name(b.who), skillName(b.picked), b.drawn.map(skillName), translate(lang, `nerd.reason.${b.reason}` as MsgKey)),
        });
        break;
      case 'cramp':
        add({ kind: 'cramp', text: P.cramp(name(b.who), skillName(b.skill)) });
        break;
      case 'crampRest':
        add({ kind: 'crampRest', text: P.crampRest(name(b.who), skillName(b.skill)) });
        break;
      case 'hit':
        if (b.via) {
          if (b.via === 'backfire') add({ kind: 'envHit', text: P.backfire(name(b.target), b.dmg) });
          else if (!b.who || !SKILLS[b.via]) {
            const source = b.via === 'mishap' ? P.accident : hazardLabel(b.via, lang);
            add({ kind: 'envHit', text: P.envHit(source, name(b.target), b.dmg) });
          } else if (SKILLS[b.via].targets === 'area' || b.via === 'hardware') {
            add({ kind: 'areaHit', text: P.areaHit(name(b.target), b.dmg, skillName(b.via)) });
          }
          // single-target skill damage is already in the skill line
        } else pushAttack(b, i);
        break;
      case 'miss':
        pushAttack(b, i);
        break;
      case 'defeat':
        add({ kind: 'defeat', text: P.defeat(name(b.victim), b.by ? name(b.by) : null, P.cause(b.cause)) });
        break;
      case 'flee':
        add({ kind: 'flee', text: b.ok ? P.fleeOk(names(b.who), b.via ? skillName(b.via) : undefined) : P.fleeFail(names(b.who)) });
        break;
      case 'loot':
        add({
          kind: 'loot',
          text:
            b.from === 'supply'
              ? P.lootSupply(name(b.who), item(b.item))
              : b.from
                ? P.lootFrom(name(b.who), name(b.from), item(b.item))
                : P.found(name(b.who), item(b.item)),
        });
        break;
      case 'heal':
        add({ kind: 'heal', text: P.heal(name(b.who), b.amount, b.source === 'rest' ? P.rest : item(b.source)) });
        break;
      case 'hazard': {
        // each victim with the damage the hazard did to them (from the hit beats that follow)
        const hurt = (id: string) => {
          const h = s.beats.slice(i + 1).find((x) => x.t === 'hit' && x.via === b.name && x.target === id);
          return h?.t === 'hit' ? `${name(id)} (${h.dmg})` : name(id);
        };
        add({ kind: 'hazard', text: P.hazard(hazardLabel(b.name, lang), b.hit.map(hurt), names(b.dodged)) });
        break;
      }
      case 'ally':
        add({ kind: 'ally', text: P.ally(names(b.members)) });
        break;
      case 'dissolve':
        add({ kind: 'dissolve', text: P.dissolve(names(b.members)) });
        break;
      case 'betray':
        add({ kind: 'betray', text: P.betray(name(b.who), name(b.target)) });
        break;
      case 'avoid':
        add({ kind: 'avoid', text: P.avoid(names(b.a), names(b.b)) });
        break;
      case 'zone_closed':
        add({ kind: 'zone_closed', text: P.zoneClosed(zoneLabel(mapId, b.zone, lang) ?? b.zone, names(b.moved)) });
        break;
      case 'supply':
        add({ kind: 'supply', text: P.supply(item(b.item), zoneLabel(mapId, b.zone, lang) ?? b.zone) });
        break;
      case 'nothing':
        add({ kind: 'nothing', text: P.nothing(name(b.who)) });
        break;
      case 'stun':
        add({ kind: 'stun', text: P.stun(name(b.target), name(b.who)) });
        break;
      case 'survive':
        add({ kind: 'survive', text: P.survive(name(b.who)) });
        break;
      case 'showdown':
        add({ kind: 'showdown', text: P.showdown() });
        break;
    }
  }

  const facts: Fact[] = out.map((f) => {
    if (f.kind !== '__attack') return f;
    const h = hits.get(f.key)!;
    const [a, b] = f.key.split('>');
    if (!h.n) return { kind: 'attackMiss', text: P.attackMiss(name(a), name(b), h.miss, h.back), beat: f.beat };
    return { kind: 'attack', text: P.attackHits(name(a), name(b), h.n, h.dmg, h.crit > 0, h.miss, h.back), beat: f.beat };
  });
  return lang === 'th' ? facts.map((f) => ({ ...f, text: thaiSpacing(f.text) })) : facts;
}

/**
 * For the template narrator: the scenario's facts with every damage event folded into compact summaries, so nothing
 * that cost HP can be dropped by the sentence budget. Returns the damage-explaining facts (always shown, in beat order)
 * and the remaining facts (shown by priority within the budget).
 *  - plain attacks → one fightSummary (both directions of each exchange together)
 *  - an area skill, or a skill that hit several tributes (the bomb) → one areaSummary per use, replacing its skill line
 *  - single-target skill lines already state their damage; hazard lines list each victim's damage; Vecna lines too
 *  - accidents and bomb backfires keep their own lines
 */
export function storyFacts(
  s: Scenario,
  mapId: string,
  lang: Lang = 'en',
  { compact = false, areaNamedMax = AREA_NAMED_MAX }: { compact?: boolean; areaNamedMax?: number } = {},
): { damage: Fact[]; other: Fact[] } {
  const P = PHRASES[lang];
  const facts = scenarioFacts(s, mapId, lang);
  const beats = s.beats;
  const damage: Fact[] = [];
  const other: Fact[] = [];
  const sp = (t: string) => (lang === 'th' ? thaiSpacing(t) : t);

  // damage done by each skill use: the via-hits by that user up to their next skill use
  const skillHits = (i: number) => {
    const b = beats[i];
    if (b.t !== 'skill') return [];
    const out: { target: string; dmg: number }[] = [];
    for (let j = i + 1; j < beats.length; j++) {
      const c = beats[j];
      if (c.t === 'skill' && c.who === b.who) break;
      if (c.t === 'hit' && c.who === b.who && c.via === b.skill) out.push({ target: c.target, dmg: c.dmg });
    }
    return out;
  };

  let fightAt = -1;
  for (const f of facts) {
    const b = f.beat !== undefined ? beats[f.beat] : undefined;
    switch (f.kind) {
      case 'attack':
      case 'attackMiss':
        if (fightAt < 0) fightAt = f.beat ?? 0;
        continue; // folded into the fight summary below
      case 'areaHit':
        continue; // folded into the area summary of its skill use
      case 'envHit':
        // hazard damage is in the hazard line; accidents and backfires keep their own line
        if (b?.t === 'hit' && (b.via === 'mishap' || b.via === 'backfire')) damage.push(f);
        continue;
      case 'skill': {
        const hit = f.beat !== undefined ? skillHits(f.beat) : [];
        if (b?.t === 'skill' && hit.length && (b.outcome === 'area' || new Set(hit.map((h) => h.target)).size > 1 || !b.detail)) {
          const copied = CHARACTER_BY_ID[b.who]?.skill.id !== b.skill;
          damage.push({ kind: 'damage', beat: f.beat, text: sp(P.areaSummary(name(b.who), skillName(b.skill), copied, hit.map((h) => ({ name: name(h.target), dmg: h.dmg })), areaNamedMax)) });
        } else if (hit.length) damage.push(f);
        else other.push(f);
        continue;
      }
      case 'hazard':
      case 'vecna':
        // a hazard that hurt someone, or a Vecna roll that did damage, explains HP loss
        if (f.kind === 'hazard' ? b?.t === 'hazard' && b.hit.length > 0 : b?.t === 'skill' && b.outcome === 'd20_damage') damage.push(f);
        else other.push(f);
        continue;
      default:
        other.push(f);
    }
  }

  // one sentence for every plain attack, with each exchange's two directions side by side
  if (fightAt >= 0) {
    const dir = new Map<string, Strikes>();
    const order: string[] = [];
    for (const b of beats) {
      if ((b.t !== 'hit' && b.t !== 'miss') || b.via) continue;
      const k = `${b.who}>${b.target}`;
      let d = dir.get(k);
      if (!d) {
        d = { n: 0, dmg: 0, miss: 0, crit: false };
        dir.set(k, d);
        order.push(k);
      }
      if (b.t === 'hit') {
        d.n++;
        d.dmg += b.dmg;
        if (b.crit) d.crit = true;
      } else d.miss++;
    }
    let pairs: PairSummary[] = [];
    const done = new Set<string>();
    for (const k of order) {
      if (done.has(k)) continue;
      const [a, t] = k.split('>');
      const rev = `${t}>${a}`;
      done.add(k);
      done.add(rev);
      pairs.push({ a: name(a), b: name(t), ab: dir.get(k), back: dir.get(rev) });
    }
    if (compact) {
      // for crowded scenarios: only the strikes that landed (misses change no HP), still both directions
      const landed = (x?: Strikes) => (x && x.n ? { ...x, miss: 0 } : undefined);
      pairs = pairs.flatMap((p) => {
        const ab = landed(p.ab);
        const back = landed(p.back);
        if (ab) return [{ ...p, ab, back }];
        return back ? [{ a: p.b, b: p.a, ab: back }] : [];
      });
    }
    if (pairs.length) damage.push({ kind: 'damage', beat: fightAt, text: sp(P.fightSummary(pairs, compact)) });
  }
  damage.sort((x, y) => (x.beat ?? 0) - (y.beat ?? 0));
  return { damage, other };
}

/** Just the text lines (the `events` the narrator gets). */
function beatsToFacts(s: Scenario, mapId: string, lang: Lang = 'en'): string[] {
  return scenarioFacts(s, mapId, lang).map((f) => f.text);
}

export function buildFacts(s: Scenario, phase: PhaseLog, log: GameLog, lang: Lang = 'en'): NarrationFacts {
  const hpOf = (id: string) => s.hp.find((h) => h.id === id);
  const changes = new Map(hpChanges(s).map((c) => [c.id, c]));
  const sp = (t: string) => (lang === 'th' ? thaiSpacing(t) : t);
  const person = (id: string): PersonFacts => {
    const c = changes.get(id);
    return {
      name: name(id),
      hpBefore: hpOf(id)?.before ?? 0,
      hpAfter: hpOf(id)?.after ?? 0,
      defeated: s.defeated.includes(id),
      voice: voice(CHARACTER_BY_ID[id]?.mbti ?? null),
      // spelled out so the narrator can explain every HP change, including counterattacks
      hpCauses: c
        ? [
            ...c.causes.map((x) => sp(causeDetail(x, lang))),
            ...c.heals.map((h) => sp(translate(lang, 'math.healed', { label: healLabel(h.source, lang), amount: h.amount }))),
          ]
        : [],
    };
  };
  const skillsUsed = s.beats
    .filter((b): b is Extract<Beat, { t: 'skill' }> => b.t === 'skill')
    // described as it applies to the user, so a copied skill never names its (possibly absent) owner
    .map((b) => ({ user: name(b.who), skill: skillName(b.skill), description: skillDescriptionFor(b.skill, b.who, lang) }));
  const items = [
    ...new Set(
      s.beats.flatMap((b) =>
        b.t === 'loot' || b.t === 'supply'
          ? [itemLabel(b.item, lang)]
          : b.t === 'skill' && b.outcome.startsWith('crafted') && b.detail
            ? [itemLabel(b.detail, lang)]
            : [],
      ),
    ),
  ];
  return {
    scenarioType: s.type,
    phase: phaseTitle(phase.kind, phase.cycle, lang),
    map: mapLabelI18n(getMap(log.mapId), lang),
    zone: zoneLabel(log.mapId, s.zone, lang),
    participants: s.participants.map(person),
    bystanders: s.bystanders.map(person),
    skillsUsed,
    events: beatsToFacts(s, log.mapId, lang),
    defeated: s.defeated.map(name),
    items,
  };
}

/** Skills used through Nerd Shot in this scenario, with their original owner's name (for the validator). */
export function copiedSkills(s: Scenario): { skill: string; owner: string }[] {
  return s.beats.flatMap((b) => {
    if (b.t !== 'skill' || CHARACTER_BY_ID[b.who]?.skill.id === b.skill) return [];
    const owner = skillOwner(b.skill);
    return owner ? [{ skill: skillName(b.skill), owner: owner.name }] : [];
  });
}

/** Names that appear in the scenario (participants, bystanders and anyone referenced by beats). */
export function scenarioNames(s: Scenario): string[] {
  const ids = new Set<string>([...s.participants, ...s.bystanders]);
  for (const b of s.beats) {
    for (const k of ['who', 'target', 'victim', 'by', 'from'] as const) {
      const v = (b as Record<string, unknown>)[k];
      if (typeof v === 'string' && CHARACTER_BY_ID[v]) ids.add(v);
    }
    for (const k of ['members', 'moved', 'hit', 'dodged', 'a', 'b', 'targets', 'allies'] as const) {
      const v = (b as Record<string, unknown>)[k];
      if (Array.isArray(v)) v.forEach((x) => typeof x === 'string' && CHARACTER_BY_ID[x] && ids.add(x));
    }
    if (b.t === 'flee') b.who.forEach((x) => ids.add(x));
  }
  return [...ids].map(name);
}

/** Short continuity summary of recent important events before this phase. */
export function historySummary(log: GameLog, phaseIndex: number, lang: Lang = 'en', max = 6): string[] {
  const P = PHRASES[lang];
  const out: string[] = [];
  for (const p of log.phases.slice(0, phaseIndex)) {
    const title = phaseTitle(p.kind, p.cycle, lang);
    for (const s of [...p.events, ...p.scenarios]) {
      for (const b of s.beats) {
        if (b.t === 'defeat') out.push(P.histDefeat(title, name(b.victim), b.by ? name(b.by) : null));
        if (b.t === 'ally') out.push(P.histAlly(title, b.members.map(name)));
        if (b.t === 'betray') out.push(P.histBetray(title, name(b.who), name(b.target)));
      }
    }
  }
  return (lang === 'th' ? out.map(thaiSpacing) : out).slice(-max);
}
