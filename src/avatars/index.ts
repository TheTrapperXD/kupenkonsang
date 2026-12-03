import { DEFAULT_FOCUS, MAX_ZOOM, type AvatarFocus } from './focus';

export { AVATAR_FOCUS, DEFAULT_FOCUS, MAX_ZOOM, avatarFocus, type AvatarFocus } from './focus';

export interface AvatarPhoto {
  /** URL of the optimised WebP (already includes the site's base path) */
  src: string;
  width: number;
  height: number;
}

/**
 * Every raw photo in src/assets/avatars, converted at build time by vite-imagetools: longest side 512px (never
 * upscaled), WebP quality 80, auto-rotated from the EXIF orientation, then ALL metadata (EXIF, GPS, camera, XMP, ICC)
 * stripped. Only the converted file ships; the original never reaches the built site.
 * Upper-case extensions are listed because phones often save `.JPG`.
 */
const files = import.meta.glob<{ src: string; w: number; h: number }>(
  '../assets/avatars/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}',
  {
    eager: true,
    import: 'default',
    query: { w: 512, h: 512, fit: 'inside', format: 'webp', quality: 80, as: 'img' },
  },
);

/** Photo file names found (e.g. "mokun.jpg"), for the tests' typo and duplicate checks. */
export const AVATAR_FILES: string[] = Object.keys(files).map(fileName);

const PHOTOS: Record<string, AvatarPhoto> = {};
for (const [path, img] of Object.entries(files)) PHOTOS[photoId(path)] = { src: img.src, width: img.w, height: img.h };

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** "../assets/avatars/Mokun.JPG" → "mokun" (character ids are lower case). */
export function photoId(path: string): string {
  return fileName(path).replace(/\.[^.]+$/, '').toLowerCase();
}

/** The character's photo, or null if there is none (the coloured-initials circle is used instead). */
export function avatarPhoto(id: string): AvatarPhoto | null {
  return PHOTOS[id] ?? null;
}

// Photos that failed to load in this tab, so other avatars of the same character go straight to the fallback.
const failed = new Set<string>();
export const markAvatarFailed = (src: string) => void failed.add(src);
export const avatarFailed = (src: string) => failed.has(src);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

/**
 * The crop that is actually drawn for a w×h photo: zoom limited to 1–MAX_ZOOM (below 1 the photo couldn't cover the
 * circle), and the centre pulled in from the edges so the visible square never leaves the photo. Values that already
 * fit come back unchanged; anything non-numeric falls back to DEFAULT_FOCUS.
 */
export function clampFocus(f: AvatarFocus, w: number, h: number): AvatarFocus {
  const zoom = clamp(finite(f.zoom, DEFAULT_FOCUS.zoom), 1, MAX_ZOOM);
  const side = Math.min(w, h) / zoom; // the visible square, in photo pixels
  const halfX = (side / w) * 50; // half of it, in percent of the photo's width / height
  const halfY = (side / h) * 50;
  return { x: clamp(finite(f.x, DEFAULT_FOCUS.x), halfX, 100 - halfX), y: clamp(finite(f.y, DEFAULT_FOCUS.y), halfY, 100 - halfY), zoom };
}

/**
 * Where to draw a w×h photo inside a round avatar, in fractions of the circle's diameter (multiply by 100 for CSS %,
 * by the diameter for SVG): scaled so its short side spans the circle × zoom, and shifted so the focus point lands on
 * the centre. After clamping, the photo always covers the whole circle: left/top ≤ 0, right/bottom edges ≥ 1.
 * The HTML avatar, the SVG map token and the focus picker all draw with this, so they show the same crop.
 */
export function avatarCrop(w: number, h: number, f: AvatarFocus): { left: number; top: number; width: number; height: number } {
  const c = clampFocus(f, w, h);
  const short = Math.min(w, h);
  const width = (w / short) * c.zoom;
  const height = (h / short) * c.zoom;
  return { left: 0.5 - (c.x / 100) * width, top: 0.5 - (c.y / 100) * height, width, height };
}
