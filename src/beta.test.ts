import { describe, expect, it } from 'vitest';
import { versionLabel } from './beta';

describe('versionLabel', () => {
  it('returns plain version for production builds', () => {
    expect(versionLabel(null)).toBe(__APP_VERSION__);
  });

  it('includes branch and commit for beta builds', () => {
    expect(versionLabel({ branch: 'feat/harvest', next: {} })).toBe(
      `${__APP_VERSION__} beta · feat/harvest · ${__COMMIT__}`,
    );
  });
});
