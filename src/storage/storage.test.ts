import { beforeEach, describe, expect, it } from 'vitest';
import { ENGINE_VERSION, simulate } from '../engine/simulate';
import { LocalStore, ResilientStore, forgetNarration, gameId, isOutdated, narrationCacheKey, recordEngineVersion, recordFromLog, type GameRecord, type GameStore } from '.';

// The tests run in Node: give them an in-memory localStorage.
const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() {
      return mem.size;
    },
  },
});

/** A version that isn't the current one (ENGINE_VERSION is 1 for the first release, so there is no "older" one yet). */
const OTHER = ENGINE_VERSION + 1;

const record = (seed: string, version = ENGINE_VERSION): GameRecord => {
  const roster = ['satang', 'pann', 'able', 'joey'];
  return {
    id: gameId(seed, 'paris', roster, version),
    seed,
    roster,
    map: 'paris',
    result: { winner: 'able', cycles: 5, phases: 10, kills: {}, placements: [] },
    createdAt: '',
  };
};

/** Stand-in for the shared Supabase table. `allowDelete` = whether the table has a delete policy. */
class FakeShared implements GameStore {
  readonly kind = 'supabase' as const;
  rows: GameRecord[] = [];
  constructor(private allowDelete: boolean) {}
  async save(r: GameRecord) {
    if (!this.rows.some((x) => x.id === r.id)) this.rows.unshift(r);
  }
  async list(limit = 20) {
    return this.rows.slice(0, limit);
  }
  async get(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async remove(ids: string[]) {
    // like Supabase without a policy: no error, nothing deleted
    if (this.allowDelete) this.rows = this.rows.filter((r) => !ids.includes(r.id));
  }
}

beforeEach(() => mem.clear());

describe('engine version of saved games', () => {
  it('is recovered from the game id for the current engine; other versions are unknown', () => {
    expect(recordEngineVersion(record('a'))).toBe(ENGINE_VERSION);
    expect(recordEngineVersion(record('b', 1))).toBe(1);
    expect(recordEngineVersion(record('c', OTHER))).toBeNull(); // e.g. a pre-release development build
    expect(recordEngineVersion({ ...record('d'), id: 'not-a-game-id' })).toBeNull();
  });

  it('flags games from any other engine version as outdated', () => {
    expect(isOutdated(record('a'))).toBe(false);
    expect(isOutdated(record('b', OTHER))).toBe(true);
  });

  it('a freshly played game is on the current engine', () => {
    const log = simulate({ seed: 'storage', mapId: 'tokyo', roster: ['satang', 'pann', 'able', 'joey'] });
    expect(recordEngineVersion(recordFromLog(log))).toBe(ENGINE_VERSION);
  });
});

describe('deleting past games', () => {
  it('localStorage: removes exactly the chosen games', async () => {
    const store = new LocalStore();
    for (const s of ['a', 'b', 'c']) await store.save(record(s));
    await store.remove([record('b').id]);
    expect((await store.list()).map((r) => r.seed)).toEqual(['c', 'a']);
  });

  it('localStorage-only mode deletes for real', async () => {
    const local = new LocalStore();
    const store = new ResilientStore(local, local);
    for (const s of ['a', 'b']) await store.save(record(s));
    await store.remove([record('a').id]);
    expect((await store.list()).map((r) => r.seed)).toEqual(['b']);
    expect(mem.has('kk-hidden-games')).toBe(false); // nothing to hide
  });

  it('shared history without a delete policy: hidden on this device, still in the shared table', async () => {
    const shared = new FakeShared(false);
    const store = new ResilientStore(shared, new LocalStore());
    for (const s of ['a', 'b', 'c']) await store.save(record(s));
    await store.remove([record('b').id]);
    expect((await store.list()).map((r) => r.seed)).toEqual(['c', 'a']);
    expect(shared.rows.map((r) => r.seed)).toEqual(['c', 'b', 'a']); // other devices still see it
  });

  it('shared history with a delete policy: deleted for everyone', async () => {
    const shared = new FakeShared(true);
    const store = new ResilientStore(shared, new LocalStore());
    for (const s of ['a', 'b']) await store.save(record(s));
    await store.remove([record('a').id]);
    expect(shared.rows.map((r) => r.seed)).toEqual(['b']);
  });

  it('hidden games do not leave the list short, and replaying one brings it back', async () => {
    const shared = new FakeShared(false);
    const store = new ResilientStore(shared, new LocalStore());
    for (let i = 0; i < 25; i++) await store.save(record(`g${i}`));
    await store.remove([record('g24').id, record('g23').id]);
    const list = await store.list(20);
    expect(list).toHaveLength(20);
    expect(list.map((r) => r.seed)).not.toContain('g24');
    await store.save(record('g24'));
    expect((await store.list(20)).map((r) => r.seed)).toContain('g24');
  });

  it('can delete every outdated game in one go', async () => {
    const local = new LocalStore();
    const store = new ResilientStore(local, local);
    for (const [s, v] of [['old1', OTHER], ['new1', ENGINE_VERSION], ['old2', OTHER + 4]] as const) await store.save(record(s, v));
    const all = await store.list(200);
    await store.remove(all.filter(isOutdated).map((r) => r.id));
    expect((await store.list()).map((r) => r.seed)).toEqual(['new1']);
  });
});

describe('clearing history and cached narration', () => {
  const cache = (id: string) => {
    for (const lang of ['en', 'th']) for (const sid of ['p0-s1', 'p3-s12']) localStorage.setItem(narrationCacheKey(lang, id, sid), '{"text":"…","source":"ai"}');
  };
  const cacheKeys = () => [...mem.keys()].filter((k) => k.startsWith('kk-narr:'));

  it('deleting one game also removes its cached AI narration (both languages), and nothing else', async () => {
    const local = new LocalStore();
    const store = new ResilientStore(local, local);
    const [a, b] = [record('a'), record('b')];
    for (const r of [a, b]) {
      await store.save(r);
      cache(r.id);
    }
    localStorage.setItem('kk-lang', 'th');
    await store.remove([a.id]);
    expect((await store.list()).map((r) => r.seed)).toEqual(['b']);
    expect(cacheKeys()).toHaveLength(4);
    expect(cacheKeys().every((k) => k.includes(`:${b.id}:`))).toBe(true);
    expect(localStorage.getItem('kk-lang')).toBe('th'); // settings untouched
  });

  it('clear all removes every game and all cached narration, but keeps settings', async () => {
    const local = new LocalStore();
    const store = new ResilientStore(local, local);
    for (const s of ['a', 'b', 'c']) {
      await store.save(record(s));
      cache(record(s).id);
    }
    localStorage.setItem('kk-lang', 'th');
    localStorage.setItem('kk-theme', 'light');
    localStorage.setItem('kk-setup', '{"sel":["able"],"map":"paris"}');
    await store.clear();
    expect(await store.list()).toEqual([]);
    expect(cacheKeys()).toEqual([]);
    expect(mem.has('kk-games')).toBe(false);
    expect([localStorage.getItem('kk-lang'), localStorage.getItem('kk-theme')]).toEqual(['th', 'light']);
    expect(localStorage.getItem('kk-setup')).not.toBeNull();
  });

  it('clear all with shared history: local copies go, shared games are hidden here but never deleted', async () => {
    const shared = new FakeShared(true); // even with a delete policy, Clear all must not delete shared rows
    const store = new ResilientStore(shared, new LocalStore());
    for (const s of ['a', 'b']) await store.save(record(s));
    await store.clear();
    expect(await store.list()).toEqual([]);
    expect(shared.rows.map((r) => r.seed)).toEqual(['b', 'a']);
    expect(mem.has('kk-games')).toBe(false);
  });

  it('forgetNarration only touches narration cache keys', () => {
    cache('x1');
    localStorage.setItem('kk-games', '[]');
    localStorage.setItem('kk-narrow-escape', 'not a cache key'); // similar prefix, different key
    forgetNarration(['x1']);
    expect(cacheKeys()).toEqual([]);
    expect(localStorage.getItem('kk-games')).toBe('[]');
    expect(localStorage.getItem('kk-narrow-escape')).toBe('not a cache key');
  });
});
