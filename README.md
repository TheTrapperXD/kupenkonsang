# Kupenkonsang Games 🔥

A Hunger Games–style battle simulator for our friend group. Pick tributes and an arena, hit **Start**, and watch the Games unfold phase by phase: Day 1, Night 1, Day 2, and so on.

**The engine decides every outcome; narration only tells the story.** Every outcome comes from seeded dice in a pure TypeScript engine. By default the story is written from built-in templates in English and Thai: no AI, no server, no API key, and the app makes no narration or database requests. AI narration (through a small Cloudflare Worker) and shared history (Supabase) are optional extras, described at the end.

Live site: <https://thetrapperxd.github.io/kupenkonsang/>

---

## Deploy (template-only, the default)

1. One-time setup in the GitHub repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main`.

That's all. The workflow in `.github/workflows/deploy.yml` installs, runs the tests, builds and publishes to GitHub Pages. It needs no secrets and no variables; narration uses the built-in templates and past games are kept in each visitor's browser (`localStorage`).

Routing uses `HashRouter` (`/#/game?...`) because GitHub Pages has no server-side routing. Vite's `base` is `/kupenkonsang/`.

## Engine version and releases

`ENGINE_VERSION` (in `src/engine/simulate.ts`) is part of every game id and every game link (`v=`). Saved games and links from another version get an **older engine version** badge or notice, because replaying them on the current engine plays out differently.

**The rule:** don't bump `ENGINE_VERSION` while developing. Bump it at most **once per deploy**, and only if engine behaviour changed since the last deployed version. The first deployed release is **v1**.

`engine-fingerprint.json` holds a fingerprint (SHA-256) of 175 fixed seeded games played on the last deployed engine. Any change to rules, numbers, maps or characters changes it; changing `ENGINE_VERSION` alone doesn't. Before every deploy:

```bash
npm run release:check
```

It prints one of:

- **no engine change, don't bump**: deploy as is.
- **engine changed, bump ENGINE_VERSION to N+1 and update the fingerprint before deploying**: set `ENGINE_VERSION = N+1`, run `npm run release:check -- --update`, and commit both files with the deploy.
- **bumped but engine unchanged**: set `ENGINE_VERSION` back to N.

