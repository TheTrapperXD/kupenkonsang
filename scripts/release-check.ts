/**
 * Pre-deploy engine check. Manual on purpose: it is not part of `npm test` or CI, so development is never blocked.
 *
 *   npm run release:check              # compare the engine with engine-fingerprint.json and say whether to bump
 *   npm run release:check -- --update  # record the current engine (after a bump, or for a version not deployed yet)
 *
 * "Deployed" = the engine-fingerprint.json on origin/main (a push to main deploys). Run `git fetch` first so it's
 * current. Exit code 0 only for "no engine change, don't bump".
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE_VERSION } from '../src/engine/simulate';
import { computeFingerprint, decide, type FingerprintFile } from './release';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'engine-fingerprint.json');
const update = process.argv.includes('--update');

/**
 * Engine version that is live: the fingerprint's version on origin/main. null = nothing deployed yet (origin/main has
 * no fingerprint). If git can't tell (no repo, no origin/main), assume the recorded version IS live, the safe default.
 */
function deployedVersion(recordedVersion: number): { version: number | null; note: string } {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  try {
    git('rev-parse', '--verify', 'origin/main');
  } catch {
    return { version: recordedVersion, note: `can't read origin/main, so v${recordedVersion} is assumed to be deployed` };
  }
  try {
    const live = JSON.parse(git('show', 'origin/main:engine-fingerprint.json')) as FingerprintFile;
    return { version: live.engineVersion, note: `live (origin/main, as of the last git fetch): v${live.engineVersion}` };
  } catch {
    return { version: null, note: 'nothing deployed yet (origin/main has no engine-fingerprint.json, as of the last git fetch)' };
  }
}

const current = computeFingerprint();
const recorded: FingerprintFile | null = fs.existsSync(FILE) ? (JSON.parse(fs.readFileSync(FILE, 'utf8')) as FingerprintFile) : null;

const write = () => {
  const out: FingerprintFile = {
    engineVersion: ENGINE_VERSION,
    games: current.games,
    sha256: current.sha256,
    recordedOn: new Date().toLocaleDateString('sv-SE'), // local YYYY-MM-DD
    note: 'Fingerprint of the engine the next deploy ships (and, once pushed to main, the deployed one). Update only with `npm run release:check -- --update`.',
  };
  fs.writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n');
  console.log(`Recorded engine v${ENGINE_VERSION} (${current.games} games, ${current.sha256.slice(0, 16)}…) in engine-fingerprint.json.`);
};

if (!recorded) {
  if (!update) {
    console.log('No engine-fingerprint.json yet. Run `npm run release:check -- --update` to record the current engine as the baseline.');
    process.exit(1);
  }
  write();
  process.exit(0);
}

const deployed = deployedVersion(recorded.engineVersion);
const result = decide(recorded, { engineVersion: ENGINE_VERSION, sha256: current.sha256 }, deployed.version);
console.log(result.message);
console.log(
  `  recorded: v${recorded.engineVersion} ${recorded.sha256.slice(0, 16)}… (${recorded.recordedOn}) · current: v${ENGINE_VERSION} ${current.sha256.slice(0, 16)}… · ${deployed.note}`,
);

if (update) {
  // Never overwrite a deployed version's baseline under the same number; only a correct bump, or a version that
  // hasn't been deployed yet, may be (re-)recorded.
  if (result.canRecord) write();
  else if (result.verdict === 'unchanged') console.log('Nothing to update.');
  else console.log('Not updating: fix ENGINE_VERSION first (see above).');
  process.exit(result.canRecord || result.verdict === 'unchanged' ? 0 : 1);
}

if (result.verdict === 'changed') console.log(`  next: set ENGINE_VERSION = ${recorded.engineVersion + 1} in src/engine/simulate.ts, then run \`npm run release:check -- --update\`, then commit both.`);
if (result.verdict === 'bumped-not-recorded' || result.verdict === 'changed-undeployed')
  console.log('  next: run `npm run release:check -- --update`, then commit engine-fingerprint.json.');
process.exit(result.ok ? 0 : 1);
