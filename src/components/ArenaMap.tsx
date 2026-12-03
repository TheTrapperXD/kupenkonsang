import { useId, useState } from 'react';
import { avatarCrop, avatarFailed, avatarFocus, avatarPhoto, markAvatarFailed } from '../avatars';
import { CHARACTER_BY_ID } from '../engine/data/characters';
import type { MapDef } from '../engine/types';
import { mapText, useT, zoneLabel, type MsgKey } from '../i18n';

interface Props {
  map: MapDef;
  positions: Record<string, string>;
  alive: string[];
  closed: string[];
  highlight?: string | null;
}

/** Radius of a tribute marker, in map units (the map is 100 × 100). */
const TOKEN_R = 1.9;
/** Width of the coloured ring around a photo marker, in map units (about 1.5px at the usual map size). */
const TOKEN_RING = 0.5;

/** Simple SVG graph of the arena with tribute markers (their avatar photo, or their colour). */
export default function ArenaMap({ map, positions, alive, closed, highlight }: Props) {
  const { t, lang } = useT();
  // clipPath ids must be unique on the page; React's ids contain characters that don't belong in url(#…)
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const byZone: Record<string, string[]> = {};
  for (const id of alive) (byZone[positions[id]] ??= []).push(id);
  const zone = (id: string) => map.zones.find((z) => z.id === id)!;
  const edges: [string, string][] = [];
  for (const z of map.zones) for (const n of z.adjacent) if (z.id < n) edges.push([z.id, n]);
  const X = (v: number) => 8 + v * 0.84;
  const Y = (v: number) => 8 + v * 0.84;

  return (
    <svg viewBox="0 0 100 100" className="arena-map" role="img" aria-label={t('viewer.mapAria', { map: mapText(map, lang).name })}>
      {edges.map(([a, b]) => {
        const za = zone(a);
        const zb = zone(b);
        const off = closed.includes(a) || closed.includes(b);
        return <line key={`${a}-${b}`} x1={X(za.x)} y1={Y(za.y)} x2={X(zb.x)} y2={Y(zb.y)} className={`edge ${off ? 'edge-off' : ''}`} />;
      })}
      {map.zones.map((z) => {
        const isClosed = closed.includes(z.id);
        const here = byZone[z.id] ?? [];
        const r = 7;
        const zName = zoneLabel(map.id, z.id, lang) ?? z.name;
        const terrain = z.terrain.map((x) => t(`terrain.${x}` as MsgKey)).join(', ');
        return (
          <g key={z.id} className={`zone ${isClosed ? 'zone-closed' : ''} ${highlight === z.id ? 'zone-hl' : ''}`}>
            <title>
              {t('viewer.zoneTitle', { zone: zName, terrain, tier: z.lootTier })}
              {isClosed ? ` · ${t('viewer.closed')}` : ''}
            </title>
            <circle cx={X(z.x)} cy={Y(z.y)} r={r} className={z.id === map.startZone ? 'zone-start' : ''} />
            <text x={X(z.x)} y={Y(z.y) + r + 3.6} className="zone-label" textAnchor="middle">
              {zName.length > 22 ? `${zName.slice(0, 20)}…` : zName}
            </text>
            {here.map((id, i) => {
              const a = (i / Math.max(1, here.length)) * Math.PI * 2 - Math.PI / 2;
              const rr = here.length === 1 ? 0 : 4.2;
              const c = CHARACTER_BY_ID[id];
              const cx = X(z.x) + Math.cos(a) * rr;
              const cy = Y(z.y) + Math.sin(a) * rr;
              const photo = avatarPhoto(id);
              const showPhoto = photo && !failed.has(photo.src) && !avatarFailed(photo.src);
              const clipId = `${uid}-tok-${id}`;
              if (!showPhoto) {
                return (
                  <g key={id}>
                    <title>{c.name}</title>
                    <circle cx={cx} cy={cy} r={TOKEN_R} fill={c.color} className="token" />
                  </g>
                );
              }
              // same crop as the HTML avatar (avatarCrop), in map units; nothing is drawn under the photo
              const d = TOKEN_R * 2;
              const crop = avatarCrop(photo.width, photo.height, avatarFocus(id));
              return (
                <g key={id}>
                  <title>{c.name}</title>
                  <clipPath id={clipId}>
                    <circle cx={cx} cy={cy} r={TOKEN_R} />
                  </clipPath>
                  <image
                    href={photo.src}
                    x={cx - TOKEN_R + crop.left * d}
                    y={cy - TOKEN_R + crop.top * d}
                    width={crop.width * d}
                    height={crop.height * d}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#${clipId})`}
                    onError={() => {
                      markAvatarFailed(photo.src);
                      setFailed((s) => new Set(s).add(photo.src));
                    }}
                  />
                  {/* the coloured ring sits just outside the photo */}
                  <circle cx={cx} cy={cy} r={TOKEN_R + TOKEN_RING / 2} fill="none" stroke={c.color} strokeWidth={TOKEN_RING} />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