(After a correct bump it says the fingerprint still needs updating. "Deployed" means the `engine-fingerprint.json` on `origin/main`, since a push to `main` deploys; run `git fetch` first. While the recorded version has never been deployed, an engine change says **don't bump, re-record** instead, and `--update` re-records it under the same number. Once a version is live, `--update` refuses to record a changed engine under that number.) The check is manual on purpose: it isn't part of `npm test` or CI, so engine work during development is never blocked.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173/kupenkonsang/
npm test             # unit tests (determinism, skill rules, narration validator, ~20 s balance check)
npm run build        # type-check + production build into dist/
npm run balance      # simulate 5,000 games and print win rates
npm run release:check  # before each deploy: tells you whether to bump ENGINE_VERSION (see below)
```

## Theme and language

The header has two toggles next to the status badges. Both work with the keyboard and have aria labels.

- **☀️ / 🌙 Theme.** Dark is the default look. On a first visit the site follows your system setting (`prefers-color-scheme`) and keeps following it until you pick a theme. After that your choice is saved in `localStorage` (`kk-theme`). A small inline script in `index.html` applies it before the page paints, so there's no flash. All colours are CSS variables in `src/styles.css`: dark values on `:root`, light values on `:root[data-theme='light']`. Text colour pairs meet WCAG AA (4.5:1) in both themes, and map lines and focus rings meet 3:1.
- **EN / ไทย Language.** English is the default, and your choice is saved in `localStorage` (`kk-lang`). It also sets `<html lang>`. Everything is translated except character names (Satang, Tahto, …) and skill names (Liverpool Shot, …): all UI text, skill descriptions, tags, maps, zones, hazards, items, the "Show the math" panel, template narration and AI narration. Thai text uses **Noto Sans Thai**, self-hosted from the `@fontsource-variable/noto-sans-thai` package (bundled into `/assets`), so the site makes no third-party requests.

Language never touches the engine. The same seed, roster and map give the same game in any language; only the rendering changes. Engine roll records hold language-neutral keys (`{ key: 'hit', args: { who, target }, why: [{ k: 'terrain', v: 0.03 }] }`), and the UI turns them into text.

### Adding a language

1. Add the code to `Lang` and `LANGS` in `src/i18n/core.ts`, and register its dictionary in `DICTS`.
2. Copy `src/i18n/th.ts` to `src/i18n/<code>.ts` and translate the values. It is typed as `Dict`, so a missing or extra key is a compile error. Keep the `{placeholders}`; a test checks they match English.
3. Content: copy `src/i18n/content-th.ts` (skills, effects, maps, zones, hazards, items), then add a `lang === '<code>'` branch to each lookup helper in `core.ts`, or generalise them into a `Record<Lang, …>`. A test checks that the Thai content covers every id; add the same check for the new language.
4. Narration: add a phrase pack and template openers in `src/narration/facts.ts` (`PHRASES`) and `src/narration/templates.ts` (`OPENERS`, `FALLBACK`). Add a validator branch in `src/narration/validate.ts` with that language's defeat, graphic and new-character word lists. If the script has no sentence punctuation, copy the Thai branch's window-based checks.
5. Worker: add a `LANGUAGE_RULES` entry in `worker/src/index.ts` and accept the code where `body.lang` is read, then redeploy with `npx wrangler deploy`.
6. Add a button to `LangToggle` in `src/main.tsx`, plus a font in `index.html` and a `:root:lang(<code>)` rule in `styles.css` if the script needs one.

## Avatars

Every tribute shows a round photo wherever they appear: roster cards, selected chips, the skill drawer, the map, the story feed, the survivor list, and the victor and results pages. A tribute with no photo, or whose photo fails to load, gets the coloured-initials circle (a plain colour dot on the map).

**Adding a photo.** Put the file in `src/assets/avatars/`, named after the character id: `mokun.jpg`, `jj.png`, `able.webp` (`.jpg`, `.jpeg`, `.png`, `.webp`; upper-case extensions such as `.JPG` work too). Ids are the lower-case names in `src/engine/data/characters.ts`. Any size works. A test fails if a file name matches no character, or if one character has two photos.

**What gets committed: a cropped square, not the original.** All fifteen tributes have a photo, each a cropped square at most 512×512 with no metadata: head and shoulders for Satang, Fight, Tahto, Pann, JJ, Vincent, Max, Teno, Mark, Titan and Weem; upper body (head down to the waist) for Mokun; face only for Jonathan (a close-up where the head is wider than the photo); Joey's whole climbing pose, seen from behind on the wall; and for Able, a two-person selfie cropped so both faces sit inside the circle. Coloured initials remain the fallback if a photo is missing or fails to load. The full-size originals are kept outside the repo, in `../avatars-originals/` next to the project folder, so they never reach git. They each use `{ x: 50, y: 50, zoom: 1 }`: the circle shows the whole square. For a new tribute, the workflow is:
1. Put the original in `src/assets/avatars/` and tune its crop with the focus picker (below).
2. Move the original to `../avatars-originals/`.
3. Save just that crop (the square the circle shows: short side ÷ zoom, centred on x/y) as `src/assets/avatars/<id>.png`, at most 512px, metadata stripped.
4. Set its entry back to `{ x: 50, y: 50, zoom: 1 }`.

**What the build does.** `vite-imagetools` (settings in `src/avatars/index.ts` and `vite.config.ts`) turns each photo into a WebP with its longest side at most 512px (never upscaled) at quality 80. It rotates phone photos upright using their EXIF orientation, then strips **all** metadata: EXIF, GPS, camera make and model, XMP, IPTC and the ICC profile. Only the converted file goes into `dist/`; the original never ships. Files get hashed names under the `/kupenkonsang/` base path. Converted images are cached in `node_modules/.cache/imagetools`, so later builds skip the work.

**Cropping: focus and zoom.** There is no manual cropping. Each character's crop lives in one place, `AVATAR_FOCUS` in `src/avatars/focus.ts`:

```ts
export const AVATAR_FOCUS = {
  jj: { x: 61.5, y: 34, zoom: 2.1 }, // an uncropped portrait: face 61.5% across, 34% down, head ~1/3 of the width
};
```

- `x`, `y`: the point of the photo, in percent (0 = left/top, 100 = right/bottom), that sits at the **centre** of the circle. Use the middle of the face, between the eyes and the mouth.
- `zoom`: how far in the circle looks. At `1` the circle shows a square as wide as the photo's short side, which is the full width of a portrait. At `2` it shows half that, so the face looks twice as big. To make the head (hair to chin) fill about 70% of the circle: `zoom ≈ 0.7 × short side ÷ head height`, both measured in the same photo. Satang's original 2160px-wide photo had a 727px head: 0.7 × 2160 ÷ 727 ≈ 2.1.
- **Default** for characters without an entry, or for a missing field: `{ x: 50, y: 30, zoom: 1.6 }`. That's a face-friendly crop slightly above the middle, instead of the whole width.
- **Clamping.** The crop never leaves the photo and the photo always covers the whole circle, so there is never a gap or letterboxing. When drawing, `zoom` is limited to 1–4 (`MAX_ZOOM`; past that, 512px photos get soft), and the centre is pulled in from the edges so the circle stays inside the photo. Tests check this for every combination of shape, focus and zoom, including out-of-range values. A separate test fails if a real photo's configured crop would be clamped, so the config always matches what you see.
- **How it's drawn.** `avatarCrop()` in `src/avatars/index.ts` sizes and positions the photo inside a clipped circle; nothing is painted behind it. The HTML avatars, the SVG map markers and the focus picker all use this one function, so they show the same crop. The character's colour is a 2px ring drawn *outside* the circle (around photos and initials alike) and never shows through the photo.

**Focus picker (dev only).** Run `npm run dev` and open <http://localhost:5173/kupenkonsang/#/dev/avatars>. Pick a tribute and click the middle of their face on the large photo. Then set the zoom so the head fills about 70% of the circle. The circle drawn on the photo is exactly the area every avatar shows, and the previews are the real avatar at every size used on the site (96, 72, 70, 64, 26, 22, 20 and 18px). You can fine-tune x, y and zoom with the sliders. The printed lines are already clamped; copy them into `AVATAR_FOCUS`. Each click is also logged to the browser console. The page exists only in dev: `vite build` removes it, and none of its code or CSS is in `dist/`.

> ⚠️ **Photos committed to a public repo stay public, permanently.** The build strips metadata from the published WebP, but whatever file you commit is in the repo itself, and deleting it later does not remove it from git history. That's why only the small metadata-free crop is committed and the original stays in `../avatars-originals/`. Never commit a full-size original. If one slips in, rewrite history (`git filter-repo`) and treat the photo as already leaked. Only add photos of people who agreed to it.

## Project layout

```
src/
  engine/              pure TS game engine (no React, no network)
    config.ts          ← ALL balance numbers live here
    rng.ts             mulberry32 + string seed hashing
    simulate.ts        the phase loop, encounters, combat, skills (+ ENGINE_VERSION)
    skills.ts          Vecna Shot d20 rule, expected-value heuristic (Tahto's Nerd Shot)
    traits.ts          MBTI → behaviour weights / narration voice
    balance.ts         balance runner (shared by `npm run balance` and the balance test)
    data/characters.ts the 15 tributes and their skills (as data)
    data/items.ts      item catalog, Roblox crafting pool, supply drops
    data/maps/*.json   the 10 arenas (zone graphs)
  narration/           facts extraction, templates, validator, Worker client (all bilingual)
  i18n/                en.ts / th.ts UI dictionaries, content-th.ts, core.ts helpers, useT() + theme hooks
  storage/             past games (localStorage / optional Supabase), delete + clear all, narration cache keys
  pages/               Dashboard, GameViewer, Results
  components/          avatar, map, skill drawer
  avatars/             photo lookup (build-time WebP via vite-imagetools) + focus.ts (per-character crop)
  assets/avatars/      raw avatar photos: <character-id>.jpg|png|webp
  dev/                 dev-only pages (avatar focus picker), not in the production build
scripts/balance.ts     balance report
scripts/release*.ts    `npm run release:check` (engine fingerprint, bump decision)
engine-fingerprint.json  fingerprint of the last deployed engine (v1 baseline)
worker/                Cloudflare Worker: POST /narrate (holds the Anthropic API key)
supabase/schema.sql    the `games` table
.github/workflows/deploy.yml   build, test and deploy to GitHub Pages
```

---

## How the Games work

### Core rule: the engine decides, narration only tells the story

- **Determinism.** Seeded `mulberry32`. The RNG seed is `seed | map | roster`, so the same seed, roster, and map always produce an identical game (`src/engine/__tests__/determinism.test.ts`). The engine never calls `Math.random`.
- Each run returns a full `GameLog`. Replays just re-simulate from the URL (`#/game?seed=…&map=…&roster=…&v=1`), so a link is a replay. `v` is the engine version the game was played on: replays always run on the current engine, so a link from another version (or an old link without `v`) shows a notice that the dice and outcome differ from the original game.
- **Show the math.** Every scenario stores each dice roll: a label key with arguments, the probability, the rolled value, pass/fail, and a structured breakdown that renders as e.g. `base 60% +3% terrain −12% flooded` (or `ฐาน 60% +3% ภูมิประเทศ −12% น้ำท่วม`). Toggle **Show the math** in the viewer to see them.

### Narration pipeline

1. The engine produces structured "beats" (hit, miss, skill, defeat, flee, loot, …).
2. `narration/facts.ts` turns them into plain resolved facts in the current language (names, HP before/after, skills used with their descriptions, items, defeats), plus a short history summary for continuity.
3. **Template-only (default):** `narration/templates.ts` writes 2–4 sentences from those facts: an opener picked by scenario type, the most important facts, and the defeats. The header badge says **Template narration**, and nothing is sent anywhere.

With optional AI narration switched on (`VITE_NARRATE_URL` set at build time), the header badge says **AI narration** and these steps run instead:

4. All scenarios in a phase are sent to the Worker **in parallel**.
5. `narration/validate.ts` checks the reply:
   - only names of tributes in that scenario
   - no defeat unless the engine recorded one, and every real defeat must be stated
   - nothing graphic, no invented people
   - at most about 4 sentences

   Thai has no full stops and no spaces between words, so Thai mode does three things differently. It requires Thai script. It caps length by characters (600) instead of counting sentences. It matches defeat words (ตกรอบ, ออกจากเกม, …) within a 60-character window around each name instead of within a sentence. Death words (ตาย, ฆ่า, เสียชีวิต, …) are always rejected.
6. If the validator rejects the reply, the client asks once more with the reasons as feedback. A network error or a 429 (rate limited) is retried once; any other error (5xx, other 4xx, a 20-second timeout, a malformed reply) goes straight to the templates.
7. AI narration is cached in `localStorage` per language, game and scenario (`kk-narr:<lang>:<game>:<scenario>`), so replays don't call the API again and English and Thai text never mix.

Bookkeeping events (Nerd draft, supply drop, zone closing) always use templates. Each card in the viewer says whether its text came from **AI** or a **template**. In a template-only build the AI code (Worker call, cache, validator) isn't even in the bundle; the validator still has its own tests.

### Game structure

- **Time** runs in cycles: Day 1 → Night 1 → Day 2 → …
- **Phase loop:**
  1. Gamemaker events: Tahto's Nerd draft (at the start of each Day), alliance dissolution, zone closing, supply drop, hazards
  2. Movement
  3. Group by zone
  4. Scenarios per zone: betrayal, then pairings into loot/solo, ambush, fight, alliance, or standoff (avoid)
  5. Resolve
  6. Apply state
  7. The cannon announces defeats
  8. Narration is attached when the viewer reveals the phase
- **Base stats.** Everyone has 85 HP, the same attack dice, the same hit chance, and the same crit chance. Only skills differ.
- **Skills** can be used once per Day+Night cycle; uses reset at the start of each Day. The engine picks the phase:
  - Day fight: 60% chance to fire.
  - Night: always fires (last chance this cycle), as it does below 50% HP.
  - Area skills only fire when they'd hit more enemies than allies.
  - Escape-type skills (Car, Enzo grapple-away, Invisibility) are used when hurt and losing.
- **Area skills** (Mokun, Fight, Jonathan) hit **other tributes in the zone, never the user, allies included**, even tributes in other scenarios in that zone (shown as "caught nearby"). Fight's flood and Jonathan's shockwave hit everyone else in the zone; Mokun's gas hits **up to 3** of them, picked at random (`BALANCE.skills.toxic.maxTargets`).
- **Eliminations** are always "defeated". There are no graphic deaths.

### The tributes

| Tribute | Skill | Engine behaviour |
|---|---|---|
| Satang | Liverpool Shot | Flaming football: 85% hit, 22–32 damage + 3–7 burn. **Cramp:** after each kick there is a 20% chance (`BALANCE.skills.liverpool.crampChance`) that the skill is locked for the whole next Day+Night cycle. Cramp on cycle N → no skill on N+1 → back on N+2. Only skill use is affected, not movement, fighting or HP. |
| Tahto | Nerd Shot | Each Day, draws 3 skills at random (seeded) from **all 14 other skills**, including skills of tributes who aren't playing (Nerd Shot itself is excluded), and **holds all three**. When he would use his one skill that cycle, he picks the best one for the current scenario (see below). If he picks Liverpool Shot, the cramp applies to him too, and Vecna Shot's natural 1 can defeat him. While cramped he doesn't draw. A copied skill works exactly as for its owner, with Tahto in the owner's place ("Tahto is immune" to No Shower Shot), and narration and "Show the math" name it by skill name only, never by its owner. |
| Pann | King Shot | Crown laser: 80% hit, 20–30 damage; on a hit, 15% chance of instant defeat. |
| Vincent | Car Shot | 4-seater for the chain. When hurt and losing, escapes with up to 3 allies (90%, terrain-modified); otherwise rams for 30–40. |
| JJ | Enzo Shot | Chains: 85% hit, 22–30 damage, +20% hit for the rest of the chain, and enemies get −35% to flee. Can grapple away when losing. |
| Joey | Protein Shot | For the chain: ×3.0 damage, +15% hit, takes ×0.8 damage. |
| Titan | Valorant Shot | One bullet: 85% hit (+ high-ground bonus), 24–32 damage. |
| Teno | Invisibility Shot | For the chain: can't be targeted except by area skills (or a Flash Flood tracker). Strikes from invisibility deal ×0.6 damage (careful jabs). Used when ambushed, hurt, or at Night. When hurt, 60% chance to slip away. |
| Weem | Alcohol Shot | For the chain: ×2.05 damage, ×2 weapon bonus, an extra swing each round ("aggression up"); −3% hit, takes ×1.05 damage, −15% to flee. |
| Mokun | No Shower Shot | Toxic gas: 9–15 damage to up to 3 others in the zone, picked at random, allies included (×terrain, e.g. indoors ×1.25). Mokun is immune. |
| Mark | Hardware Shot | Random gadget (1:1:1): robotic arm (×1.8 damage, +4 armor for the chain), taser (85% hit, 16–24 damage + 1-round stun), or bomb (22–32 to each visible enemy in the fight, 12% chance to hit Mark for half). |
| Max | Roblox Shot | Crafts an item from a fixed pool by zone loot tier: weapon if he has none, else armor, else a survival item. Narration only names it. |
| Fight | Flash Flood Shot | Floods the zone for the phase (works on any map; ×1.4 near water). Everyone else takes 6–10, gets −12% hit and −20% to flee. Fight gets +15% hit and can track invisible targets. |
| Jonathan | Guitar Shot | Shockwave: 8–14 damage to everyone else in the zone, with a 20% chance to stun each. |
| Able | Vecna Shot | D&D d20 duel against one enemy (picked by the normal target selection). Both roll a d20 from the seeded engine RNG. Able higher: (difference × 24) magic damage, capped at 85 (one full HP bar). Tie or lower: nothing; the enemy's 20 does nothing special. **Natural 20** for Able: the enemy is defeated instantly, even against the enemy's 20. Enemy rolls a **natural 1**: the enemy is defeated instantly. Able rolls a **natural 1**: Able is defeated (both on double 1s). Per use: nothing 47.25%, damage 38.25%, enemy defeated 9.5%, Able defeated alone 4.75%, both 0.25%. Numbers in `BALANCE.skills.vecna`; the rule is `vecnaResolve()` in `src/engine/skills.ts`. |

**How Tahto picks.** The rule is fixed and deterministic, and the engine applies it, never the AI. It lives in `nerdOptions()` in `src/engine/skills.ts`, with constants in `BALANCE.skills.nerd.pick`.

- **Usable skills.** Only skills that can actually be used right now count: a visible target for single-target shots, enemies in the zone for area skills, stealth only when ambushed or forced, crafting only when solo, missing gear, or forced. The same use rules apply to everyone.
- **Score.** Each usable skill scores its expected value plus situational bonuses:
  - crowded zone for area skills (+8 per extra enemy, −12 per ally caught)
  - a finisher when the weakest visible enemy is nearly out of HP (+15)
  - an escape when hurt and losing (+25)
  - ambushed (+15 for Invisibility or Car)
  - water for Flash Flood (+8)
  - high ground for Valorant Shot (+6)
  - tracking an invisible enemy (+12)
  - healthy buffs (+5)
  - missing gear for crafting (+15)
  - Liverpool Shot's expected cramp cost (−4)
  - Vecna Shot's risk of his own natural 1 (−3 = 60 × 5%). Vecna Shot is usable whenever there's a visible target; Tahto rolls the d20 himself, so the same rules apply to him, including being defeated by his own 1.

The highest score wins, and the reason is the biggest bonus that applied. "Show the math" lists the three drawn skills, every score, the pick and the reason (e.g. *Tahto picks No Shower Shot from … · reason: crowded zone, so an area skill*), and the story says the same thing.

Every number is in `src/engine/config.ts`. Skill structure (effect type, duration, targets, tags, description) is in `src/engine/data/characters.ts`.

### MBTI

Each character has an `mbti` (set in `src/engine/data/characters.ts` as the last argument of `C(...)`; `null` = neutral):

| Satang | Tahto | Pann | Vincent | JJ | Joey | Titan | Teno | Weem | Mokun | Mark | Max | Fight | Jonathan | Able |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ESFP | ENTJ | INTP | INFJ | INTP | ESTJ | INTP | INFJ | INFP | ENTP | ISFP | ESTJ | ESFP | ISFP | ENFP |

MBTI is **behaviour-only**. It changes routing, choices and narration voice, but not how often a tribute fights or how likely they are to win:

| Letter pair | Effect |
|---|---|
| E / I | E drifts toward lively open/urban landmarks; I drifts toward covered zones (forest, indoor, underground). Crowd size plays no part. |
| S / N | S stays modest; N leans toward high-tier zones and supply drops. Loot find chance is the same for everyone. |
| T / F | T is more likely to betray an ally; F almost never does, and holds area skills when allies are near. Everyone forms alliances at the same rate. |
| J / P | J focuses the weakest target and may save a skill on a safe Day fight; P moves more randomly. |

Ambush initiative (who strikes first) is a coin flip, and the chance to avoid a fight is the same for everyone.

To check that MBTI stays neutral, run `npm run balance -- 6000 --mbti=random`. It gives every tribute a random MBTI each game and prints win ratio, fights per phase alive, and placement for each letter. Each pair should land close together (currently within 0.98–1.02). A test in `rules.test.ts` guards this too.

### Profile quotes

Each tribute has a profile quote, shown in the skill drawer (under the name) and on the victor card on the Results page. It follows the language toggle. Quotes are display text only: they live in the UI dictionaries as `quote.<id>` (`src/i18n/en.ts` and `src/i18n/th.ts`), not in the engine, so they never affect games, balance or narration. Each character shows only this quote; the old per-skill taglines were removed. A test in `i18n.test.ts` checks that every tribute has both an English and a Thai quote.

| Tribute | English | Thai |
|---|---|---|
| Satang | Liverpool is the biggest club in the world. | ลิเวอร์พูลคือทีมที่ใหญ่ที่สุดในโลก |
| Tahto | A nerd like me knows everything. 🤓 | เนิร์ดอย่างผมรู้หมดทุกอย่าง 🤓 |
| Pann | There can only be one king in this world. | ในโลกนี้ มีราชาได้แค่คนเดียว |
| Vincent | Hey, don't forget your seatbelt. | เฮ้ย มึงอย่าลืมคาดเข็มขัด |
| JJ | In this video, I'm going to show you how to play Enzo. | ในคลิปนี้ ผมจะมาสาธิตวิธีการเล่น Enzo ให้ดูครับ |
| Joey | Wanna get punched? I chug chicken breast smoothies every day. | อยากโดนต่อยมั้ย กูแดกสมูตตี้อกไก่ทุกวันเลยนะ |
| Titan | Can I get an Operator? | ขอออปหน่อย |
| Teno | No wonder nobody ever sees me. | ไม่แปลกใจเลยที่ไม่มีใครเห็นกู |
| Weem | 1 part liquor, 2 sweet, 1 sour. Drink up!!! | 1 เหล้า 2 หวาน 1 เปรี้ยว แดกเว้ยยยยยย |
| Mokun | I haven't showered in a week now. | ไม่ได้อาบน้ำมาอาทิตย์นึงละ |
| Mark | I made all this equipment myself. | อุปกรณ์ต่างๆ กุทำเองหมด |
| Max | yabba dabba doo yes yes yes | ยับบ้า แด็บบ้า ดู เยส เยส เยส |
| Fight | Wanna go swimming with me? | มาว่ายน้ำกับเค้ามั้ย |
| Jonathan | I've been through brawls and knife fights before. | ตีรันฟันแทงกูเคยแล้ว |
| Able | What chance do you have against my centuries of preparation? | เจ้ามีโอกาสอะไรต่อกรกับการเตรียมการนับร้อยปีของข้า? |

### Arenas

There are 10 fixed JSON maps in `src/engine/data/maps/`, listed alphabetically:

- The Amazon
- Bangkok
- Cairo
- Hong Kong
- Las Vegas
- Madrid
- New York
- Paris
- Sydney
- Tokyo

Each map has 7–8 zones themed on real landmarks. Each zone has terrain tags, adjacency, a loot tier and loot table, a hazard table, day/night modifiers, and x/y coordinates for the map view. Terrain modifies ambush odds, accuracy, ranged and vehicle effectiveness, and area damage (`BALANCE.terrain`).

---

## Defaults and assumptions

Choices I made where the brief left room. All are easy to change.

- **"Scenario chain"** means the rest of the current phase. Chain buffs (Car, Enzo, Protein, Invisibility, Alcohol, robotic arm, Flood) last for the scenario they're used in, plus anything else that happens in that phase.
- **Start:** everyone starts at the map's central landmark (the Cornucopia), so Day 1 is a bloodbath for those who stay.
- **Encounters:** each unit (a solo tribute or allies travelling together) gets one scenario per phase. Two units meeting roll, in order:
  1. Alliance: 20%, max 3 members.
  2. Standoff: 18%, +15% if both sides are hurt.
  3. Ambush: 20% Day / 36% Night, ± terrain.
  4. Otherwise, a fight.

  Fights last up to 3 rounds. The weaker side may try to flee between rounds (50%, modified by chains, flood, or whiskey).
- **Late-game pressure (pacing).** Pressure is the share of the roster already defeated: 0 at the start, close to 1 near the end. As it rises:
  - the alliance chance, the standoff chance and the flee chance are each multiplied by (1 − pressure), so fewer alliances form, fewer fights are avoided, and there's nowhere left to run;
  - units are less likely to go off alone when others share their zone;
  - healthy tributes hunt harder;
  - everyone is pulled toward the Cornucopia.

  The rules are the same for every tribute, so MBTI stays behaviour-only. The math panel shows a "late-game pressure" multiplier on those rolls. Settings: `pressure*` in `BALANCE.encounters`, `BALANCE.movement` and `BALANCE.combat`.
- **Alliances** dissolve when 3 or fewer tributes remain. Betrayal chance is small (3%; +2% for T types, lower for F types, +10% late in the game).
- **Zone closing:** from Day 2, one outer zone closes every phase (Day and Night). The remaining zones always stay connected. Tributes inside a closing zone are moved out.
- **Final Showdown:** after 7 cycles, every zone except the Cornucopia closes, alliances end, and nobody can flee or avoid a fight. As a hard stop after 4 more phases, the Gamemakers end it and the highest HP wins. About 10% of games reach the Showdown.
- **There is always exactly one victor.** If a hit would defeat the very last tribute standing, they hang on at 1 HP. For Vecna Shot's double natural 1 the caster's own 1 resolves first, so in the final two the caster is defeated and the other tribute hangs on at 1 HP and wins.
- **Loot:** the victor of a defeat takes the best item from the fallen tribute. Inventory is 1 weapon, 1 armor, and 2 survival items. Survival items are used automatically below 65% HP.
- **Roster size:** 4–15 tributes (dashboard, Select all, Random N and game URLs all enforce `MIN_PLAYERS`/`MAX_PLAYERS`). The dashboard warns when the roster exceeds the map's comfortable capacity (`zones × 2 − 1`): 15 on the 8-zone maps, 13 on the 7-zone maps. Rechecked with 1,500 games per map: a full 15-tribute game plays like a capacity-sized one on every map (same average cycles, Showdown rate and Day 1 defeats).
- **Game id** = hash of seed, map, roster, and engine version. Replaying a game doesn't create a duplicate history entry. After a deploy that bumped `ENGINE_VERSION` (see "Engine version and releases"), earlier games show an **older engine version** badge in Past games (the version is recovered from the id, so no database change is needed), their links show the notice above, and **Delete old-engine games** clears them in one go.
- **Past games** shows the latest 20 games, kept in the browser's `localStorage` (up to 50). Each row has **Delete**, and **Clear all history** removes everything; both ask for confirmation, and both also remove that game's cached AI narration (`kk-narr:*`). Settings (language, theme, last roster) are kept. Replaying a deleted game adds it back. With Supabase, see "Shared history" below.
- **Selection persistence:** the dashboard keeps your roster and map in the URL (`#/?sel=…&map=…`, shareable) and in `localStorage`.
- **Avatars** are photos from `src/assets/avatars/`, with coloured initials as the fallback (see "Avatars").

## Balance tuning

```bash
npm run balance                  # 5,000 games, random rosters (4–15) and maps
npm run balance -- 20000         # more games
npm run balance -- 5000 paris    # one map only
npm run balance -- 5000 all 15   # fixed roster size
npm run balance -- 6000 --mbti=random  # random MBTI per tribute → per-letter neutrality table
npm run balance -- 6000 --mbti=none    # everyone neutral → pure skill balance
```

The report prints each character's win rate next to their fair share (1 ÷ roster size), the ratio between the two, average defeats, and average finishing position. The target band is 0.85–1.15 (`BALANCE_TARGET.ratio` in `src/engine/config.ts`); ratios above it are flagged ▲ and below it ▼.

The band is also enforced: `src/engine/__tests__/balance.test.ts` runs 30,000 seeded games (`BALANCE_TARGET.testGames`, the same games as `npm run balance -- 30000`) and fails `npm test`, and so the deploy workflow, if any tribute leaves the band. It's deterministic, so it never flakes; it only changes when the engine or the numbers change. It adds about 20 seconds to `npm test`. At the time of writing, the 30,000-game run puts every tribute between 0.89 and 1.05 (Tahto 1.04).

At the time of writing (engine v1, 15 tributes, Tahto drawing from all 14 skills), the standard 6,000-game run puts every tribute between 0.91× and 1.12× fair share, with Tahto at 1.08 and Mokun at 1.12. A single ratio at 6,000 games has a standard error of about ±0.05, though: over 100,000 games every tribute lands between 0.89 and 1.06, with Tahto at 1.01, Able at 1.01 and Mokun at 1.01. Games average **5.57 cycles**, and 9.7% reach the Final Showdown. By roster size (6,000 games):

| Roster size | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Avg cycles | 4.4 | 4.9 | 5.2 | 5.5 | 5.6 | 5.8 | 5.7 | 5.9 | 6.0 | 6.0 | 5.9 | 5.9 |

**Tuning Able.** Vecna Shot's `marginMult` started at 6 (Able 0.67). The self-defeat risk is 5% per use, so the damage has to be big: once margin × mult reaches 85 the hit is lethal from full HP, which caps Able at about 1.0 however high the multiplier goes (100,000 games: 18 → 0.96, 22 → 0.98, 24 → 0.99, 26 → 1.00). It's set to 24 with the cap at 85, and no other character needed changes.

The report prints average cycles and Showdown % for every roster size. Edit `src/engine/config.ts` and re-run.

## Tests

`npm test` runs Vitest:

- **`determinism.test.ts`:** same seed + roster + map gives an identical log on every map and on random rosters; different seeds differ; the engine is independent of `Math.random`.
- **`rules.test.ts`:**
  - Game structure: one winner, Day/Night alternation, equal base stats, the defeated never act, every fight records its rolls.
  - Skill rules: one use per cycle; Mokun is immune to his own gas; area skills hit allies and bystanders; King Shot instant-defeats about 15% of the time; invisible tributes are only hit by area skills or a flood tracker; Roblox crafting stays inside its pool; all three Hardware gadgets appear and only the bomb backfires; Tahto draws 3 of the 14 other skills, holds them, and every use is one of them; the Car carries allies.
  - MBTI: the assigned types, `null` = neutral, and a 2,500-game random-MBTI check that no letter shifts win rate by more than 10% or fight frequency by more than 8%.
- **`cramp-nerd.test.ts`:** cramps happen on about 20% of kicks; a cramp on cycle N means no skill on N+1, a "still cramping" event on N+1, and the skill back on N+2; the cramp doesn't stop fighting or cost HP; the cramp applies to Tahto when he uses Liverpool Shot (no draw while locked); Tahto's pick is deterministic and scenario-dependent (the same three skills give Protein when calm, No Shower in a crowd, Liverpool to finish a weak target, Car to escape, Invisibility when ambushed, Roblox when solo); he never picks a skill the use rules would refuse; and every pick is logged with its scores and reason.
- **`vecna.test.ts`:** every face rule (Able's 20 beats the enemy's 20, the enemy's 20 does nothing, ties do nothing, natural 1s); damage = margin × `marginMult`, capped; the exact odds over all 400 roll pairs and over 400,000 seeded rolls (nothing 47.25%, damage 38.25%, enemy defeated 9.5%, Able alone 4.75%, both 0.25%); real games roll both d20s from the engine RNG with the same odds; the right tribute is defeated for each outcome, and Able's own 1 gives nobody a kill; double 1s with others alive defeat both, and in the final two Able is defeated while the opponent survives at 1 HP and wins; "Show the math" shows both rolls, the margin, the damage and the natural 20/1 rule in English and Thai; Tahto's Vecna Shot score, his own d20 and his defeat by his own 1; full 15-tribute rosters on every map are complete and deterministic.
- **`balance.test.ts`:** every tribute's win ratio over 30,000 seeded games stays inside `BALANCE_TARGET.ratio` (0.85–1.15); the failure message names who is outside and by how much.
- **`storage.test.ts`:** a saved game's engine version is recovered from its id (current, or unknown for any other version); other-version games are flagged; deleting one game also removes its cached narration in both languages and nothing else; Clear all removes every game and all cached narration but keeps settings, and with shared history only hides shared games (never deletes them, even with a delete policy); Delete removes exactly the chosen games in localStorage mode; with shared history and no delete policy the games are hidden on this device but stay in the shared table; with a delete policy they're deleted for everyone; hiding doesn't leave the list short; replaying a deleted game brings it back; and all old-engine games can be deleted in one go.
- **`release.test.ts`:** the release check's decisions and messages (no change; changed → bump to N+1; bumped but unchanged; bumped but fingerprint not updated; wrong bump). The comparison itself is the manual `npm run release:check`.
- **`nerd-draw.test.ts`:** Tahto draws 3 distinct skills from the 14 other skills and never Nerd Shot; he draws and successfully uses all 14 even when their owners aren't playing; draws are deterministic for the same seed, roster and map; every skill he can draw has an expected value and a usable, finite score; and in both languages the facts, skill descriptions, templates and "Show the math" never name a character who isn't playing (a copied No Shower Shot is described as "Tahto is immune"). The validator rejects "Mokun's No Shower Shot" when Mokun isn't in the scenario (English and Thai) and accepts the skill name alone.
- **`SkillDrawer.test.ts`:** the drawer, rendered for all 15 characters in English and Thai, shows exactly one profile quote and none of the 30 removed taglines.
- **`maps.test.ts`:** 10 maps in alphabetical order; each has 6–8 zones, symmetric adjacency, a connected graph, and valid items, hazards, and terrain.
- **`client.test.ts`:** with AI narration on, a 5xx, other 4xx or malformed reply is not retried and falls back to templates; a 429 (honouring Retry-After) and a network error are retried once; a validator rejection gets one rewrite with the reasons as feedback. With `VITE_NARRATE_URL` unset, narrating a whole game makes no network calls.
- **`narration.test.ts`:** in both English and Thai, the validator accepts faithful narration and rejects unknown names, invented, missing or misattributed defeats, graphic or death wording, and over-long text (in Thai mode, also non-Thai text). Templates pass the validator for real scenarios in both languages, Thai templates contain no English filler, narration falls back to templates without a Worker, and the cache key differs per language. Vecna Shot facts and templates pass the validator for every outcome (nothing, damage, natural 20, the enemy's 1, Able's own 1, double 1s, including the final-two case) in both languages, natural AI-style wording for each outcome is accepted (including "Able is defeated by his own roll"), and "Able to…" at the start of a sentence isn't mistaken for the tribute. Standoffs with three or more tributes never say "both" (story, math labels or why) in either language, and list everyone once.
- **`i18n.test.ts`:** both UI dictionaries have identical keys (and every Vecna Shot key exists in both); every tribute has an English and a Thai profile quote with the exact wording; no empty values, and matching `{placeholders}`. Thai content covers every skill, effect, map, zone, hazard and item. Games are identical whichever language is rendered, and every roll the engine records renders fully (no missing keys or placeholders) in every language.

---

## Optional features

Everything below is optional. Without it the site works fully: template narration, history in `localStorage`.

### Environment variables

These are build-time values: set them in `.env.local` for local development (see `.env.example`) or as GitHub Actions **variables** (Settings → Secrets and variables → Actions → Variables) for the deployed site, then re-run the deploy workflow. They end up in public JavaScript, so **never put the Anthropic API key here**.

| Variable | Purpose |
|---|---|
| `VITE_NARRATE_URL` | Base URL of the deployed Worker, e.g. `https://kupenkonsang-narrator.<you>.workers.dev`. Without it, narration uses templates and no AI code is built in. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Store past games in Supabase. Without them, games are stored in `localStorage` and the Supabase client isn't built in; with them it's loaded on demand as a separate chunk. |

### AI narration (Cloudflare Worker + API key)

The Worker has a single endpoint, `POST /narrate`. It holds the Anthropic API key, calls the Messages API, and returns `{ "text": "..." }`. The request body is `{ lang: "en" | "th", facts, history, allowedNames, feedback? }`. With `lang: "th"` the prompt asks for Thai, with the same rules: only known names, no invented defeats, nothing graphic, names and skill names kept in English letters. **After changing the Worker, redeploy it with `npx wrangler deploy`**; Thai AI narration needs the updated Worker.

```bash
cd worker
npm install
npx wrangler login                        # opens a browser once
npx wrangler secret put ANTHROPIC_API_KEY # paste your key; it's stored encrypted in Cloudflare
npx wrangler deploy                       # prints https://kupenkonsang-narrator.<you>.workers.dev
```

Then set `VITE_NARRATE_URL` to that URL (no trailing `/narrate`) as a GitHub Actions variable and re-run the deploy workflow.

**Where the API key lives:** only in the Worker, as a Cloudflare secret (`wrangler secret put ANTHROPIC_API_KEY`, or Cloudflare dashboard → Workers → kupenkonsang-narrator → Settings → Variables and Secrets). It never appears in the frontend code, the repo, or `wrangler.toml`.

Worker settings in `worker/wrangler.toml`:

| Var | Default | Notes |
|---|---|---|
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Any Claude model id. For cheaper narration you could switch to `claude-haiku-5-5`. |
| `ALLOWED_ORIGINS` | `https://thetrapperxd.github.io,http://localhost:5173,http://localhost:4173` | CORS allow-list. Requests from any other browser origin get a 403. |

Local Worker development: copy `worker/.dev.vars.example` to `worker/.dev.vars`, add your key, then run `npm run dev` inside `worker/` (it listens on `http://localhost:8787`). Point the frontend at it with `VITE_NARRATE_URL=http://localhost:8787` in `.env.local`.

Request details: the Worker sends `output_config.effort: "low"`, since narration is simple. It also opts into server-side refusal fallbacks (`fallbacks: "default"`), so a policy decline retries on the API's default fallback model; on models without fallback support this does nothing. Request bodies are capped at 20 KB and must look like a narration request, so the Worker doesn't work as a general-purpose LLM proxy.


### Shared history (Supabase)

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor. It creates a single `games` table (`id, seed, roster, map, result`, plus `created_at`) with row-level security that allows anyone to read and insert, but not update or delete.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API) as GitHub variables or in `.env.local`.

Saves always go to `localStorage` too. If Supabase is unreachable, the app falls back to local history.

**Deleting past games with Supabase.** The default policies allow read and insert only, so with Supabase enabled **only the local copy is deleted**: **Delete** and **Clear all history** remove the games (and their cached narration) from that browser and hide the shared rows on that device, while everyone else still sees them. To make the per-game **Delete** remove a game from the shared history for everyone, run the optional, commented-out policy at the bottom of `supabase/schema.sql`. Because the anon key is public, that lets **any visitor delete any game**, so only enable it if that's acceptable. **Clear all history** never deletes shared rows, even with that policy.
