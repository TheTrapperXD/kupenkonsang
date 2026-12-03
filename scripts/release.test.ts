import { describe, expect, it } from 'vitest';
import { decide } from './release';

// Only the decision rules are tested here. The actual comparison with engine-fingerprint.json is the manual
// `npm run release:check`, deliberately not part of `npm test`, so engine work during development is never blocked.
describe('release check decisions', () => {
  const rec = { engineVersion: 1, sha256: 'aaa' };

  describe('v1 is live (deployed)', () => {
    it.each([
      [{ engineVersion: 1, sha256: 'aaa' }, 'unchanged', "no engine change, don't bump", false],
      [{ engineVersion: 1, sha256: 'bbb' }, 'changed', 'engine changed, bump ENGINE_VERSION to 2 and update the fingerprint before deploying', false],
      [{ engineVersion: 2, sha256: 'aaa' }, 'bumped-unchanged', 'bumped but engine unchanged', false],
      [{ engineVersion: 2, sha256: 'bbb' }, 'bumped-not-recorded', 'engine changed and ENGINE_VERSION is already 2', true],
      [{ engineVersion: 4, sha256: 'bbb' }, 'wrong-bump', 'set it to 2', false],
    ] as const)('%o → %s', (current, verdict, message, canRecord) => {
      const r = decide(rec, current, 1);
      expect(r.verdict).toBe(verdict);
      expect(r.message).toContain(message);
      expect(r.ok).toBe(verdict === 'unchanged');
      expect(r.canRecord).toBe(canRecord);
    });
  });

  describe('v1 not deployed yet (nothing on origin/main)', () => {
    it.each([
      [{ engineVersion: 1, sha256: 'aaa' }, 'unchanged', "no engine change, don't bump", false],
      [{ engineVersion: 1, sha256: 'bbb' }, 'changed-undeployed', "v1 hasn't been deployed yet: don't bump, re-record", true],
      [{ engineVersion: 2, sha256: 'bbb' }, 'wrong-bump', 'set ENGINE_VERSION back to 1', false],
      [{ engineVersion: 2, sha256: 'aaa' }, 'bumped-unchanged', 'bumped but engine unchanged', false],
    ] as const)('%o → %s', (current, verdict, message, canRecord) => {
      const r = decide(rec, current, null);
      expect(r.verdict).toBe(verdict);
      expect(r.message).toContain(message);
      expect(r.canRecord).toBe(canRecord);
    });
  });
});
