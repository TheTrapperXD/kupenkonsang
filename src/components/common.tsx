import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { avatarCrop, avatarFailed, avatarFocus, avatarPhoto, markAvatarFailed, type AvatarFocus } from '../avatars';
import { CHARACTER_BY_ID, MAX_PLAYERS, MIN_PLAYERS } from '../engine/data/characters';
import { MAP_BY_ID } from '../engine/data/maps';
import { ENGINE_VERSION, simulate } from '../engine/simulate';
import type { CharacterDef, GameLog, SkillTag } from '../engine/types';
import { charQuote, useT, type MsgKey } from '../i18n';
import { gameId } from '../storage';

/** Width of the ring around every avatar, photo or initials, in px. It sits outside the circle. */
export const AVATAR_RING = 2;

/**
 * A tribute's round avatar: their photo (src/assets/avatars, cropped by src/avatars/focus.ts) or, with no photo or
 * if it fails to load, coloured initials. The box is always exactly size × size, so nothing shifts when it loads.
 * `focus` overrides the configured crop (used by the dev focus picker).
 */
export function Avatar({ c, size = 44, dim = false, focus }: { c: CharacterDef; size?: number; dim?: boolean; focus?: AvatarFocus }) {
  const photo = avatarPhoto(c.id);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (photo && failedSrc !== photo.src && !avatarFailed(photo.src)) {
    // the photo is placed (not object-fit) so it always covers the circle, centred on the focus point
    const crop = avatarCrop(photo.width, photo.height, focus ?? avatarFocus(c.id));
    const pct = (v: number) => `${v * 100}%`;
    return (
      // nothing is painted behind the photo; the character colour is only the ring, outside the circle
      <span className={`avatar avatar-photo ${dim ? 'avatar-dim' : ''}`} style={{ width: size, height: size, boxShadow: `0 0 0 ${AVATAR_RING}px ${c.color}` }}>
        <img
          src={photo.src}
          alt={c.name}
          width={Math.round(crop.width * size)}
          height={Math.round(crop.height * size)}
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ left: pct(crop.left), top: pct(crop.top), width: pct(crop.width), height: pct(crop.height) }}
          onError={() => {
            markAvatarFailed(photo.src);
            setFailedSrc(photo.src);
          }}
        />
      </span>
    );
  }
  const initials = c.name.length <= 2 ? c.name : c.name.slice(0, 2);
  const light = isLight(c.color);
  return (
    <span
      className={`avatar ${dim ? 'avatar-dim' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.38, background: c.color, color: light ? '#1a1410' : '#fff' }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
}

/** The character's profile quote, in the current language. */
export function ProfileQuote({ id, className = '' }: { id: string; className?: string }) {
  const { lang } = useT();
  const text = charQuote(id, lang);
  if (!text) return null;
  return <blockquote className={`profile-quote ${className}`}>“{text}”</blockquote>;
}

export function SkillTags({ tags }: { tags: SkillTag[] }) {
  const { t: tr } = useT();
  return (
    <span className="tags">
      {tags.map((t) => (
        <span key={t} className={`tag tag-${t}`}>
          {tr(`tag.${t}` as MsgKey)}
        </span>
      ))}
    </span>
  );
}

export function HpBar({ hp, max }: { hp: number; max: number }) {
  const r = Math.max(0, Math.min(1, hp / max));
  return (
    <span className="hpbar" title={`${hp}/${max} HP`}>
      <span className="hpbar-fill" style={{ width: `${r * 100}%`, background: r > 0.6 ? 'var(--ok)' : r > 0.3 ? 'var(--warn)' : 'var(--bad)' }} />
    </span>
  );
}

interface GameParams {
  seed: string;
  map: string;
  roster: string[];
  /** engine version the link was made with (`v=`); null = link made before versions were added to URLs */
  version: number | null;
  error: string | null;
}

export function useGameParams(): GameParams {
  const [sp] = useSearchParams();
  const seed = sp.get('seed') ?? '';
  const map = sp.get('map') ?? '';
  const roster = (sp.get('roster') ?? '').split(',').filter(Boolean);
  const v = Number(sp.get('v'));
  const version = sp.get('v') !== null && Number.isInteger(v) && v > 0 ? v : null;
  let error: string | null = null;
  if (!seed) error = 'err.seed';
  else if (!MAP_BY_ID[map]) error = 'err.map';
  else if (roster.length < MIN_PLAYERS || roster.length > MAX_PLAYERS) error = 'err.rosterSize';
  else if (roster.some((r) => !CHARACTER_BY_ID[r])) error = 'err.unknownTribute';
  else if (new Set(roster).size !== roster.length) error = 'err.duplicates';
  return { seed, map, roster, version, error };
}

/** Errors are message keys (see i18n) or, for unexpected engine errors, raw text. */
export function useErrorText(error: string | null, map: string): string {
  const { t } = useT();
  if (!error) return '';
  return error.startsWith('err.') ? t(error as MsgKey, { map, min: MIN_PLAYERS, max: MAX_PLAYERS }) : error;
}

export function useSimulation(p: GameParams): { log: GameLog | null; id: string; error: string | null } {
  return useMemo(() => {
    if (p.error) return { log: null, id: '', error: p.error };
    try {
      return { log: simulate({ seed: p.seed, mapId: p.map, roster: p.roster }), id: gameId(p.seed, p.map, p.roster), error: null };
    } catch (e) {
      return { log: null, id: '', error: e instanceof Error ? e.message : String(e) };
    }
  }, [p.seed, p.map, p.roster.join(','), p.error]);
}

/** Link query for a game. `version` = the engine it was played on (current by default; null leaves it out). */
export function gameQuery(seed: string, map: string, roster: string[], version: number | null = ENGINE_VERSION): string {
  const q = new URLSearchParams({ seed, map, roster: roster.join(',') });
  if (version !== null) q.set('v', String(version));
  return q.toString();
}

/**
 * Replays always run on the current engine. When a link (or saved game) comes from another engine version,
 * say so: the dice and the outcome will differ from the game that was originally played.
 */
export function OutdatedNotice({ version }: { version: number | null }) {
  const { t } = useT();
  if (version === ENGINE_VERSION) return null;
  return (
    <div className="warn outdated-notice" role="note">
      {version === null ? t('outdated.unknown', { current: ENGINE_VERSION }) : t('outdated.link', { v: version, current: ENGINE_VERSION })}
    </div>
  );
}

export const SCENARIO_ICON: Record<string, string> = {
  fight: '⚔️',
  ambush: '🗡️',
  betrayal: '🐍',
  alliance: '🤝',
  avoid: '👀',
  loot: '🎒',
  solo: '🏕️',
  hazard: '⚠️',
  supply: '🪂',
  zone_closed: '🚧',
  draft: '🤓',
  cramp: '🦵',
  gamemaker: '📢',
};

export const scenarioLabelKey = (type: string) => `scenario.${type}` as MsgKey;
