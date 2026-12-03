import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CHARACTERS, CHARACTER_BY_ID, MAX_PLAYERS, MIN_PLAYERS } from '../engine/data/characters';
import { MAPS, MAP_BY_ID, mapCapacity } from '../engine/data/maps';
import { randomSeed } from '../engine/rng';
import { ENGINE_VERSION } from '../engine/simulate';
import type { CharacterDef } from '../engine/types';
import { Avatar, SkillTags, gameQuery } from '../components/common';
import SkillDrawer from '../components/SkillDrawer';
import { mapLabelI18n, mapText, useT } from '../i18n';
import { getStore, recordEngineVersion, type GameRecord } from '../storage';

const LS_SETUP = 'kk-setup';
/** Rows shown in Past games. More are loaded so "delete old-engine games" covers the whole history. */
const PAST_SHOWN = 20;
const PAST_LOADED = 200;

interface Setup {
  sel: string[];
  map: string;
}

function loadSetup(): Setup {
  try {
    const raw = localStorage.getItem(LS_SETUP);
    if (raw) {
      const s = JSON.parse(raw) as Setup;
      return { sel: (s.sel ?? []).filter((id) => CHARACTER_BY_ID[id]), map: MAP_BY_ID[s.map] ? s.map : MAPS[0].id };
    }
  } catch {
    /* ignore */
  }
  return { sel: [], map: MAPS[0].id };
}

