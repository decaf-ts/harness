/**
 * @module stories/pages/mock-app.spec
 * @description The mock environment boots the real application against the fake server.
 */
import { ApplicationRef, Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { NgxMenuService } from '@decaf-ts/for-angular';
import { WorkspaceService } from '@harness/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appEn from '../../../frontend/src/assets/i18n/en.json';
import { MockAppComponent, mockAppProviders } from './mock-app';
import { SESSIONS } from './sessions';
import { WorkspaceMockServer } from './workspace-mock-server';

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
  const appRef = await bootstrapApplication(HostComponent, { providers: mockAppProviders(SESSIONS, WorkspaceMockServer) });
  return { appRef, stub, host };
}

async function openSalesReport(appRef: ApplicationRef): Promise<void> {
  const workspaces = appRef.injector.get(WorkspaceService);
  let row: Element | null = null;
  // Wait for the page data load to finish too: a click before it completes is overwritten by the
  // initial route selection, which starts a draft session.
  await vi.waitFor(
    () => {
      row = document.querySelector('[data-testid="sessions-list-session-sales-report"]');
      expect(row?.textContent).toContain('Sales report');
      expect(workspaces.loading()).toBe(false);
      expect(workspaces.activeWorkspaceId()).toBe('ws-ops');
    },
    { timeout: 15000 }
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  const button = row!.querySelector('button');
  expect(button).not.toBeNull();
  button!.click();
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
    await openSalesReport(appRef);
  });

  it('opens the Sales report and draws its charts and table', async () => {
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    await vi.waitFor(
      () => {
        // jsdom has no canvas, so ApexCharts cannot draw; the Gen UI chart nodes and the table
        // prove the blocks reached the renderer. The apex elements are proven in Storybook.
        expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(3);
        expect(document.querySelectorAll('ngx-decaf-harness-gen-ui-chart')).toHaveLength(3);
        expect(document.querySelectorAll('[data-testid="genui-table"]')).toHaveLength(1);
        expect(document.body.textContent).toContain('Net revenue');
        expect(document.body.textContent).toContain('Net revenue by month (thousand $)');
        expect(document.body.textContent).toContain('Wireless headphones');
      },
      { timeout: 15000 }
    );
  });

  it('streams the matching answer for a typed message', async () => {
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    await vi.waitFor(() => expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(3), {
      timeout: 15000,
    });
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="chat-composer-input"] textarea')!;
    textarea.value = 'show me the trend';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(
      () => {
        expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(4);
        expect(document.body.textContent?.split('Online and store revenue (thousand $)')).toHaveLength(3);
        expect(document.querySelector('[data-testid="workspace-chat-error"]')).toBeNull();
      },
      { timeout: 15000 }
    );
  });

  it('starts the Workspace clean when storage holds a collapsed sidebar choice', async () => {
    localStorage.setItem('harness.shell-sidebar.v1', JSON.stringify({ collapsed: true, fixed: false }));
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    const menu = appRef.injector.get(NgxMenuService);
    expect(menu.collapsed()).toBe(false);
    expect(menu.fixed()).toBe(true);
  });

  it('restores the stubbed fetch when the application is destroyed', async () => {
    const mounted = await mount();
    appRef = mounted.appRef;
    host = mounted.host;
    expect(globalThis.fetch).not.toBe(mounted.stub);
    appRef.destroy();
    appRef = null;
    expect(globalThis.fetch).toBe(mounted.stub);
  });
});
