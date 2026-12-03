/**
 * DEV ONLY: avatar focus picker (`npm run dev`, then open #/dev/avatars). main.tsx only registers it when
 * import.meta.env.DEV is true, so `vite build` drops it and it never ships.
 *
 * Click the middle of the face on the big photo, set the zoom so the head fills about 70% of the circle, check the
 * previews (they are the real Avatar component), then paste the printed lines into AVATAR_FOCUS in
 * src/avatars/focus.ts. The circle drawn on the photo is exactly what the avatars show (same clampFocus maths).
 */
import { useState, type MouseEvent } from 'react';
import { AVATAR_FOCUS, DEFAULT_FOCUS, MAX_ZOOM, avatarFocus, avatarPhoto, clampFocus, type AvatarFocus } from '../avatars';
import { Avatar } from '../components/common';
import { CHARACTERS } from '../engine/data/characters';

/** every avatar size used on the site: victor card, victor banner, roster card, drawer, survivors, tables, chips, feed */
const PREVIEW_SIZES = [96, 72, 70, 64, 26, 22, 20, 18];

// kept here, not in styles.css, so none of it reaches the production stylesheet
const CSS = `
.focus-picker { max-width: 1100px; margin: 0 auto; display: grid; gap: 14px; }
.focus-picker > button { justify-self: start; }
.fp-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.fp-tabs .fp-on { outline: 2px solid var(--accent); }
.fp-main { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 20px; align-items: start; }
@media (max-width: 760px) { .fp-main { grid-template-columns: 1fr; } }
.fp-photo { position: relative; justify-self: start; line-height: 0; overflow: hidden; border-radius: 6px; }
.fp-photo img { max-width: 100%; max-height: 75vh; cursor: crosshair; }
.fp-shade { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.fp-dot { position: absolute; width: 10px; height: 10px; transform: translate(-50%, -50%); border-radius: 50%;
  background: #fff; box-shadow: 0 0 0 2px #000a; pointer-events: none; }
.fp-side { display: grid; gap: 10px; }
.fp-previews { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 4px; }
.fp-row { display: grid; grid-template-columns: 44px 1fr 56px; align-items: center; gap: 8px; }
.fp-out { background: var(--bg-2); border: 1px solid var(--line); padding: 10px; border-radius: 6px; overflow-x: auto; }
`;
const half = (v: number) => Math.round(v * 2) / 2;
const hundredth = (v: number) => Math.round(v * 100) / 100;

function line(id: string, f: AvatarFocus): string {
  return `  ${id}: { x: ${f.x}, y: ${f.y}, zoom: ${f.zoom} },`;
}

