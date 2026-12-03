import { ENGINE_VERSION } from '../engine/simulate';
import { hashString } from '../engine/rng';
import type { GameLog, GameResult } from '../engine/types';

export interface GameRecord {
  /** deterministic: hash(seed | map | roster | engine version) */
  id: string;
  seed: string;
  roster: string[];
  map: string;
  result: GameResult;
  createdAt: string;
}

export interface GameStore {
  readonly kind: 'local' | 'supabase';
  save(record: GameRecord): Promise<void>;
  list(limit?: number): Promise<GameRecord[]>;
  get(id: string): Promise<GameRecord | null>;
  /** Remove games from Past games. See ResilientStore for what this means with Supabase. */
  remove(ids: string[]): Promise<void>;
}

/** Game id for a given engine version (the current one by default). */
export function gameId(seed: string, map: string, roster: string[], version: number = ENGINE_VERSION): string {
  return `${hashString(`${seed}|${map}|${roster.join(',')}|v${version}`).toString(36)}`;
}

/**
 * Which engine version a saved game was played on. Records don't store it, but the id is a hash that includes it,
 * so we try each version from the current one down. null = no match (not a known version).
 */
export function recordEngineVersion(r: Pick<GameRecord, 'id' | 'seed' | 'map' | 'roster'>): number | null {
  for (let v = ENGINE_VERSION; v >= 1; v--) if (gameId(r.seed, r.map, r.roster, v) === r.id) return v;
  return null;
}

export const isOutdated = (r: GameRecord) => recordEngineVersion(r) !== ENGINE_VERSION;

export function recordFromLog(log: GameLog): GameRecord {
  return {
    id: gameId(log.seed, log.mapId, log.roster),
    seed: log.seed,
    roster: log.roster,
    map: log.mapId,
    result: log.result,
    createdAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- localStorage

const LS_KEY = 'kk-games';
const LS_MAX = 50;
/** Supabase mode: ids deleted on this device (the shared table doesn't allow deletes). */
const LS_HIDDEN = 'kk-hidden-games';
const HIDDEN_MAX = 2000;
const NARR_PREFIX = 'kk-narr:';

/** Where AI narration is cached: per language, game and scenario, so English and Thai never mix. */
export const narrationCacheKey = (lang: string, gameId: string, scenarioId: string) => `${NARR_PREFIX}${lang}:${gameId}:${scenarioId}`;

/** Remove cached AI narration for these games, or for every game when `ids` is omitted. */
export function forgetNarration(ids?: string[]) {
  try {
    const drop = ids && new Set(ids);
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(NARR_PREFIX)) keys.push(k);
    }
    // key = kk-narr:<lang>:<gameId>:<scenarioId>
    for (const k of keys) if (!drop || drop.has(k.slice(NARR_PREFIX.length).split(':')[1])) localStorage.removeItem(k);
  } catch {
    /* storage blocked: nothing to clean */
  }
}

