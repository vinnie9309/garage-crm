import { describe, expect, it } from 'vitest';
import type { User } from '../api/types';
import { hasRole } from './auth';

describe('hasRole', () => {
  const advisor = { role: 'advisor' } as User;
  it('is true for a listed role only', () => {
    expect(hasRole(advisor, ['owner', 'advisor'])).toBe(true);
    expect(hasRole(advisor, ['owner'])).toBe(false);
  });
  it('is false while logged out or still checking', () => {
    expect(hasRole(null, ['owner'])).toBe(false);
    expect(hasRole(undefined, ['owner'])).toBe(false);
  });
});