export default function Dashboard() {
  const { t, lang } = useT();
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const initial = useMemo(loadSetup, []);

  // URL wins over localStorage so links can be shared.
  const urlSel = sp.get('sel');
  const selected = useMemo(
    () => (urlSel !== null ? [...new Set(urlSel.split(',').filter((id) => CHARACTER_BY_ID[id]))].slice(0, MAX_PLAYERS) : initial.sel),
    [urlSel, initial.sel],
  );
  const mapId = MAP_BY_ID[sp.get('map') ?? ''] ? sp.get('map')! : initial.map;
  const [seed, setSeed] = useState(() => sp.get('seed') || randomSeed());
  const [randomN, setRandomN] = useState(8);
  const [drawer, setDrawer] = useState<CharacterDef | null>(null);
  /** loaded history (up to PAST_LOADED) with each game's engine version */
  const [past, setPast] = useState<(GameRecord & { version: number | null })[] | null>(null);

  const update = useCallback(
    (sel: string[], map: string) => {
      // keep roster order canonical (character list order)
      const ordered = CHARACTERS.map((c) => c.id).filter((id) => sel.includes(id));
      const next = new URLSearchParams(sp);
      next.set('sel', ordered.join(','));
      next.set('map', map);
      setSp(next, { replace: true });
      try {
        localStorage.setItem(LS_SETUP, JSON.stringify({ sel: ordered, map }));
      } catch {
        /* ignore */
      }
    },
    [sp, setSp],
  );

  const loadPast = useCallback(() => {
    getStore()
      .list(PAST_LOADED)
      .then((list) => setPast(list.map((r) => ({ ...r, version: recordEngineVersion(r) }))))
      .catch(() => setPast([]));
  }, []);
  useEffect(loadPast, [loadPast]);

  const outdated = past?.filter((g) => g.version !== ENGINE_VERSION) ?? [];
  const removeGames = async (ids: string[], confirmText: string) => {
    if (!ids.length || !window.confirm(confirmText)) return;
    await getStore()
      .remove(ids)
      .catch(() => undefined);
    loadPast();
  };
  const clearAll = async () => {
    if (!window.confirm(t('past.confirmClear'))) return;
    await getStore()
      .clear()
      .catch(() => undefined);
    loadPast();
  };

  const toggle = (id: string) => update(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id], mapId);
  const map = MAP_BY_ID[mapId];
  const mt = mapText(map, lang);
  const capacity = mapCapacity(map);
  const n = selected.length;
  const canStart = n >= MIN_PLAYERS && n <= MAX_PLAYERS && seed.trim().length > 0;

  const pickRandom = () => {
    const k = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, randomN));
    const ids = CHARACTERS.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    update(ids.slice(0, k), mapId);
  };

  const start = () => {
    if (!canStart) return;
    const roster = CHARACTERS.map((c) => c.id).filter((id) => selected.includes(id));
    navigate(`/game?${gameQuery(seed.trim(), mapId, roster)}`);
  };

  return (
    <div className="dashboard">
      {/* roster + setup share their own grid, so the sticky setup panel stops at the end of it and can never slide
          over Past games below */}
      <div className="dashboard-main">
      <section className="roster-section">
        <div className="section-head">
          <div>
            <h1>{t('dash.title')}</h1>
            <p className="muted">{t('dash.subtitle', { min: MIN_PLAYERS, max: MAX_PLAYERS })}</p>
          </div>
          <div className="toolbar">
            <button onClick={() => update(CHARACTERS.map((c) => c.id), mapId)}>{t('dash.selectAll')}</button>
            <button onClick={() => update([], mapId)}>{t('dash.clear')}</button>
            <span className="random-n">
              <button onClick={pickRandom}>{t('dash.random')}</button>
              <input
                type="number"
                min={MIN_PLAYERS}
                max={MAX_PLAYERS}
                value={randomN}
                onChange={(e) => setRandomN(Number(e.target.value))}
                aria-label={t('dash.randomCount')}
              />
            </span>
          </div>
        </div>

        <div className="char-grid">
          {CHARACTERS.map((c) => {
            const on = selected.includes(c.id);
            return (
              // Two sibling buttons (select / skill details), never one inside the other.
              <div key={c.id} className={`char-card ${on ? 'selected' : ''}`}>
                <button
                  type="button"
                  className="char-toggle"
                  aria-pressed={on}
                  aria-label={t(on ? 'dash.cardSelected' : 'dash.card', { name: c.name, skill: c.skill.name })}
                  onClick={() => toggle(c.id)}
                >
                  {on && (
                    <span className="check" aria-hidden>
                      ✓
                    </span>
                  )}
                  <Avatar c={c} size={70} />
                  <span className="char-name">{c.name}</span>
                  <span className="char-skill">{c.skill.name}</span>
                  <SkillTags tags={c.skill.tags} />
                </button>
                <button type="button" className="info-btn" aria-label={t('dash.skillDetails', { name: c.name })} onClick={() => setDrawer(c)}>
                  i
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="setup-panel">
        <h2>{t('setup.title')}</h2>
        <div className="field">
          <label>
            {t('setup.tributes')}{' '}
            <span className="muted">
              ({n}/{MAX_PLAYERS})
            </span>
          </label>
          <div className="chips">
            {selected.length === 0 && <span className="muted small">{t('setup.nobody')}</span>}
            {CHARACTERS.filter((c) => selected.includes(c.id)).map((c) => (
              <button key={c.id} className="chip" onClick={() => toggle(c.id)} title={t('setup.remove', { name: c.name })} aria-label={t('setup.remove', { name: c.name })}>
                <Avatar c={c} size={20} /> {c.name} <span className="x">×</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="map">{t('setup.arena')}</label>
          <select id="map" value={mapId} onChange={(e) => update(selected, e.target.value)}>
            {MAPS.map((m) => (
              <option key={m.id} value={m.id}>
                {mapLabelI18n(m, lang)}
              </option>
            ))}
          </select>
          <p className="muted small">
            {mt.blurb} {t('setup.mapInfo', { zones: map.zones.length, cap: capacity })}
          </p>
        </div>

        <div className="field">
          <label htmlFor="seed">{t('setup.seed')}</label>
          <div className="seed-row">
            <input id="seed" value={seed} onChange={(e) => setSeed(e.target.value)} spellCheck={false} />
            <button onClick={() => setSeed(randomSeed())} title={t('setup.newSeed')} aria-label={t('setup.newSeed')}>
              🎲
            </button>
          </div>
          <p className="muted small">{t('setup.seedHint')}</p>
        </div>

        {n > 0 && n < MIN_PLAYERS && <div className="warn">{t('setup.needMin', { min: MIN_PLAYERS })}</div>}
        {n > capacity && <div className="warn">{t('setup.crowded', { n, map: mt.name, zones: map.zones.length, cap: capacity })}</div>}

        <button className="primary big" disabled={!canStart} onClick={start}>
          {t('setup.start')}
        </button>
      </aside>
      </div>

      <section className="past-games">
        <div className="section-head">
          <div>
            <h2>{t('past.title')}</h2>
            {getStore().kind === 'supabase' && past && past.length > 0 && <p className="muted small">{t('past.deviceOnly')}</p>}
          </div>
          {past && past.length > 0 && (
            <div className="row-actions">
              {outdated.length > 0 && (
                <button type="button" onClick={() => removeGames(outdated.map((g) => g.id), t('past.confirmOutdated', { n: outdated.length }))}>
                  {t('past.deleteOutdated', { n: outdated.length })}
                </button>
              )}
              <button type="button" className="danger" onClick={clearAll}>
                {t('past.clearAll')}
              </button>
            </div>
          )}
        </div>
        {past === null && <p className="muted">{t('past.loading')}</p>}
        {past?.length === 0 && <p className="muted">{t('past.empty')}</p>}
        {past && past.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('past.victor')}</th>
                  <th>{t('past.arena')}</th>
                  <th>{t('past.tributes')}</th>
                  <th>{t('past.cycles')}</th>
                  <th>{t('past.seed')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {past.slice(0, PAST_SHOWN).map((g) => {
                  const w = CHARACTER_BY_ID[g.result.winner];
                  const q = gameQuery(g.seed, g.map, g.roster, g.version);
                  const old = g.version !== ENGINE_VERSION;
                  const gm = MAP_BY_ID[g.map];
                  return (
                    <tr key={g.id}>
                      <td>
                        {w ? (
                          <span className="inline-avatar">
                            <Avatar c={w} size={22} /> {w.name}
                          </span>
                        ) : (
                          g.result.winner
                        )}
                      </td>
                      <td>{gm ? mapText(gm, lang).name : g.map}</td>
                      <td>{g.roster.length}</td>
                      <td>{g.result.cycles}</td>
                      <td>
                        <code>{g.seed}</code>
                        {old && (
                          <span
                            className="old-badge"
                            title={g.version === null ? t('past.oldHintUnknown', { current: ENGINE_VERSION }) : t('past.oldHint', { v: g.version, current: ENGINE_VERSION })}
                          >
                            {t('past.oldBadge')}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="actions">
                          <Link to={`/game?${q}`}>{t('past.replay')}</Link>
                          <Link to={`/results?${q}`}>{t('past.results')}</Link>
                          <button
                            className="link-button"
                            aria-label={t('past.deleteAria', { seed: g.seed })}
                            title={t('past.deleteAria', { seed: g.seed })}
                            onClick={() => removeGames([g.id], t('past.confirmOne', { seed: g.seed }))}
                          >
                            {t('past.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SkillDrawer c={drawer} onClose={() => setDrawer(null)} />
    </div>
  );
}