function readHidden(): string[] {
  try {
    const raw = localStorage.getItem(LS_HIDDEN);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function unhide(id: string) {
  try {
    const list = readHidden();
    if (list.includes(id)) localStorage.setItem(LS_HIDDEN, JSON.stringify(list.filter((x) => x !== id)));
  } catch {
    /* ignore */
  }
}

function addHidden(ids: string[]) {
  try {
    const next = [...new Set([...ids, ...readHidden()])].slice(0, HIDDEN_MAX);
    localStorage.setItem(LS_HIDDEN, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export class LocalStore implements GameStore {
  readonly kind = 'local' as const;
  private read(): GameRecord[] {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? (JSON.parse(raw) as GameRecord[]) : [];
    } catch {
      return [];
    }
  }
  private write(list: GameRecord[]) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(list.slice(0, LS_MAX)));
    } catch {
      /* ignore */
    }
  }
  async save(record: GameRecord) {
    const list = this.read().filter((r) => r.id !== record.id);
    list.unshift(record);
    this.write(list);
  }
  async list(limit = 20) {
    return this.read().slice(0, limit);
  }
  async get(id: string) {
    return this.read().find((r) => r.id === id) ?? null;
  }
  async remove(ids: string[]) {
    const drop = new Set(ids);
    this.write(this.read().filter((r) => !drop.has(r.id)));
  }
  async clear() {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------- Supabase

const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY;

interface GameRow {
  id: string;
  seed: string;
  roster: string[];
  map: string;
  result: GameResult;
  created_at?: string;
}

class SupabaseStore implements GameStore {
  readonly kind = 'supabase' as const;
  private client: Promise<import('@supabase/supabase-js').SupabaseClient>;
  constructor(url: string, key: string) {
    this.client = import('@supabase/supabase-js').then((m) => m.createClient(url, key));
  }
  async save(r: GameRecord) {
    const db = await this.client;
    const { error } = await db
      .from('games')
      .upsert({ id: r.id, seed: r.seed, roster: r.roster, map: r.map, result: r.result } satisfies GameRow, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  }
  async list(limit = 20) {
    const db = await this.client;
    const { data, error } = await db.from('games').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw error;
    return (data as GameRow[]).map(fromRow);
  }
  async get(id: string) {
    const db = await this.client;
    const { data, error } = await db.from('games').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? fromRow(data as GameRow) : null;
  }
  /**
   * Real delete. Only works if the table has a delete policy (see the optional policy in supabase/schema.sql);
   * by default the anon key can't delete, and ResilientStore hides the games on this device instead.
   */
  async remove(ids: string[]) {
    const db = await this.client;
    const { error } = await db.from('games').delete().in('id', ids);
    if (error) throw error;
  }
}

function fromRow(r: GameRow): GameRecord {
  return { id: r.id, seed: r.seed, roster: r.roster, map: r.map, result: r.result, createdAt: r.created_at ?? '' };
}

/**
 * Supabase when VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are set, otherwise localStorage.
 * Supabase failures fall back to localStorage so the app always works.
 *
 * Deleting: localStorage copies and their cached AI narration are always removed. With Supabase the ids are also
 * hidden on this device, and a real delete is attempted; without a delete policy on the table (the default) Supabase
 * deletes nothing, so the games stay in the shared history for everyone else. Clear all never deletes shared rows.
 */
export class ResilientStore implements GameStore {
  readonly kind: 'local' | 'supabase';
  constructor(
    private primary: GameStore,
    private backup: LocalStore,
  ) {
    this.kind = primary.kind;
  }
  async save(r: GameRecord) {
    // replaying a deleted game brings it back, like in localStorage mode
    unhide(r.id);
    await this.backup.save(r);
    if (this.primary !== this.backup) await this.primary.save(r).catch((e) => console.warn('Supabase save failed', e));
  }
  async list(limit = 20) {
    if (this.primary === this.backup) return this.backup.list(limit);
    const hidden = new Set(readHidden());
    try {
      // over-fetch so hidden games don't leave the list short
      const rows = await this.primary.list(Math.min(limit + hidden.size, limit + 100));
      return rows.filter((r) => !hidden.has(r.id)).slice(0, limit);
    } catch (e) {
      console.warn('Supabase list failed, using localStorage', e);
      return this.backup.list(limit);
    }
  }
  async remove(ids: string[]) {
    if (!ids.length) return;
    await this.backup.remove(ids);
    forgetNarration(ids);
    if (this.primary === this.backup) return;
    addHidden(ids);
    await this.primary.remove(ids).catch((e) => console.warn('Supabase delete failed (games are hidden on this device only)', e));
  }
  async get(id: string) {
    try {
      return (await this.primary.get(id)) ?? (await this.backup.get(id));
    } catch {
      return this.backup.get(id);
    }
  }
  /**
   * "Clear all history": every local game and all cached AI narration. With Supabase the shared games are hidden on
   * this device only; nothing is ever deleted from the shared table this way.
   */
  async clear() {
    if (this.primary !== this.backup) {
      const shared = await this.primary.list(HIDDEN_MAX).catch(() => []);
      addHidden(shared.map((r) => r.id));
    }
    await this.backup.clear();
    forgetNarration();
  }
}

let store: ResilientStore | null = null;
export function getStore(): ResilientStore {
  if (!store) {
    const local = new LocalStore();
    store = new ResilientStore(SUPABASE_URL && SUPABASE_KEY ? new SupabaseStore(SUPABASE_URL, SUPABASE_KEY) : local, local);
  }
  return store;
}
