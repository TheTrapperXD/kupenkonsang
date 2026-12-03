import { describe, expect, it } from 'vitest';
import { ITEMS, MAPS, mapLabel } from '..';
import { BALANCE } from '../config';

describe('maps', () => {
  it('has the 10 fixed maps in alphabetical order', () => {
    expect(MAPS.map(mapLabel)).toEqual([
      'The Amazon (Brazil)',
      'Bangkok (Thailand)',
      'Cairo (Egypt)',
      'Hong Kong (SAR of China)',
      'Las Vegas (USA)',
      'Madrid (Spain)',
      'New York (USA)',
      'Paris (France)',
      'Sydney (Australia)',
      'Tokyo (Japan)',
    ]);
  });

  it.each(MAPS.map((m) => [m.id, m] as const))('%s is a valid zone graph', (_id, m) => {
    expect(m.zones.length).toBeGreaterThanOrEqual(6);
    expect(m.zones.length).toBeLessThanOrEqual(8);
    const ids = new Set(m.zones.map((z) => z.id));
    expect(ids.size).toBe(m.zones.length);
    expect(ids.has(m.startZone)).toBe(true);
    for (const z of m.zones) {
      expect(z.adjacent.length).toBeGreaterThan(0);
      for (const n of z.adjacent) {
        expect(ids.has(n)).toBe(true);
        expect(m.zones.find((o) => o.id === n)!.adjacent).toContain(z.id); // symmetric
      }
      expect(z.terrain.length).toBeGreaterThan(0);
      for (const t of z.terrain) expect(BALANCE.terrain).toHaveProperty(t);
      for (const l of z.loot) expect(ITEMS[l.item], l.item).toBeDefined();
      expect(z.hazards.length).toBeGreaterThan(0);
      for (const h of z.hazards) {
        expect(h.chance).toBeGreaterThan(0);
        expect(h.damage[0]).toBeLessThanOrEqual(h.damage[1]);
      }
      expect(z.modifiers.day).toBeDefined();
      expect(z.modifiers.night).toBeDefined();
    }
    // connected
    const seen = new Set([m.startZone]);
    const q = [m.startZone];
    while (q.length) {
      const cur = q.shift()!;
      for (const n of m.zones.find((z) => z.id === cur)!.adjacent) {
        if (!seen.has(n)) {
          seen.add(n);
          q.push(n);
        }
      }
    }
    expect(seen.size).toBe(m.zones.length);
  });
});
