import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPluginActive, setActivePlugins } from '@harness/ui';
import { HarnessApiClient, type HarnessPluginStatus } from '../services/harness-api.client';
import {
  DcfHarnessPluginActivity,
  PLUGIN_ACTIVITY_DEBOUNCE_MS,
  applyPluginStatuses,
} from './plugin-activity.provider';

function status(id: string, enabled: boolean): HarnessPluginStatus {
  return {
    id,
    name: `@decaf-ts/harness-${id}`,
    version: '0.1.0',
    directory: `/plugins/${id}`,
    bundles: [],
    enabled,
  };
}

describe('DcfHarnessPluginActivity', () => {
  let frame: ((frame: { channel: string }) => void) | undefined;
  let statuses: HarnessPluginStatus[];
  let aborted: boolean;
  let activity: DcfHarnessPluginActivity | undefined;

  function configure(): DcfHarnessPluginActivity {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DcfHarnessPluginActivity,
        {
          provide: HarnessApiClient,
          useValue: {
            pluginStatuses: vi.fn(async () => statuses.map((row) => ({ ...row }))),
            startCatalogStream: vi.fn((handlers: { onFrame?: (frame: { channel: string }) => void }) => {
              frame = handlers.onFrame;
              return {
                controller: {
                  abort: () => {
                    aborted = true;
                  },
                },
                ready: Promise.resolve(),
              };
            }),
          },
        },
      ],
    });
    return TestBed.inject(DcfHarnessPluginActivity);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    frame = undefined;
    aborted = false;
    statuses = [status('git', true), status('browser', false)];
    lastKeyReset();
    setActivePlugins(null);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    setActivePlugins(null);
    vi.useRealTimers();
  });

  it('reads the statuses at start and publishes the enabled plugins', async () => {
    activity = configure();
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive('git')).toBe(true);
    expect(isPluginActive('@decaf-ts/harness-git')).toBe(true);
    expect(isPluginActive('browser')).toBe(false);
    expect(isPluginActive('files')).toBe(false);
    expect(isPluginActive(undefined)).toBe(true);
  });

  it('reads once more when a frame-triggered read returns the same answer', async () => {
    activity = configure();
    await vi.advanceTimersByTimeAsync(0);
    statuses = [status('git', true), status('browser', true)];
    frame?.({ channel: 'plugin.catalog' });
    frame?.({ channel: 'plugin.catalog' });
    await vi.advanceTimersByTimeAsync(PLUGIN_ACTIVITY_DEBOUNCE_MS - 1);
    expect(isPluginActive('browser')).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isPluginActive('browser')).toBe(true);
  });

  it('a frame-triggered read that changed the answer reads no second time', async () => {
    activity = configure();
    await vi.advanceTimersByTimeAsync(0);
    const api = TestBed.inject(HarnessApiClient) as unknown as {
      pluginStatuses: ReturnType<typeof vi.fn>;
    };
    statuses = [status('git', false)];
    frame?.({ channel: 'plugin.catalog' });
    await vi.advanceTimersByTimeAsync(PLUGIN_ACTIVITY_DEBOUNCE_MS);
    expect(isPluginActive('git')).toBe(false);
    const calls = api.pluginStatuses.mock.calls.length;
    await vi.advanceTimersByTimeAsync(PLUGIN_ACTIVITY_DEBOUNCE_MS * 2);
    expect(api.pluginStatuses.mock.calls.length).toBe(calls);
  });

  it('a frame of another channel is ignored', async () => {
    activity = configure();
    await vi.advanceTimersByTimeAsync(0);
    const api = TestBed.inject(HarnessApiClient) as unknown as {
      pluginStatuses: ReturnType<typeof vi.fn>;
    };
    const calls = api.pluginStatuses.mock.calls.length;
    frame?.({ channel: 'session/event' });
    await vi.advanceTimersByTimeAsync(PLUGIN_ACTIVITY_DEBOUNCE_MS * 2);
    expect(api.pluginStatuses.mock.calls.length).toBe(calls);
  });

  it('reads again on window focus', async () => {
    activity = configure();
    await vi.advanceTimersByTimeAsync(0);
    statuses = [status('git', true), status('terminal', true)];
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(isPluginActive('terminal')).toBe(true);
  });

  it('publishes the statuses of the settings toggle', () => {
    expect(applyPluginStatuses([status('git', true), status('terminal', false)])).toBe(true);
    expect(isPluginActive('git')).toBe(true);
    expect(isPluginActive('terminal')).toBe(false);
    expect(applyPluginStatuses([status('git', true)])).toBe(false);
  });
});

/** Forgets the module-level previous answer between tests. */
function lastKeyReset(): void {
  applyPluginStatuses([]);
}
