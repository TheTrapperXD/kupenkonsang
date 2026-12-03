/**
 * Kupenkonsang narrator — one endpoint: POST /narrate
 *
 * Receives an ALREADY-RESOLVED scenario (facts decided by the game engine) and returns
 * 2-4 sentences of narration. The model never decides outcomes. The frontend validates
 * the text again and falls back to templates if anything looks off.
 *
 * Secrets / vars (see README):
 *   ANTHROPIC_API_KEY  (secret)  wrangler secret put ANTHROPIC_API_KEY
 *   ANTHROPIC_MODEL    (var)     defaults to claude-opus-5-5
 *   ALLOWED_ORIGINS    (var)     comma-separated list of allowed browser origins
 *
 * Request body: { lang: 'en' | 'th', facts, history, allowedNames, feedback? }
 */
import Anthropic from '@anthropic-ai/sdk';

export interface Env {
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_MODEL = 'claude-opus-5-5';
const DEFAULT_ORIGINS = 'https://thetrapperxd.github.io,http://localhost:5173,http://localhost:4173';
const MAX_BODY = 20_000;

const SYSTEM_PROMPT = `You are the narrator of a light-hearted, Hunger Games-style battle simulation that a group of friends runs for fun. The tributes are the friends themselves.

The game engine has ALREADY decided everything that happened. You receive the resolved facts as JSON and write the narration for one scenario.

Rules:
- Write 2 to 5 sentences of vivid, punchy, PG-13 sports-commentary-meets-arena prose. Plain text only: no markdown, no headings, no lists, no quotation marks around the whole thing.
- Follow the facts exactly. Do not change who hit whom, damage, who escaped, who allied, or who was defeated. Do not add events.
- Explain every HP change. Each participant and bystander has "hpBefore", "hpAfter" and "hpCauses" (every cause: who hit them, how hard, hits and misses, a skill, a hazard). Say who hurt whom, and when a tribute "hit back", tell both sides of the exchange so no one's HP loss is a mystery. You may group many tributes hit by one area skill ("the flood caught five of them"), and you may use one compact sentence (up to 5 sentences in total) for the damage.
- Only mention tributes listed in "allowedNames". Never invent other characters, tributes, animals that act like characters, sponsors by name, or new items. Only mention items listed in the facts.
- Eliminations are non-graphic: a tribute is "defeated" / "out of the Games". No blood, gore, death, killing or injury detail.
- If nobody was defeated, do not imply that anyone was defeated or died. If someone was defeated, clearly say so and name them.
- Skills are named abilities ("Shots"); describe them using the provided descriptions. The location and city are flavour: you may mention the landmark.
- A skill marked "(copied via Nerd Shot)" was copied by the tribute who used it. Call it by its skill name only; never mention or guess whose skill it originally was (that tribute may not be in the Games at all).
- Each tribute may have a "voice" hint (e.g. "outgoing, blunt"). "neutral" means no particular personality — don't invent one.
- Use the recent history only for continuity (e.g. grudges, alliances). Do not retell it.`;

type Lang = 'en' | 'th';

/** Extra rules per output language. The validator in the frontend checks the same things. */
const LANGUAGE_RULES: Record<Lang, string> = {
  en: 'Language: write in English.',
  th: `Language: write in Thai (ภาษาไทย), in a natural, casual sportscaster style for Thai friends.
- Keep every tribute name exactly as written in allowedNames, in English letters (for example "Satang"). Never transliterate names into Thai script.
- Keep skill names in English exactly as given (for example "Liverpool Shot"). Use the Thai place and item names given in the facts.
- Thai does not use full stops: separate sentences with a space. Still 2 to 5 sentences, at most about 550 Thai characters, one paragraph.
- To explain HP changes, use the Thai wording from "hpCauses" and the events (for example "สวนกลับ" for hitting back).
- For an elimination, say the tribute "ตกรอบ" or "ออกจากเกม". Never use ตาย, เสียชีวิต, ฆ่า, สังหาร, เลือด or ศพ.
- If nobody was defeated, do not use ตกรอบ, ออกจากเกม, ถูกกำจัด or พ่ายแพ้ at all.`,
};

interface NarrateBody {
  facts: Record<string, unknown> & { events?: unknown; participants?: unknown };
  history?: unknown;
  allowedNames?: unknown;
  feedback?: unknown;
  lang?: unknown;
}

function corsHeaders(origin: string | null, allowed: Set<string>): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowed.has(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, 'content-type': 'application/json' } });
}

