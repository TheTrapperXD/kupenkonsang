import type { MapDef } from '../../types';
import amazon from './amazon.json';
import bangkok from './bangkok.json';
import cairo from './cairo.json';
import hongkong from './hongkong.json';
import lasvegas from './lasvegas.json';
import madrid from './madrid.json';
import newyork from './newyork.json';
import paris from './paris.json';
import sydney from './sydney.json';
import tokyo from './tokyo.json';

/** The 10 fixed maps, sorted alphabetically (ignoring a leading "The"). */
export const MAPS: MapDef[] = [amazon, bangkok, cairo, hongkong, lasvegas, madrid, newyork, paris, sydney, tokyo] as MapDef[];

export const MAP_BY_ID: Record<string, MapDef> = Object.fromEntries(MAPS.map((m) => [m.id, m]));

export function getMap(id: string): MapDef {
  const m = MAP_BY_ID[id];
  if (!m) throw new Error(`Unknown map: ${id}`);
  return m;
}

export function mapLabel(m: MapDef): string {
  return `${m.name} (${m.country})`;
}

/**
 * Comfortable max roster size before the arena gets crowded: 8-zone maps fit the full 15-tribute roster, 7-zone maps 13.
 * (Rechecked for v6: a 15-tribute game plays like a capacity-sized one on every map — same cycles, Showdown rate and Day 1 defeats.)
 */
export function mapCapacity(m: MapDef): number {
  return m.zones.length * 2 - 1;
}
