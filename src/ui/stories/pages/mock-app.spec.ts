/**
 * @module stories/pages/mock-app.spec
 * @description The mock environment boots the real application against the fake server.
 */
import { ApplicationRef, Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appEn from '../../../frontend/src/assets/i18n/en.json';
import { MockAppComponent, mockAppProviders } from './mock-app';

@Component({
  selector: 'harness-test-host',
  standalone: true,
  imports: [MockAppComponent],
  template: '<harness-mock-app url="/workspace/ws-ops" />',
})
class HostComponent {}

function stubFetch() {
  const real = globalThis.fetch;
  const stub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/assets/i18n/en.json')) {
      return new Response(JSON.stringify(appEn), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(input, init);
  });
  vi.stubGlobal('fetch', stub);
  return stub;
}

function stubViewport(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /min-width/.test(query),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

async function mount(): Promise<{ appRef: ApplicationRef; stub: ReturnType<typeof stubFetch>; host: Element }> {
  stubViewport();
  const stub = stubFetch();
  const host = document.createElement('harness-test-host');
  document.body.appendChild(host);
  const appRef = await bootstrapApplication(HostComponent, { providers: mockAppProviders() });
  return { appRef, stub, host };
}

function clearBrowserState(): void {
  window.location.hash = '';
  localStorage.clear();
}

describe('mock application', () => {
  let appRef: ApplicationRef | null = null;
  let host: Element | null = null;

  afterEach(() => {
    appRef?.destroy();
    appRef = null;
    host?.remove();
    host = null;
    clearBrowserState();
    vi.unstubAllGlobals();
  });

  it('boots the workspace page and lists the Sales report session', async () => {
    ({ appRef, host } = await mount());
    let row: Element | null = null;
    await vi.waitFor(
      () => {
        row = document.querySelector('[data-testid="sessions-list-session-sales-report"]');
        expect(row?.textContent).toContain('Sales report');
      },
      { timeout: 15000 }
    );
    const button = row!.querySelector('button');
    expect(button).not.toBeNull();
    button!.click();
  });
});
