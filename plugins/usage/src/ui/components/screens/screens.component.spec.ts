import { TestBed } from '@angular/core/testing';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, type HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flat, setup, texts } from '../../testing/setup';
import { lastDays } from '../../helpers/period';
import { USAGE_COST_CLIENT } from '../../transport/cost.client';
import { DcfHarnessUsageScreensComponent } from './screens.component';

describe('DcfHarnessUsageScreensComponent', () => {
  let answer: (response: Response) => void;
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    fetch.mockReset().mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.stubGlobal('fetch', fetch);
    setup([
      { provide: HARNESS_UI_API_BASE, useValue: 'http://harness.test' },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => 'secret' },
    ]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mount() {
    const fixture = TestBed.createComponent(DcfHarnessUsageScreensComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const until = (check: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        check();
      });
    return { root, until };
  }

  it('C41 says that it is reading and that it failed', async () => {
    const { root, until } = mount();
    expect(root.querySelector('[data-testid="settings-card-loading"]')).not.toBeNull();
    expect(root.querySelector('[data-slot="empty"]')).toBeNull();
    answer(new Response('{}', { status: 500 }));
    await until(() => expect(root.querySelectorAll('[role="alert"]')).toHaveLength(1));
    expect(flat(root.querySelector('[role="alert"]'))).toContain(texts.error);
    expect(root.querySelector('[data-testid="settings-card-loading"]')).toBeNull();
    expect(root.querySelector('[data-slot="empty"]')).toBeNull();
    byTestId(root, 'settings-card-retry')!.querySelector('button')!.click();
    await until(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(root.querySelector('[data-testid="settings-card-loading"]')).not.toBeNull();
  });

  it('says that there are no calls once it knows', async () => {
    const { root, until } = mount();
    answer(new Response('[]'));
    await until(() => expect(root.querySelector('[data-slot="empty"]')).not.toBeNull());
    expect(root.querySelectorAll('[data-slot="empty"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="usage-cost-empty"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-tiles"]')).toBeNull();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer secret' });
  });

  it('takes another client', () => {
    const list = vi.fn(async (): Promise<HarnessCostRow[]> => []);
    TestBed.resetTestingModule();
    setup([{ provide: USAGE_COST_CLIENT, useValue: { list } }]);
    mount();
    expect(list).toHaveBeenCalledExactlyOnceWith(lastDays(92));
  });

  it('counts the days by the local date, today included', () => {
    expect(lastDays(92, new Date(2026, 11, 23, 23, 30))).toEqual({ from: '2026-09-23', to: '2026-12-23' });
    expect(lastDays(1, new Date(2026, 0, 1, 0, 5))).toEqual({ from: '2026-01-01', to: '2026-01-01' });
  });
});

const byTestId = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
