import { describe, expect, it } from 'vitest';
import { installWay } from './install';

describe('installWay', () => {
  it('offers nothing once installed', () => {
    expect(installWay({ installed: true, ios: true, hasPrompt: true })).toBeNull();
  });
  it("prefers the browser's own prompt", () => {
    expect(installWay({ installed: false, ios: false, hasPrompt: true })).toBe('prompt');
  });
  it('explains Add to Home Screen on iOS, and hides elsewhere', () => {
    expect(installWay({ installed: false, ios: true, hasPrompt: false })).toBe('ios');
    expect(installWay({ installed: false, ios: false, hasPrompt: false })).toBeNull();
  });
});
