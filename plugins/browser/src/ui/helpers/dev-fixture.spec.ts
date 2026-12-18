import { describe, expect, it } from 'vitest';
import { BROWSER_DEV_FIXTURE_QUERY_FLAG, devFixtureAllowed, devFixtureRequested } from './dev-fixture';

describe('dev fixture guard', () => {
  it('recognizes the explicit query flag', () => {
    expect(BROWSER_DEV_FIXTURE_QUERY_FLAG).toBe('browserFixture');
    expect(devFixtureRequested('?browserFixture=1')).toBe(true);
    expect(devFixtureRequested('?browserFixture=0')).toBe(false);
    expect(devFixtureRequested('?other=1')).toBe(false);
  });

  it('allows the fixture only in a dev build with an opt-in', () => {
    expect(devFixtureAllowed(false, true, '?browserFixture=1')).toBe(false);
    expect(devFixtureAllowed(false, false, '?browserFixture=1')).toBe(false);
    expect(devFixtureAllowed(true, false, '')).toBe(false);
    expect(devFixtureAllowed(true, true, '')).toBe(true);
    expect(devFixtureAllowed(true, false, '?browserFixture=1')).toBe(true);
  });
});
