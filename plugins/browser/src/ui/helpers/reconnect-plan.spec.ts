import { describe, expect, it } from 'vitest';
import { BROWSER_BUSY_RETRY_MS, BROWSER_RECONNECT_DELAYS_MS, closePlan } from './reconnect-plan';

describe('closePlan', () => {
  it('stops with notices for 4404, 4503 and unknown codes', () => {
    expect(closePlan(4404, 0)).toEqual({ kind: 'stop', notice: 'gone' });
    expect(closePlan(4503, 0)).toEqual({ kind: 'stop', notice: 'no-chrome' });
    expect(closePlan(4401, 0)).toEqual({ kind: 'stop', notice: 'unauthorized' });
    expect(closePlan(4504, 0)).toEqual({ kind: 'stop', notice: 'unavailable' });
    expect(closePlan(4000, 0)).toEqual({ kind: 'stop', notice: 'failed' });
  });

  it('retries 1013 with the busy delay', () => {
    expect(BROWSER_BUSY_RETRY_MS).toBe(5000);
    expect(closePlan(1013, 0)).toEqual({ kind: 'retry', delayMs: 5000 });
    expect(closePlan(1013, 99)).toEqual({ kind: 'retry', delayMs: 5000 });
  });

  it('backs off on 1012, 1006, 1001 and 1005, then reports lost', () => {
    expect(BROWSER_RECONNECT_DELAYS_MS).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000, 8000]);
    for (const code of [1012, 1006, 1001, 1005]) {
      expect(closePlan(code, 0)).toEqual({ kind: 'retry', delayMs: 500 });
      expect(closePlan(code, 3)).toEqual({ kind: 'retry', delayMs: 4000 });
      expect(closePlan(code, 8)).toEqual({ kind: 'lost' });
    }
  });
});
