/**
 * Engine fingerprint for the release check (see scripts/release-check.ts and README, "Engine version and releases").
 *
 * The fingerprint is a SHA-256 over a fixed set of seeded games. Any change to engine behaviour (rules, numbers,
 * maps, characters, RNG use) changes at least one game and so the fingerprint. The `version` field of each log is
 * left out on purpose, so bumping ENGINE_VERSION alone does not change it.
 */
import { createHash } from 'node:crypto';
import { CHARACTERS, MAPS, MAX_PLAYERS, MIN_PLAYERS, Rng } from '../src/engine';
import { simulate } from '../src/engine/simulate';

export interface FingerprintFile {
  /** ENGINE_VERSION of the last deployed engine */
  engineVersion: number;
  games: number;
  sha256: string;
  recordedOn: string;
  note: string;
}

/** The fixed game set: random rosters/maps (a third with random MBTI), all 15 on every map, and a few duels. */
function* fingerprintGames() {
  const ids = CHARACTERS.map((c) => c.id);
  const rng = new Rng('engine-fingerprint');
  const letters = () => [rng.pick(['E', 'I']), rng.pick(['S', 'N']), rng.pick(['T', 'F']), rng.pick(['J', 'P'])].join('');
  for (let i = 0; i < 150; i++) {
    const roster = rng.sample(ids, rng.int(MIN_PLAYERS, MAX_PLAYERS));
    const mapId = rng.pick(MAPS).id;
    const mbti = i % 3 === 0 ? Object.fromEntries(roster.map((id) => [id, letters()])) : undefined;
    yield { seed: `fp-${i}`, mapId, roster, mbti };
  }
  for (const m of MAPS) yield { seed: `fp-full-${m.id}`, mapId: m.id, roster: ids };
  for (let i = 0; i < ids.length; i++) yield { seed: `fp-duel-${i}`, mapId: MAPS[i % MAPS.length].id, roster: [ids[i], ids[(i + 7) % ids.length]] };
}

export function computeFingerprint(): { games: number; sha256: string } {
  const hash = createHash('sha256');
  let games = 0;
  for (const input of fingerprintGames()) {
    const { version: _version, ...log } = simulate(input);
    hash.update(JSON.stringify(log));
    hash.update('\n');
    games++;
  }
  return { games, sha256: hash.digest('hex') };
}

type Verdict = 'unchanged' | 'changed' | 'changed-undeployed' | 'bumped-unchanged' | 'bumped-not-recorded' | 'wrong-bump';

/**
 * What to do before deploying.
 * @param recorded  engine-fingerprint.json in the working tree (the engine the next deploy is compared against)
 * @param current   the engine as it is now
 * @param deployedVersion  engineVersion of the fingerprint on origin/main (= what is live, since a push to main
 *   deploys); null = nothing deployed yet. Bumps are only for changes since the last DEPLOYED version, so while the
 *   recorded version hasn't been deployed, an engine change is re-recorded under the same number instead.
 */
export function decide(
  recorded: { engineVersion: number; sha256: string },
  current: { engineVersion: number; sha256: string },
  deployedVersion: number | null,
) {
  const sameEngine = recorded.sha256 === current.sha256;
  const n = recorded.engineVersion;
  const v = current.engineVersion;
  const recordedIsLive = deployedVersion !== null && deployedVersion >= n;
  let verdict: Verdict;
  let message: string;
  if (sameEngine && v === n) {
    verdict = 'unchanged';
    message = "no engine change, don't bump";
  } else if (sameEngine) {
    verdict = 'bumped-unchanged';
    message = `bumped but engine unchanged: set ENGINE_VERSION back to ${n} (src/engine/simulate.ts)`;
  } else if (!recordedIsLive) {
    // v<n> has never been deployed: no bump, just re-record v<n>.
    verdict = v === n ? 'changed-undeployed' : 'wrong-bump';
    message =
      v === n
        ? `engine changed, but v${n} hasn't been deployed yet: don't bump, re-record the fingerprint before deploying`
        : `engine changed, but v${n} hasn't been deployed yet: set ENGINE_VERSION back to ${n} and re-record the fingerprint`;
  } else if (v === n) {
    verdict = 'changed';
    message = `engine changed, bump ENGINE_VERSION to ${n + 1} and update the fingerprint before deploying`;
  } else if (v === n + 1) {
    verdict = 'bumped-not-recorded';
    message = `engine changed and ENGINE_VERSION is already ${n + 1}: update the fingerprint before deploying`;
  } else {
    verdict = 'wrong-bump';
    message = `engine changed, but ENGINE_VERSION is ${v}: set it to ${n + 1} (one bump per deploy), then update the fingerprint`;
  }
  /** `--update` may record the current engine only for these verdicts. */
  const canRecord = verdict === 'bumped-not-recorded' || verdict === 'changed-undeployed';
  return { verdict, message, ok: verdict === 'unchanged', canRecord };
}
