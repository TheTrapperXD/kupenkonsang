import { Link } from 'react-router-dom';
import { Avatar, OutdatedNotice, ProfileQuote, gameQuery, useErrorText, useGameParams, useSimulation } from '../components/common';
import { CHARACTER_BY_ID } from '../engine/data/characters';
import { getMap } from '../engine/data/maps';
import { randomSeed } from '../engine/rng';
import { mapLabelI18n, phaseTitle, useT } from '../i18n';
import { PHRASES, scenarioFacts, type Fact } from '../narration/facts';

/** Fact kinds shown on the timeline (language-independent). */
const KEY_EVENTS = new Set<Fact['kind']>(['defeat', 'betray', 'ally', 'dissolve', 'zone_closed', 'supply', 'showdown', 'instantDefeat', 'vecnaSpecial', 'cramp']);

export default function Results() {
  const { t, lang } = useT();
  const params = useGameParams();
  const { log, error } = useSimulation(params);
  const errorText = useErrorText(error, params.map);
  if (error || !log) {
    return (
      <div className="page-error">
        <h1>{t('results.none')}</h1>
        <p>{errorText}</p>
        <Link to="/">{t('common.back')}</Link>
      </div>
    );
  }
  const map = getMap(log.mapId);
  const winner = CHARACTER_BY_ID[log.result.winner];
  const q = gameQuery(log.seed, log.mapId, log.roster, params.version);
  const placement = [...log.result.placements].reverse(); // winner first
  const defeatInfo: Record<string, { phase: string; by: string }> = {};
  for (const p of log.phases)
    for (const s of [...p.events, ...p.scenarios])
      for (const b of s.beats)
        if (b.t === 'defeat')
          defeatInfo[b.victim] = {
            phase: phaseTitle(p.kind, p.cycle, lang),
            by: b.by ? CHARACTER_BY_ID[b.by].name : PHRASES[lang].cause(b.cause),
          };
  const kills = log.result.kills[winner.id];
  const cycles = log.result.cycles;

  return (
    <div className="results">
      <OutdatedNotice version={params.version} />
      <section className="victor-card">
        <Avatar c={winner} size={96} />
        <div>
          <div className="muted">{t('viewer.victorOf', { map: mapLabelI18n(map, lang) })}</div>
          <h1>{winner.name}</h1>
          <ProfileQuote id={winner.id} className="victor-quote" />
          <p>
            {winner.skill.name} · {t(kills === 1 ? 'results.defeatsOne' : 'results.defeatsMany', { n: kills })} ·{' '}
            {t(cycles === 1 ? 'results.cyclesOne' : 'results.cyclesMany', { n: cycles })}
          </p>
          <div className="row-actions">
            <Link className="button" to={`/game?${q}`}>
              {t('results.replay')}
            </Link>
            <Link className="button" to={`/game?${gameQuery(randomSeed(), log.mapId, log.roster)}`}>
              {t('results.rematch')}
            </Link>
            <Link className="button" to={`/?sel=${log.roster.join(',')}&map=${log.mapId}`}>
              {t('results.edit')}
            </Link>
          </div>
        </div>
      </section>

      <div className="results-grid">
        <section>
          <h2>{t('results.standings')}</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('results.colRank')}</th>
                  <th>{t('results.colTribute')}</th>
                  <th>{t('results.colDefeats')}</th>
                  <th>{t('results.colFell')}</th>
                </tr>
              </thead>
              <tbody>
                {placement.map((id, i) => {
                  const c = CHARACTER_BY_ID[id];
                  const d = defeatInfo[id];
                  return (
                    <tr key={id} className={i === 0 ? 'winner-row' : ''}>
                      <td>{i + 1}</td>
                      <td>
                        <span className="inline-avatar">
                          <Avatar c={c} size={22} /> {c.name}
                        </span>
                      </td>
                      <td>{log.result.kills[id]}</td>
                      <td className="muted">{d ? `${d.phase} · ${d.by || t('results.theArena')}` : t('results.victor')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>{t('results.timeline')}</h2>
          <ol className="timeline">
            {log.phases.map((p) => {
              const lines = [...p.events, ...p.scenarios].flatMap((s) => scenarioFacts(s, log.mapId, lang).filter((f) => KEY_EVENTS.has(f.kind)));
              if (!lines.length) return null;
              return (
                <li key={p.index}>
                  <div className="tl-phase">
                    <span aria-hidden>{p.kind === 'day' ? '☀️' : '🌙'}</span> {phaseTitle(p.kind, p.cycle, lang)}
                  </div>
                  <ul>
                    {lines.map((l, i) => (
                      <li key={i} className={l.kind === 'defeat' ? 'tl-defeat' : ''}>
                        {l.text}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
