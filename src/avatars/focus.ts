/**
 * Avatar crop settings: the one place to tune how each photo sits in its circle. Photos themselves live in
 * src/assets/avatars/<character-id>.<jpg|png|webp> (see README → Avatars).
 *
 *   x, y  the point of the photo (in percent: 0 = left / top, 100 = right / bottom) that sits at the CENTRE of the
 *         circle. Put it between the eyes and the mouth, i.e. the middle of the face.
 *   zoom  how much of the photo the circle shows: 1 = a square as wide as the photo's short side (portrait: the full
 *         width), 2 = half that, so everything looks twice as big. For a head that fills ~70% of the circle:
 *         zoom ≈ 0.7 × (photo's short side) ÷ (head height, hair to chin, in the same units).
 *
 * Values are clamped when drawn (src/avatars/index.ts → clampFocus): zoom to 1–MAX_ZOOM, and x / y so the circle
 * never runs off the edge of the photo. Leave a character out, or a field, to use DEFAULT_FOCUS.
 * The dev-only focus picker (`npm run dev`, then #/dev/avatars) prints lines you can paste here.
 */
export interface AvatarFocus {
  x: number;
  y: number;
  zoom: number;
}

/** For photos without their own entry: a face-friendly crop slightly above the middle, zoomed in. */
export const DEFAULT_FOCUS: AvatarFocus = { x: 50, y: 30, zoom: 1.6 };

/** Beyond this, a 512px photo gets too soft in the larger avatars. */
export const MAX_ZOOM = 4;

export const AVATAR_FOCUS: Record<string, Partial<AvatarFocus>> = {
  // These photos are already cropped squares (cut from the full originals, which are kept outside the repo), so the
  // circle simply shows the whole square, centred. Satang, Fight, Tahto, Pann, JJ, Vincent, Max, Teno, Mark, Titan and
  // Weem: head and shoulders. Mokun: upper body, head down to the waist. Able: a two-person selfie, both faces inside
  // the circle. Jonathan: face only (a close-up story screenshot; the head is wider than the photo). Joey: his whole
  // climbing pose, seen from behind on the wall.
  satang: { x: 50, y: 50, zoom: 1 },
  joey: { x: 50, y: 50, zoom: 1 },
  mark: { x: 50, y: 50, zoom: 1 },
  titan: { x: 50, y: 50, zoom: 1 },
  jonathan: { x: 50, y: 50, zoom: 1 },
  weem: { x: 50, y: 50, zoom: 1 },
  jj: { x: 50, y: 50, zoom: 1 },
  vincent: { x: 50, y: 50, zoom: 1 },
  max: { x: 50, y: 50, zoom: 1 },
  teno: { x: 50, y: 50, zoom: 1 },
  able: { x: 50, y: 50, zoom: 1 },
  pann: { x: 50, y: 50, zoom: 1 },
  fight: { x: 50, y: 50, zoom: 1 },
  mokun: { x: 50, y: 50, zoom: 1 },
  tahto: { x: 50, y: 50, zoom: 1 },
};

/** The configured crop for one character: their entry in AVATAR_FOCUS, with DEFAULT_FOCUS filling any gaps. */
export function avatarFocus(id: string): AvatarFocus {
  return { ...DEFAULT_FOCUS, ...AVATAR_FOCUS[id] };
}
