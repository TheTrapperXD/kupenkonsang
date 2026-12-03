import { describe, expect, it } from 'vitest';
import { CHARACTERS, CHARACTER_BY_ID } from '../engine/data/characters';
import { AVATAR_FILES, AVATAR_FOCUS, DEFAULT_FOCUS, MAX_ZOOM, avatarCrop, avatarFocus, avatarPhoto, clampFocus, photoId } from '.';

describe('avatar photos', () => {
  it('every character resolves to an optimised photo or to the initials fallback (null)', () => {
    for (const c of CHARACTERS) {
      const p = avatarPhoto(c.id);
      if (p === null) continue;
      expect(typeof p.src, c.id).toBe('string');
      expect(p.src.length, c.id).toBeGreaterThan(0);
      expect(p.width, c.id).toBeGreaterThan(0);
      expect(p.height, c.id).toBeGreaterThan(0);
      // resized at build time: longest side at most 512px
      expect(Math.max(p.width, p.height), c.id).toBeLessThanOrEqual(512);
    }
  });

  it('every photo file is named after a character, once', () => {
    const ids = AVATAR_FILES.map((f) => photoId(f));
    for (const [i, id] of ids.entries()) expect(CHARACTER_BY_ID[id], `src/assets/avatars/${AVATAR_FILES[i]} matches no character id`).toBeDefined();
    expect(new Set(ids).size, `two photos for one character: ${AVATAR_FILES.join(', ')}`).toBe(ids.length);
  });

  it('file names map to ids case-insensitively, whatever the extension', () => {
    expect(photoId('../assets/avatars/Mokun.JPG')).toBe('mokun');
    expect(photoId('../assets/avatars/jj.webp')).toBe('jj');
  });
});

describe('avatar focus', () => {
  it('defaults to a face-friendly crop: x 50, y 30, zoom 1.6', () => {
    expect(DEFAULT_FOCUS).toEqual({ x: 50, y: 30, zoom: 1.6 });
    // an id without an entry gets exactly the default (every tribute has an entry now, so use one that doesn't)
    expect('no-such-tribute' in AVATAR_FOCUS).toBe(false);
    expect(avatarFocus('no-such-tribute')).toEqual(DEFAULT_FOCUS);
  });

  it('only names real characters', () => {
    for (const id of Object.keys(AVATAR_FOCUS)) expect(CHARACTER_BY_ID[id], `AVATAR_FOCUS.${id}`).toBeDefined();
  });

  it('every configured value is valid: x and y within 0-100, zoom within 1-MAX_ZOOM', () => {
    for (const c of CHARACTERS) {
      const f = avatarFocus(c.id);
      for (const k of ['x', 'y'] as const) {
        expect(Number.isFinite(f[k]), `${c.id}.${k}`).toBe(true);
        expect(f[k], `${c.id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(f[k], `${c.id}.${k}`).toBeLessThanOrEqual(100);
      }
      expect(Number.isFinite(f.zoom), `${c.id}.zoom`).toBe(true);
      expect(f.zoom, `${c.id}.zoom`).toBeGreaterThanOrEqual(1);
      expect(f.zoom, `${c.id}.zoom`).toBeLessThanOrEqual(MAX_ZOOM);
    }
  });

  it('every real photo is drawn with its configured crop as-is (no silent clamping)', () => {
    for (const c of CHARACTERS) {
      const p = avatarPhoto(c.id);
      if (!p) continue;
      expect(clampFocus(avatarFocus(c.id), p.width, p.height), `${c.id}: the configured crop runs off the photo`).toEqual(avatarFocus(c.id));
    }
  });
});

describe('avatar crop', () => {
  const portrait = [288, 512] as const; // a 9:16 phone photo after the build-time resize

  it('puts the focus point at the centre of the circle', () => {
    const f = { x: 61, y: 33.5, zoom: 2.2 };
    const r = avatarCrop(...portrait, f);
    expect(r.left + (r.width * f.x) / 100).toBeCloseTo(0.5);
    expect(r.top + (r.height * f.y) / 100).toBeCloseTo(0.5);
    // zoom 2.2 on a portrait: the circle shows 1/2.2 of the width
    expect(r.width).toBeCloseTo(2.2);
    expect(r.height).toBeCloseTo(2.2 * (512 / 288));
  });

  it('clamps zoom to 1-MAX_ZOOM and falls back to the default for non-numbers', () => {
    expect(clampFocus({ x: 50, y: 50, zoom: 0.5 }, 512, 512).zoom).toBe(1);
    expect(clampFocus({ x: 50, y: 50, zoom: 99 }, 512, 512).zoom).toBe(MAX_ZOOM);
    expect(clampFocus({ x: NaN, y: Infinity, zoom: NaN }, ...portrait)).toEqual(DEFAULT_FOCUS);
  });

  it('pulls the focus in from the edges so the circle stays on the photo', () => {
    // square photo at zoom 2: the circle is half the photo wide, so its centre can go from 25% to 75%
    expect(clampFocus({ x: 0, y: 100, zoom: 2 }, 512, 512)).toEqual({ x: 25, y: 75, zoom: 2 });
    expect(clampFocus({ x: 30, y: 60, zoom: 2 }, 512, 512)).toEqual({ x: 30, y: 60, zoom: 2 }); // fits: unchanged
    // portrait at zoom 1: the full width is visible, so x is pinned to the middle
    expect(clampFocus({ x: 10, y: 50, zoom: 1 }, ...portrait).x).toBe(50);
  });

  it('never leaves a gap: the photo covers the whole circle at any focus and zoom, without stretching', () => {
    const sizes = [[288, 512], [384, 512], [512, 512], [512, 384], [512, 288], [512, 100]];
    const zooms = [-1, 0, 0.5, 1, 1.6, 2.2, 4, 10, NaN];
    const coords = [-50, 0, 3, 30, 50, 97, 100, 150, NaN];
    for (const [w, h] of sizes)
      for (const zoom of zooms)
        for (const x of coords)
          for (const y of coords) {
            const r = avatarCrop(w, h, { x, y, zoom });
            const at = `${w}x${h} x=${x} y=${y} zoom=${zoom}`;
            expect(r.left, at).toBeLessThanOrEqual(1e-9);
            expect(r.top, at).toBeLessThanOrEqual(1e-9);
            expect(r.left + r.width, at).toBeGreaterThanOrEqual(1 - 1e-9);
            expect(r.top + r.height, at).toBeGreaterThanOrEqual(1 - 1e-9);
            expect(r.width / r.height, at).toBeCloseTo(w / h);
          }
  });
});
