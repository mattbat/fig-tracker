import { beforeEach, describe, expect, it } from 'vitest';
import { markVersionSeen, releaseToShow, SEEN_KEY, seenVersion } from './whatsNew';

describe('whatsNew', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('marks version seen on fresh install with no orchard data', () => {
    expect(seenVersion()).toBeNull();
    expect(releaseToShow(false, '0.1.0')).toBeNull();
    expect(localStorage.getItem(SEEN_KEY)).toBe('0.1.0');
  });

  it('returns null once current version has been seen', () => {
    markVersionSeen('0.2.0');
    expect(releaseToShow(true, '0.2.0')).toBeNull();
  });
});