const isStringArray = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && x.length <= 400);

function buildUserMessage(body: NarrateBody, lang: Lang): string {
  const parts = [
    'Resolved scenario facts (JSON):',
    JSON.stringify(body.facts),
    '',
    `allowedNames: ${JSON.stringify(body.allowedNames)}`,
  ];
  if (isStringArray(body.history, 12) && body.history.length) {
    parts.push('', 'Recent history (for continuity only):', ...body.history.map((h) => `- ${h}`));
  }
  if (typeof body.feedback === 'string' && body.feedback) {
    parts.push('', `Your previous attempt was rejected by the validator because: ${body.feedback.slice(0, 600)}`, 'Fix that and follow the rules exactly.');
  }
  parts.push('', lang === 'th' ? 'Write the narration now, in Thai (2-4 sentences, plain text).' : 'Write the narration now (2-4 sentences, plain text).');
  return parts.join('\n');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const allowed = new Set(
      (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS)
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    );
    const origin = req.headers.get('Origin');
    const cors = corsHeaders(origin, allowed);
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method === 'GET' && url.pathname === '/') {
      return json({ ok: true, service: 'kupenkonsang-narrator', model: env.ANTHROPIC_MODEL || DEFAULT_MODEL }, 200, cors);
    }
    if (url.pathname !== '/narrate' || req.method !== 'POST') return json({ error: 'not found' }, 404, cors);
    if (!origin || !allowed.has(origin)) return json({ error: 'origin not allowed' }, 403, cors);
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: 'request too large' }, 413, cors);
    let body: NarrateBody;
    try {
      body = JSON.parse(raw) as NarrateBody;
    } catch {
      return json({ error: 'invalid JSON' }, 400, cors);
    }
    if (!body || typeof body.facts !== 'object' || body.facts === null || !isStringArray(body.facts.events, 60) || !isStringArray(body.allowedNames, 15)) {
      return json({ error: 'invalid narration request' }, 400, cors);
    }
    const lang: Lang = body.lang === 'th' ? 'th' : 'en';
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'ANTHROPIC_API_KEY is not configured' }, 500, cors);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 25_000, maxRetries: 1 });
    try {
      const response = await client.beta.messages.create({
        model: env.ANTHROPIC_MODEL || DEFAULT_MODEL,
        max_tokens: 4000,
        // Narration is a simple task: keep thinking light.
        output_config: { effort: 'low' },
        // If the model declines for policy reasons, let the API retry on its default fallback model.
        // On models without fallback support this is a no-op.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: `${SYSTEM_PROMPT}\n\n${LANGUAGE_RULES[lang]}`,
        messages: [{ role: 'user', content: buildUserMessage(body, lang) }],
      });
      if (response.stop_reason === 'refusal') return json({ error: 'declined' }, 502, cors);
      const text = response.content
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join(' ')
        .trim();
      if (!text) return json({ error: 'empty narration' }, 502, cors);
      return json({ text }, 200, cors);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) return json({ error: 'rate limited' }, 429, cors);
      if (err instanceof Anthropic.AuthenticationError) return json({ error: 'bad API key' }, 500, cors);
      if (err instanceof Anthropic.APIError) return json({ error: `upstream ${err.status ?? 'error'}` }, 502, cors);
      return json({ error: 'narration failed' }, 500, cors);
    }
  },
};
