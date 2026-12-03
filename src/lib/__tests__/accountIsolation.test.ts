import { describe, expect, it } from 'vitest';
import { normalizeSplitId } from '../../data/splits';
import { shouldResetLocalCacheForUser } from '../storage';

describe('multi-user local cache isolation & settings migration', () => {
  it('only resets local cache when switching from one signed-in user to another', () => {
    expect(shouldResetLocalCacheForUser(null, 'user-a')).toBe(false);
    expect(shouldResetLocalCacheForUser('user-a', 'user-a')).toBe(false);
    expect(shouldResetLocalCacheForUser('user-a', 'user-b')).toBe(true);
  });

  it('normalizes valid split IDs and safely falls back for unknown legacy split IDs', () => {
    expect(normalizeSplitId('ppl')).toBe('ppl');
    expect(normalizeSplitId('torso_limbs')).toBe('torso_limbs');
    expect(normalizeSplitId('unknown_legacy_split')).toBe('ppl');
    expect(normalizeSplitId(undefined)).toBe('ppl');
  });
});
