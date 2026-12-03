import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ArenaMap from '../components/ArenaMap';
import { Avatar, HpBar, OutdatedNotice, SCENARIO_ICON, gameQuery, scenarioLabelKey, useErrorText, useGameParams, useSimulation } from '../components/common';
import { BALANCE } from '../engine/config';
import { CHARACTER_BY_ID } from '../engine/data/characters';
import { getMap } from '../engine/data/maps';
import type { GameLog, PhaseLog, Roll, Scenario } from '../engine/types';
import { formatWhy, mapLabelI18n, mapText, phaseTitle, rollLabel, useT, zoneLabel, type Lang } from '../i18n';
import { narratePhase, type Narration } from '../narration/client';
import { causeDetail, chipCauses, healLabel, hpChanges, type HpChange } from '../narration/damage';
import { getStore, recordFromLog } from '../storage';

const AUTO_DELAY_MS = 3500;

export default function GameViewer() {
  const { t, lang } = useT();
  const params = useGameParams();
  const { log, id, error } = useSimulation(params);
  const errorText = useErrorText(error, params.map);
  const [revealed, setRevealed] = useState(1);
  /** keyed by `${lang}:${scenarioId}` so a late reply in the old language never shows up after switching */
  const [narr, setNarr] = useState<Record<string, Narration>>({});
  const [auto, setAuto] = useState(false);
  const [showMath, setShowMath] = useState(false);
  const requested = useRef(new Set<string>());
  const phaseRefs = useRef<Record<number, HTMLElement | null>>({});
  const firstScroll = useRef(true);
  const [wide] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 901px)').matches);

  // Save to history once per game.
  useEffect(() => {
    if (log) getStore().save(recordFromLog(log)).catch(() => undefined);
    setRevealed(1);
    setNarr({});
    requested.current = new Set();
    firstScroll.current = true;
  }, [log]);

  // Narrate newly revealed phases in the current language (scenarios in a phase run in parallel).
  useEffect(() => {
    if (!log) return;
    for (let i = 0; i < Math.min(revealed, log.phases.length); i++) {
      const key = `${lang}:${i}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      const phase = log.phases[i];
      const forLang: Lang = lang;
      narratePhase(phase, log, id, forLang).then((res) =>
        setNarr((prev) => {
          const next = { ...prev };
          for (const [sid, n] of Object.entries(res)) next[`${forLang}:${sid}`] = n;
          return next;
        }),
      );
    }
  }, [revealed, log, id, lang]);

  const total = log?.phases.length ?? 0;
  const current = log?.phases[Math.min(revealed, total) - 1];
  const narrFor = (s: Scenario) => narr[`${lang}:${s.id}`];
  const phaseReady = (p?: PhaseLog) => !!p && [...p.events, ...p.scenarios].every((s) => narrFor(s));

  // Auto-play: advance when the current phase is narrated.
  useEffect(() => {
    if (!auto || !log) return;
    if (revealed >= total) {
      setAuto(false);
      return;
    }
    if (!phaseReady(current)) return;
    const timer = setTimeout(() => setRevealed((r) => Math.min(total, r + 1)), AUTO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [auto, revealed, narr, log, lang]);

  // Scroll to the newest phase.
  useEffect(() => {
    if (firstScroll.current) {
      firstScroll.current = false;
      return;
    }
    phaseRefs.current[revealed - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [revealed]);

  if (error || !log) {
    return (
      <div className="page-error">
        <h1>{t('viewer.errorTitle')}</h1>
        <p>{errorText}</p>
        <Link to="/">{t('common.back')}</Link>
      </div>
    );
  }

  const map = getMap(log.mapId);
  const done = revealed >= total;
  const q = gameQuery(log.seed, log.mapId, log.roster, params.version);
  const winner = CHARACTER_BY_ID[log.result.winner];

  return (
    <div className="viewer">
      <div className="viewer-head">
        <div>
          <h1>{mapLabelI18n(map, lang)}</h1>
          <p className="muted">
            {t('viewer.meta', { n: log.roster.length })} <code>{log.seed}</code> · {t('viewer.phaseOf', { i: Math.min(revealed, total), total })}
          </p>
        </div>
        <div className="controls">
          <button className="primary" disabled={done} onClick={() => setRevealed((r) => Math.min(total, r + 1))}>
            {t('viewer.next')}
          </button>
          <button className={auto ? 'active' : ''} disabled={done} onClick={() => setAuto((a) => !a)} aria-pressed={auto}>
            {auto ? t('viewer.pause') : t('viewer.auto')}
          </button>
          <button disabled={done} onClick={() => setRevealed(total)}>
            {t('viewer.revealAll')}
          </button>
          <label className="toggle">
            <input type="checkbox" checked={showMath} onChange={(e) => setShowMath(e.target.checked)} /> {t('viewer.showMath')}
          </label>
        </div>
      </div>

      <OutdatedNotice version={params.version} />

      <div className="viewer-body">
        <section className="feed">
          {log.phases.slice(0, revealed).map((p) => {
            const all = [...p.events, ...p.scenarios];
            const names = p.defeated.map((d) => CHARACTER_BY_ID[d].name).join(', ');
            return (
              <article
                key={p.index}
                className={`phase phase-${p.kind}`}
                ref={(el) => {
                  phaseRefs.current[p.index] = el;
                }}
              >
                <h2 className="phase-title">
                  <span aria-hidden>{p.kind === 'day' ? '☀️' : '🌙'}</span> {phaseTitle(p.kind, p.cycle, lang)}
                </h2>
                {all.map((s) => (
                  <ScenarioCard key={s.id} s={s} log={log} n={narrFor(s)} showMath={showMath} />
                ))}
                {all.length === 0 && <p className="muted">{t('viewer.quiet')}</p>}
                <div className={`cannon ${p.defeated.length ? 'cannon-fired' : ''}`}>
                  {p.defeated.length === 1
                    ? t('viewer.cannonOne', { names })
                    : p.defeated.length > 1
                      ? t('viewer.cannonMany', { n: p.defeated.length, names })
                      : t(p.kind === 'day' ? 'viewer.noCannonDay' : 'viewer.noCannonNight')}{' '}
                  <span className="muted">{t('viewer.remain', { n: p.alive.length })}</span>
                </div>
              </article>
            );
          })}
          {done && winner && (
            <div className="victor-banner">
              <Avatar c={winner} size={72} />
              <div>
                <div className="muted">{t('viewer.victorOf', { map: mapText(map, lang).name })}</div>
                <h2>{winner.name}</h2>
                <Link className="button primary" to={`/results?${q}`}>
                  {t('viewer.seeResults')}
                </Link>
              </div>
            </div>
          )}
        </section>

        <aside className="sidebar">
          {current && (
            <details className="sidebar-details" open={wide}>
              <summary>{t('viewer.mapSurvivors', { n: current.alive.length })}</summary>
              <ArenaMap map={map} positions={current.positions} alive={current.alive} closed={current.closedZones} />
              <h3>{t('viewer.survivors', { n: current.alive.length })}</h3>
              <ul className="survivors">
                {[...log.roster]
                  .sort((a, b) => Number(current.alive.includes(b)) - Number(current.alive.includes(a)) || current.hp[b] - current.hp[a])
                  .map((tid) => {
                    const c = CHARACTER_BY_ID[tid];
                    const alive = current.alive.includes(tid);
                    const fell = !alive ? log.phases.find((p) => p.index <= current.index && p.defeated.includes(tid)) : null;
                    return (
                      <li key={tid} className={alive ? '' : 'out'}>
                        <Avatar c={c} size={26} dim={!alive} />
                        <span className="sv-name">{c.name}</span>
                        {alive ? (
                          <>
                            <HpBar hp={current.hp[tid]} max={BALANCE.base.hp} />
                            <span className="sv-hp">{current.hp[tid]}</span>
                          </>
                        ) : (
                          <span className="muted small">{t('viewer.defeatedAt', { phase: fell ? phaseTitle(fell.kind, fell.cycle, lang) : '' })}</span>
                        )}
                        {alive && <span className="sv-zone muted small">{zoneLabel(log.mapId, current.positions[tid], lang)}</span>}
                      </li>
                    );
                  })}
              </ul>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}

function ScenarioCard({ s, log, n, showMath }: { s: Scenario; log: GameLog; n?: Narration; showMath: boolean }) {
  const { t, lang } = useT();
  const people = [...s.participants, ...s.bystanders];
  // what caused each HP change (from the engine's own hit / heal / defeat beats)
  const changes = new Map(hpChanges(s).map((c) => [c.id, c]));
  return (
    <div className={`scenario scenario-${s.type} ${s.defeated.length ? 'has-defeat' : ''}`}>
      <div className="scenario-head">
        <span className="badge">
          <span aria-hidden>{SCENARIO_ICON[s.type] ?? '•'}</span> {t(scenarioLabelKey(s.type))}
        </span>
        {s.zone && <span className="muted small">{zoneLabel(log.mapId, s.zone, lang)}</span>}
        {n && (
          <span className={`source source-${n.source}`} title={n.note ? t('source.rejected', { note: n.note }) : undefined}>
            {n.source === 'ai' ? t('source.ai') : t('source.template')}
          </span>
        )}
      </div>
      <p className={`narration ${n ? '' : 'loading'}`}>{n ? n.text : t('scenario.loading')}</p>
      {people.length > 0 && (
        <div className="people">
          {people.map((pid) => {
            const c = CHARACTER_BY_ID[pid];
            const hp = s.hp.find((h) => h.id === pid);
            const out = s.defeated.includes(pid);
            const delta = hp ? hp.after - hp.before : 0;
            const change = changes.get(pid);
            const cause = change && delta !== 0 ? chipCauses(change, lang) : '';
            return (
              <span key={pid} className={`person ${out ? 'out' : ''}`} title={hp ? `${hp.before} → ${hp.after} HP` : undefined}>
                <Avatar c={c} size={18} dim={out} /> {c.name}
                {delta !== 0 && <span className={delta < 0 ? 'neg' : 'pos'}>{delta > 0 ? `+${delta}` : delta}</span>}
                {cause && <span className="cause">{cause}</span>}
                {out && <span className="neg"> ✖</span>}
                {s.bystanders.includes(pid) && <span className="muted"> {t('scenario.caught')}</span>}
              </span>
            );
          })}
        </div>
      )}
      {showMath && (
        <>
          <HpBreakdown changes={[...changes.values()]} />
          <MathTable rolls={s.rolls} />
        </>
      )}
    </div>
  );
}

/** "Show the math": every tribute whose HP changed, with each cause (attacker, hits and misses, skill, hazard…). */
function HpBreakdown({ changes }: { changes: HpChange[] }) {
  const { t, lang } = useT();
  const shown = changes.filter((c) => c.after !== c.before || c.causes.length || c.heals.length);
  if (!shown.length) return null;
  return (
    <div className="math hp-breakdown">
      <div className="math-title">{t('math.hpChanges')}</div>
      <ul>
        {shown.map((c) => (
          <li key={c.id}>
            <strong>{t('math.hpLine', { name: CHARACTER_BY_ID[c.id]?.name ?? c.id, before: c.before, after: c.after })}</strong>
            {[...c.causes.map((x) => causeDetail(x, lang)), ...c.heals.map((h) => t('math.healed', { label: healLabel(h.source, lang), amount: h.amount }))].map(
              (line, i) => (
                <div key={i} className="muted">
                  {line}
                </div>
              ),
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MathTable({ rolls }: { rolls: Roll[] }) {
  const { t, lang } = useT();
  if (!rolls.length) return <div className="math muted small">{t('math.none')}</div>;
  return (
    <div className="math">
      <table>
        <thead>
          <tr>
            <th>{t('math.roll')}</th>
            <th>{t('math.odds')}</th>
            <th>{t('math.result')}</th>
            <th>{t('math.why')}</th>
          </tr>
        </thead>
        <tbody>
          {rolls.map((r, i) => (
            <tr key={i}>
              <td>{rollLabel(r, lang)}</td>
              <td>{r.p !== undefined ? `${Math.round(r.p * 1000) / 10}%` : r.range ? `${r.range[0]}–${r.range[1]}` : '—'}</td>
              <td>
                {r.p !== undefined ? (
                  <>
                    {t('math.rolled', { v: r.roll.toFixed(3) })} <span className={r.ok ? 'pos' : 'neg'}>{r.ok ? '✓' : '✗'}</span>
                  </>
                ) : (
                  <strong>{r.roll}</strong>
                )}
              </td>
              <td className="muted">{formatWhy(r.why, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
