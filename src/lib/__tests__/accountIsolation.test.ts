import { describe, expect, it } from 'vitest';
import { shouldResetLocalCacheForUser } from '../storage';

describe('multi-user local cache isolation', () => {
  it('only resets local cache when switching from one signed-in user to another', () => {
    expect(shouldResetLocalCacheForUser(null, 'user-a')).toBe(false);
    expect(shouldResetLocalCacheForUser('user-a', 'user-a')).toBe(false);
    expect(shouldResetLocalCacheForUser('user-a', 'user-b')).toBe(true);
  });
});
