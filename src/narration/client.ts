import type { GameLog, PhaseLog, Scenario } from '../engine/types';
import type { Lang } from '../i18n/core';
import { narrationCacheKey } from '../storage';
import { buildFacts, copiedSkills, historySummary, name, scenarioNames, type NarrationRequest } from './facts';
import { templateNarration } from './templates';
import { validateNarration } from './validate';

export interface Narration {
  text: string;
  source: 'ai' | 'template';
  /** why AI narration was rejected (if it was) */
  note?: string;
}

/**
 * AI narration is optional. Without VITE_NARRATE_URL every scenario uses the built-in templates and the app makes no
 * narration requests at all. The URL is replaced at build time, so in a template-only build AI_ENABLED is the constant
 * `false` and the bundler drops the Worker call, the cache and the validator from the bundle.
 */
const RAW_URL: string | undefined = import.meta.env?.VITE_NARRATE_URL;
const AI_ENABLED = !!RAW_URL;
const NARRATE_URL = (RAW_URL ?? '').replace(/\/+$/, '');
const TIMEOUT_MS = 20000;
/** Wait before the single retry after a network error, or after a 429 without a usable Retry-After. */
const RETRY_DELAY_MS = 500;
/** Never wait longer than this for a 429's Retry-After. */
const MAX_RETRY_DELAY_MS = 5000;

export function aiEnabled(): boolean {
  return AI_ENABLED;
}

function readCache(key: string): Narration | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Narration) : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, n: Narration) {
  try {
    if (n.source === 'ai') localStorage.setItem(key, JSON.stringify(n));
  } catch {
    /* storage full or blocked: fine */
  }
}

/** A failed Worker call. Only network errors and 429 (rate limited) are worth one retry. */
class WorkerError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly retryAfterMs = RETRY_DELAY_MS,
  ) {
    super(message);
  }
}

function retryAfterMs(res: Response): number {
  const secs = Number(res.headers.get('retry-after'));
  return Number.isFinite(secs) && secs >= 0 ? Math.min(secs * 1000, MAX_RETRY_DELAY_MS) : RETRY_DELAY_MS;
}

async function callWorker(req: NarrationRequest): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(`${NARRATE_URL}/narrate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal: ctrl.signal,
      });
    } catch (e) {
      // A timeout means the Worker is too slow: don't wait another 20 s. Anything else is a network error.
      if (ctrl.signal.aborted) throw new WorkerError('timeout', false);
      throw new WorkerError(`network error: ${e instanceof Error ? e.message : String(e)}`, true);
    }
    if (!res.ok) throw new WorkerError(`narrate ${res.status}`, res.status === 429, res.status === 429 ? retryAfterMs(res) : 0);
    const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
    if (typeof data?.text !== 'string') throw new WorkerError('bad response', false);
    return data.text.trim();
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Scenarios that are worth narrating with AI (pure bookkeeping uses templates). */
function wantsAi(s: Scenario): boolean {
  return s.type !== 'draft' && s.type !== 'supply' && s.type !== 'zone_closed' && s.type !== 'cramp';
}

export async function narrateScenario(s: Scenario, phase: PhaseLog, log: GameLog, gameId: string, lang: Lang = 'en'): Promise<Narration> {
  const facts = buildFacts(s, phase, log, lang);
  const fallback = (note?: string): Narration => ({ text: templateNarration(facts, s, log.mapId, lang), source: 'template', note });
  if (!AI_ENABLED || !wantsAi(s)) return fallback();
  const key = narrationCacheKey(lang, gameId, s.id);
  const cached = readCache(key);
  if (cached) return cached;

  const allowedNames = scenarioNames(s);
  const killers = s.beats.flatMap((b) => (b.t === 'defeat' && b.by ? [name(b.by)] : []));
  const req: NarrationRequest = { lang, facts, history: historySummary(log, phase.index, lang), allowedNames };
  // At most two calls: a retry after a network error or a 429, or one rewrite when the validator rejects the text
  // (sent back as feedback). Any other failure (5xx, other 4xx, timeout, bad response) goes straight to templates.
  let lastReason = '';
  let feedback: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await callWorker(feedback ? { ...req, feedback } : req);
      const v = validateNarration(text, { allowedNames, defeated: facts.defeated, killers, lang, copiedSkills: copiedSkills(s) });
      if (v.ok) {
        const n: Narration = { text, source: 'ai' };
        writeCache(key, n);
        return n;
      }
      lastReason = feedback = v.reasons.join('; ');
    } catch (e) {
      lastReason = e instanceof Error ? e.message : String(e);
      if (!(e instanceof WorkerError && e.retryable)) break;
      if (attempt === 0) await sleep(e.retryAfterMs);
    }
  }
  return fallback(lastReason);
}

/** Narrate every scenario of a phase in parallel. */
export async function narratePhase(phase: PhaseLog, log: GameLog, gameId: string, lang: Lang = 'en'): Promise<Record<string, Narration>> {
  const all = [...phase.events, ...phase.scenarios];
  const results = await Promise.all(all.map((s) => narrateScenario(s, phase, log, gameId, lang)));
  return Object.fromEntries(all.map((s, i) => [s.id, results[i]]));
}