export default function FocusPicker() {
  const withPhoto = CHARACTERS.filter((c) => avatarPhoto(c.id));
  const without = CHARACTERS.filter((c) => !avatarPhoto(c.id));
  // what you set (may be outside the photo); `effective` below is what is drawn and printed
  const [focus, setFocus] = useState<Record<string, AvatarFocus>>(() => Object.fromEntries(CHARACTERS.map((c) => [c.id, avatarFocus(c.id)])));
  const [selId, setSelId] = useState(withPhoto[0]?.id ?? null);
  const [copied, setCopied] = useState(false);

  const effective = (id: string): AvatarFocus => {
    const p = avatarPhoto(id)!;
    const c = clampFocus(focus[id], p.width, p.height);
    return { x: half(c.x), y: half(c.y), zoom: hundredth(c.zoom) };
  };
  const sel = withPhoto.find((c) => c.id === selId) ?? null;
  const photo = sel ? avatarPhoto(sel.id) : null;
  const raw = sel ? focus[sel.id] : DEFAULT_FOCUS;
  const f = sel ? effective(sel.id) : DEFAULT_FOCUS;
  const clamped = !!sel && (f.x !== half(raw.x) || f.y !== half(raw.y) || f.zoom !== hundredth(raw.zoom));
  const set = (patch: Partial<AvatarFocus>) => {
    if (!sel) return;
    setFocus((all) => ({ ...all, [sel.id]: { ...all[sel.id], ...patch } }));
    setCopied(false);
  };
  const pick = (e: MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = half(((e.clientX - r.left) / r.width) * 100);
    const y = half(((e.clientY - r.top) / r.height) * 100);
    set({ x, y });
    const p = avatarPhoto(sel!.id)!;
    console.log(line(sel!.id, clampFocus({ ...raw, x, y }, p.width, p.height)));
  };

  // only characters whose crop differs from the default need a line
  const changed = withPhoto.filter((c) => {
    const v = effective(c.id);
    return v.x !== DEFAULT_FOCUS.x || v.y !== DEFAULT_FOCUS.y || v.zoom !== DEFAULT_FOCUS.zoom || c.id in AVATAR_FOCUS;
  });
  const block = changed.map((c) => line(c.id, effective(c.id))).join('\n');
  // the visible circle on the big photo, in photo pixels: centred on the focus, as wide as the short side ÷ zoom
  const win = photo
    ? { cx: (f.x / 100) * photo.width, cy: (f.y / 100) * photo.height, r: Math.min(photo.width, photo.height) / f.zoom / 2 }
    : { cx: 0, cy: 0, r: 0 };

  return (
    <div className="focus-picker">
      <style>{CSS}</style>
      <h1>Avatar focus picker</h1>
      <p className="muted">
        Dev only, not in the built site. Click the middle of the face (between the eyes and the mouth), then set the zoom so the head, hair to chin, fills
        about 70% of the circle. The circle on the photo is exactly what every avatar shows. Paste the lines below into <code>AVATAR_FOCUS</code> in{' '}
        <code>src/avatars/focus.ts</code>. Photos go in <code>src/assets/avatars/&lt;character-id&gt;.jpg</code>.
      </p>

      {withPhoto.length === 0 ? (
        <p>
          No photos yet. Add some to <code>src/assets/avatars/</code> (e.g. <code>mokun.jpg</code>) and this page reloads.
        </p>
      ) : (
        <>
          <div className="fp-tabs" role="tablist">
            {withPhoto.map((c) => (
              <button key={c.id} role="tab" aria-selected={c.id === selId} className={`chip ${c.id === selId ? 'fp-on' : ''}`} onClick={() => setSelId(c.id)}>
                <Avatar c={c} size={26} focus={focus[c.id]} /> {c.name}
              </button>
            ))}
          </div>

          {sel && photo && (
            <div className="fp-main">
              <div className="fp-photo">
                <img src={photo.src} alt={sel.name} onClick={pick} draggable={false} />
                {/* the visible circle, in the photo's own pixels: everything outside it is shaded */}
                <svg className="fp-shade" viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden>
                  <path
                    fillRule="evenodd"
                    fill="#000a"
                    d={`M0 0H${photo.width}V${photo.height}H0Z M${win.cx - win.r} ${win.cy}a${win.r} ${win.r} 0 1 0 ${2 * win.r} 0a${win.r} ${win.r} 0 1 0 ${-2 * win.r} 0Z`}
                  />
                  <circle cx={win.cx} cy={win.cy} r={win.r} fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="fp-dot" style={{ left: `${f.x}%`, top: `${f.y}%` }} aria-hidden />
              </div>
              <div className="fp-side">
                <h2>{sel.name}</h2>
                <div className="fp-previews">
                  {PREVIEW_SIZES.map((s) => (
                    <Avatar key={s} c={sel} size={s} focus={f} />
                  ))}
                </div>
                <label className="fp-row">
                  x <input type="range" min={0} max={100} step={0.5} value={raw.x} onChange={(e) => set({ x: Number(e.target.value) })} /> {f.x}%
                </label>
                <label className="fp-row">
                  y <input type="range" min={0} max={100} step={0.5} value={raw.y} onChange={(e) => set({ y: Number(e.target.value) })} /> {f.y}%
                </label>
                <label className="fp-row">
                  zoom{' '}
                  <input type="range" min={1} max={MAX_ZOOM} step={0.05} value={raw.zoom} onChange={(e) => set({ zoom: hundredth(Number(e.target.value)) })} />{' '}
                  {f.zoom}×
                </label>
                {clamped && <p className="muted small">Kept inside the photo: the circle can't go past its edge.</p>}
                <button className="button" onClick={() => set({ ...DEFAULT_FOCUS })}>
                  Reset to default ({DEFAULT_FOCUS.x}, {DEFAULT_FOCUS.y}, {DEFAULT_FOCUS.zoom}×)
                </button>
                <p className="muted small">
                  Photo: {photo.width} × {photo.height}px (after build-time resize)
                </p>
              </div>
            </div>
          )}

          <h2>Paste into AVATAR_FOCUS</h2>
          <pre className="fp-out">{block || '  // every photo uses the default crop'}</pre>
          <button
            className="button primary"
            onClick={() => {
              void navigator.clipboard?.writeText(block).then(() => setCopied(true));
              console.log(`AVATAR_FOCUS lines:\n${block}`);
            }}
          >
            {copied ? 'Copied' : 'Copy lines'}
          </button>
        </>
      )}

      {without.length > 0 && <p className="muted small">No photo (coloured initials): {without.map((c) => c.name).join(', ')}</p>}
    </div>
  );
}
