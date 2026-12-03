import { describe, expect, it } from 'vitest';
import { CHARACTERS, MAPS, MAX_PLAYERS, MIN_PLAYERS } from '..';
import { Rng, mulberry32 } from '../rng';
import { simulate } from '../simulate';

const ALL = CHARACTERS.map((c) => c.id);

describe('seeded RNG', () => {
  it('mulberry32 produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('string seeds are stable', () => {
    const a = new Rng('cornucopia');
    const b = new Rng('cornucopia');
    expect(Array.from({ length: 20 }, () => a.int(1, 1000))).toEqual(Array.from({ length: 20 }, () => b.int(1, 1000)));
  });
});

describe('determinism: same seed + roster + map = identical game', () => {
  it.each(MAPS.map((m) => m.id))('map %s', (mapId) => {
    const input = { seed: `det-${mapId}`, mapId, roster: ALL };
    const a = simulate(input);
    const b = simulate(input);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('is identical across many random rosters', () => {
    const rng = new Rng('det-rosters');
    for (let i = 0; i < 40; i++) {
      const roster = rng.sample(ALL, rng.int(MIN_PLAYERS, MAX_PLAYERS));
      const mapId = rng.pick(MAPS).id;
      const a = simulate({ seed: `r${i}`, mapId, roster });
      const b = simulate({ seed: `r${i}`, mapId, roster });
      expect(b).toEqual(a);
    }
  });

  it('different seeds produce different games', () => {
    const a = simulate({ seed: 'alpha', mapId: 'tokyo', roster: ALL });
    const b = simulate({ seed: 'beta', mapId: 'tokyo', roster: ALL });
    expect(JSON.stringify(a.phases)).not.toBe(JSON.stringify(b.phases));
  });

  it('does not depend on Math.random', () => {
    const orig = Math.random;
    try {
      const a = simulate({ seed: 'no-math-random', mapId: 'paris', roster: ALL });
      Math.random = () => 0.123;
      const b = simulate({ seed: 'no-math-random', mapId: 'paris', roster: ALL });
      expect(b).toEqual(a);
    } finally {
      Math.random = orig;
    }
  });
});
