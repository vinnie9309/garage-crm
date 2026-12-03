import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { isReportable } from './sentry';

describe('isReportable', () => {
  it('skips 4xx: they are the user’s case, not a bug', () => {
    expect(isReportable(new ApiError(409, 'ALREADY_EXISTS', 'Plate exists'), true)).toBe(false);
    expect(isReportable(new ApiError(401, 'UNAUTHORIZED', 'Unauthorized'), true)).toBe(false);
  });

  it('skips 5xx the API answered: the API reports those itself', () => {
    expect(isReportable(new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong'), true)).toBe(false);
  });

  it('reports 5xx the API never answered, such as a proxy’s 502', () => {
    expect(isReportable(new ApiError(502, 'ERROR', 'Bad Gateway'), true)).toBe(true);
  });

  it('reports code bugs and failed connections, unless the device is offline', () => {
    expect(isReportable(new TypeError('x is undefined'), true)).toBe(true);
    expect(isReportable(new TypeError('Failed to fetch'), false)).toBe(false);
  });
});
