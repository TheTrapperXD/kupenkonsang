import type { ItemDef, ItemKind } from '../types';

const list: ItemDef[] = [
  // ---- generic weapons ----
  { id: 'stick', name: 'Sturdy Stick', kind: 'weapon', tier: 1, attack: 1 },
  { id: 'knife', name: 'Pocket Knife', kind: 'weapon', tier: 1, attack: 2 },
  { id: 'pipe', name: 'Lead Pipe', kind: 'weapon', tier: 1, attack: 2 },
  { id: 'slingshot', name: 'Slingshot', kind: 'weapon', tier: 1, attack: 1, hit: 0.05 },
  { id: 'machete', name: 'Machete', kind: 'weapon', tier: 2, attack: 4 },
  { id: 'spear', name: 'Spear', kind: 'weapon', tier: 2, attack: 3, hit: 0.04 },
  { id: 'bow', name: 'Recurve Bow', kind: 'weapon', tier: 2, attack: 3, hit: 0.06 },
  { id: 'trident', name: 'Trident', kind: 'weapon', tier: 3, attack: 5, hit: 0.04 },
  { id: 'compound_bow', name: 'Compound Bow', kind: 'weapon', tier: 3, attack: 4, hit: 0.08 },
  { id: 'katana', name: 'Katana', kind: 'weapon', tier: 3, attack: 5 },
  // ---- generic armor ----
  { id: 'jacket', name: 'Padded Jacket', kind: 'armor', tier: 1, defense: 1 },
  { id: 'helmet', name: 'Bike Helmet', kind: 'armor', tier: 1, defense: 1 },
  { id: 'vest', name: 'Kevlar Vest', kind: 'armor', tier: 2, defense: 2 },
  { id: 'riot_shield', name: 'Riot Shield', kind: 'armor', tier: 3, defense: 3 },
  // ---- generic survival ----
  { id: 'water', name: 'Water Bottle', kind: 'survival', tier: 1, heal: 8 },
  { id: 'snack', name: 'Energy Bar', kind: 'survival', tier: 1, heal: 10 },
  { id: 'bandages', name: 'Bandages', kind: 'survival', tier: 2, heal: 18 },
  { id: 'medkit', name: 'First-Aid Kit', kind: 'survival', tier: 3, heal: 30 },
  { id: 'sponsor_gift', name: 'Sponsor Care Package', kind: 'survival', tier: 3, heal: 40 },
  // ---- themed (city flavour) ----
  { id: 'machete_vine', name: 'Vine-Wrapped Machete', kind: 'weapon', tier: 2, attack: 4 },
  { id: 'blowgun', name: 'Blowgun', kind: 'weapon', tier: 2, attack: 2, hit: 0.08 },
  { id: 'acai', name: 'Acai Bowl', kind: 'survival', tier: 1, heal: 12 },
  { id: 'muay_wraps', name: 'Muay Thai Hand Wraps', kind: 'weapon', tier: 1, attack: 2, hit: 0.03 },
  { id: 'tuktuk_wrench', name: 'Tuk-Tuk Wrench', kind: 'weapon', tier: 2, attack: 3 },
  { id: 'mango_rice', name: 'Mango Sticky Rice', kind: 'survival', tier: 1, heal: 12 },
  { id: 'khopesh', name: 'Bronze Khopesh', kind: 'weapon', tier: 3, attack: 5 },
  { id: 'scarab', name: 'Scarab Amulet', kind: 'armor', tier: 2, defense: 2 },
  { id: 'dim_sum', name: 'Dim Sum Basket', kind: 'survival', tier: 1, heal: 12 },
  { id: 'neon_baton', name: 'Neon Sign Baton', kind: 'weapon', tier: 2, attack: 3 },
  { id: 'poker_chips', name: 'Weighted Poker Chips', kind: 'weapon', tier: 1, attack: 1, hit: 0.05 },
  { id: 'elvis_cape', name: 'Rhinestone Cape', kind: 'armor', tier: 2, defense: 2 },
  { id: 'matador_cape', name: "Matador's Cape", kind: 'armor', tier: 2, defense: 2 },
  { id: 'jamon', name: 'Jamón Leg', kind: 'weapon', tier: 1, attack: 2 },
  { id: 'bagel', name: 'Everything Bagel', kind: 'survival', tier: 1, heal: 10 },
  { id: 'subway_rail', name: 'Bent Subway Rail', kind: 'weapon', tier: 2, attack: 4 },
  { id: 'baguette', name: 'Stale Baguette', kind: 'weapon', tier: 1, attack: 1 },
  { id: 'croissant', name: 'Warm Croissant', kind: 'survival', tier: 1, heal: 10 },
  { id: 'boomerang', name: 'Boomerang', kind: 'weapon', tier: 2, attack: 3, hit: 0.07 },
  { id: 'vegemite', name: 'Vegemite Toast', kind: 'survival', tier: 1, heal: 10 },
  { id: 'surfboard', name: 'Surfboard Shield', kind: 'armor', tier: 2, defense: 2 },
  { id: 'bento', name: 'Bento Box', kind: 'survival', tier: 1, heal: 12 },
  { id: 'shinai', name: 'Kendo Shinai', kind: 'weapon', tier: 2, attack: 3, hit: 0.03 },
  // ---- Max's Roblox Shot pool (blocky crafted items) ----
  { id: 'rb_sword1', name: 'Blocky Plank Sword', kind: 'weapon', tier: 1, attack: 3 },
  { id: 'rb_armor1', name: 'Cardboard Brick Armor', kind: 'armor', tier: 1, defense: 1 },
  { id: 'rb_kit1', name: 'Pixel Med-Pack', kind: 'survival', tier: 1, heal: 12 },
  { id: 'rb_sword2', name: 'Classic Linked Sword', kind: 'weapon', tier: 2, attack: 4, hit: 0.03 },
  { id: 'rb_armor2', name: 'Stud-Plated Armor', kind: 'armor', tier: 2, defense: 1 },
  { id: 'rb_kit2', name: 'Bloxy Cola Crate', kind: 'survival', tier: 2, heal: 16 },
  { id: 'rb_sword3', name: 'Rocket Launcher (Blocky)', kind: 'weapon', tier: 3, attack: 4, hit: 0.04 },
  { id: 'rb_armor3', name: 'Admin Forcefield Suit', kind: 'armor', tier: 3, defense: 2 },
  { id: 'rb_kit3', name: 'Golden Pizza Slice', kind: 'survival', tier: 3, heal: 20 },
];

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(list.map((i) => [i.id, i]));

export function item(id: string): ItemDef {
  const it = ITEMS[id];
  if (!it) throw new Error(`Unknown item: ${id}`);
  return it;
}

/** Fixed, bounded pool for Max's Roblox Shot, by zone loot tier. */
export const ROBLOX_POOL: Record<1 | 2 | 3, Record<ItemKind, string>> = {
  1: { weapon: 'rb_sword1', armor: 'rb_armor1', survival: 'rb_kit1' },
  2: { weapon: 'rb_sword2', armor: 'rb_armor2', survival: 'rb_kit2' },
  3: { weapon: 'rb_sword3', armor: 'rb_armor3', survival: 'rb_kit3' },
};

/** Supply drops always contain a tier-3 item. */
export const SUPPLY_DROP_POOL = ['trident', 'compound_bow', 'katana', 'riot_shield', 'medkit', 'sponsor_gift'];

/** Simple value used to compare items of the same kind. */
export function itemValue(id: string): number {
  const it = item(id);
  return (it.attack ?? 0) + (it.hit ?? 0) * 50 + (it.defense ?? 0) * 1.5 + (it.heal ?? 0) / 4;
}
