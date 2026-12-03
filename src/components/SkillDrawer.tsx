import { useEffect } from 'react';
import { BALANCE } from '../engine/config';
import type { CharacterDef } from '../engine/types';
import { vecnaOdds } from '../engine/skills';
import { effectLabel, skillDescription, useT, type MsgKey } from '../i18n';
import { Avatar, ProfileQuote, SkillTags } from './common';

const pct = (v: number) => `${Math.round(v * 10000) / 100}%`;

/** Exact per-use odds of Vecna Shot, computed from the same rule the engine uses. */
function VecnaOdds({ name }: { name: string }) {
  const { t } = useT();
  const o = vecnaOdds();
  return (
    <>
      <h3>{t('drawer.odds')}</h3>
      <p className="small">
        {t('drawer.vecnaOdds', {
          name,
          nothing: pct(o.nothing),
          damage: pct(o.damage),
          target: pct(o.nat20 + o.target_nat1),
          self: pct(o.self_nat1),
          both: pct(o.both_nat1),
        })}
      </p>
    </>
  );
}

export default function SkillDrawer({ c, onClose }: { c: CharacterDef | null; onClose: () => void }) {
  const { t, lang } = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!c) return null;
  const s = c.skill;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('drawer.dialog', { name: c.name })}>
        <button className="drawer-close" onClick={onClose} aria-label={t('drawer.close')}>
          ✕
        </button>
        <div className="drawer-head">
          <Avatar c={c} size={64} />
          <div>
            <h2>{c.name}</h2>
            <div className="muted">{s.name}</div>
          </div>
        </div>
        <ProfileQuote id={c.id} />
        <SkillTags tags={s.tags} />
        <p>{skillDescription(s.id, lang)}</p>
        <dl className="kv">
          <dt>{t('drawer.effect')}</dt>
          <dd>{effectLabel(s.effect, lang)}</dd>
          <dt>{t('drawer.duration')}</dt>
          <dd>{t(`drawer.dur.${s.duration}` as MsgKey)}</dd>
          <dt>{t('drawer.targets')}</dt>
          <dd>
            {/* an area skill with a target cap (No Shower Shot) hits "up to n", not everyone */}
            {s.targets === 'area' && typeof s.modifiers.maxTargets === 'number'
              ? t('drawer.tg.areaUpTo', { n: s.modifiers.maxTargets })
              : t(`drawer.tg.${s.targets}` as MsgKey)}
          </dd>
          <dt>{t('drawer.uses')}</dt>
          <dd>{t('drawer.usesValue')}</dd>
          <dt>{t('drawer.mbti')}</dt>
          <dd>{c.mbti ?? t('drawer.mbtiNone')}</dd>
        </dl>
        {s.effect === 'd20_duel' && <VecnaOdds name={c.name} />}
        <h3>{t('drawer.numbers')}</h3>
        <pre className="numbers">{JSON.stringify(s.modifiers, null, 1).replace(/[{}"]/g, '').replace(/\n\s*\n/g, '\n').trim()}</pre>
        <p className="muted small">
          {t('drawer.footnote', { hp: BALANCE.base.hp })} <code>src/engine/config.ts</code>
        </p>
      </aside>
    </div>
  );
}
