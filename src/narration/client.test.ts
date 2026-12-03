import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHARACTERS } from '../engine/data/characters';
import { simulate } from '../engine/simulate';
import type { GameLog, PhaseLog, Scenario } from '../engine/types';
import { scenarioNames } from './facts';

const log = simulate({ seed: 'client-retry', mapId: 'tokyo', roster: CHARACTERS.map((c) => c.id) });
/** A fight with no defeats, so a plain one-line narration passes the validator. */
const { s, p } = (() => {
  for (const p of log.phases) for (const s of p.scenarios) if ((s.type === 'fight' || s.type === 'ambush') && !s.defeated.length) return { s, p };
  throw new Error('no fight found');
})() as { s: Scenario; p: PhaseLog };
const [a, b] = scenarioNames(s);
const GOOD = `${a} squares up to ${b} and neither gives an inch.`;
const BAD = 'A stranger walks in.'; // invented person: rejected by the validator

const ok = (text: string) => new Response(JSON.stringify({ text }), { status: 200 });
const status = (code: number, headers?: Record<string, string>) => new Response('{}', { status: code, headers });

/** Load the client with AI narration switched on (the Worker URL is read when the module loads). */
async function aiClient(responses: (Response | Error)[]) {
  vi.resetModules();
  vi.stubEnv('VITE_NARRATE_URL', 'https://narrator.example');
  const fetchMock = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected extra call');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetchMock);
  const client = await import('./client');
  return { client, fetchMock, narrate: (l: GameLog = log) => client.narrateScenario(s, p, l, 'game', 'en') };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('narration client retries', () => {
  it.each([500, 502, 503, 400, 404])('does not retry a %i, and falls back to templates', async (code) => {
    const { fetchMock, narrate } = await aiClient([status(code)]);
    const n = await narrate();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(n.source).toBe('template');
    expect(n.note).toBe(`narrate ${code}`);
  });

  it('retries once after a 429 (honouring Retry-After)', async () => {
    const { fetchMock, narrate } = await aiClient([status(429, { 'retry-after': '0' }), ok(GOOD)]);
    expect(await narrate()).toEqual({ text: GOOD, source: 'ai' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up after a second 429', async () => {
    const { fetchMock, narrate } = await aiClient([status(429, { 'retry-after': '0' }), status(429, { 'retry-after': '0' })]);
    expect((await narrate()).source).toBe('template');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once after a network error', async () => {
    const { fetchMock, narrate } = await aiClient([new TypeError('Failed to fetch'), ok(GOOD)]);
    expect(await narrate()).toEqual({ text: GOOD, source: 'ai' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('asks for one rewrite when the validator rejects the text, sending the reasons as feedback', async () => {
    const { fetchMock, narrate } = await aiClient([ok(BAD), ok(GOOD)]);
    expect(await narrate()).toEqual({ text: GOOD, source: 'ai' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(second.feedback).toMatch(/does not exist/);
  });

  it('does not retry a malformed reply', async () => {
    const { fetchMock, narrate } = await aiClient([new Response('not json', { status: 200 })]);
    expect((await narrate()).source).toBe('template');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('template-only mode', () => {
  it('makes no network calls at all when VITE_NARRATE_URL is unset', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_NARRATE_URL', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const client = await import('./client');
    expect(client.aiEnabled()).toBe(false);
    for (const phase of log.phases) {
      const res = await client.narratePhase(phase, log, 'game', 'en');
      for (const n of Object.values(res)) expect(n.source).toBe('template');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
