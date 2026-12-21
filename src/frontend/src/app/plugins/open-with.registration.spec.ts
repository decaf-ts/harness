import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  OpenWithButtonComponent,
  OPEN_WITH_TOPBAR_ENTRY,
  OPEN_WITH_TOPBAR_ENTRY_ID,
  OPEN_WITH_TOPBAR_ENTRY_ORDER,
} from './open-with.registration';
import { workspaceTopbarEntries } from './workspace-topbar.registration';

interface FakeResponseInit {
  status?: number;
  contentType?: string;
  bytes?: Uint8Array;
}

function fakeResponse(body: unknown, init: FakeResponseInit = {}): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? (init.contentType ?? 'application/json') : null,
    },
    json: async () => body,
    arrayBuffer: async () => (init.bytes ?? new Uint8Array()).buffer,
  } as unknown as Response;
}

const APPS = [
  { id: 'files.desktop', name: 'Files', kind: 'file-manager', icon: null },
  { id: 'gnome-terminal.desktop', name: 'GNOME Terminal', kind: 'terminal', icon: null },
  { id: 'acme-editor.desktop', name: 'Acme Editor', kind: 'editor', icon: '/open-with/apps/acme-editor.desktop/icon' },
  { id: 'broken-icon.desktop', name: 'Broken Icon Editor', kind: 'editor', icon: '/open-with/apps/broken-icon.desktop/icon' },
];

interface ApiOptions {
  apps?: unknown;
  appsStatus?: number;
  launchStatus?: number;
  launchMessage?: string;
}

function installApi(options: ApiOptions = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const launchBodies: Array<Record<string, unknown>> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/open-with/apps')) {
      const status = options.appsStatus ?? 200;
      return status === 200
        ? fakeResponse({ apps: options.apps ?? APPS }, { status })
        : fakeResponse(
            { status, error: '[OpenWithNotFoundError][404] missing', timestamp: '2026-12-21T17:14:04.021Z', path: '/open-with/apps', method: 'GET' },
            { status }
          );
    }
    if (url.endsWith('/icon')) {
      const status = url.includes('broken-icon') ? 404 : 200;
      return status === 200
        ? fakeResponse(null, { contentType: 'image/png', bytes: new Uint8Array([1, 2, 3]) })
        : fakeResponse(
            { status, error: '[OpenWithNotFoundError][404] no icon', timestamp: '2026-12-21T17:14:04.021Z', path: url, method: 'GET' },
            { status }
          );
    }
    if (url.endsWith('/open-with/launch')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      launchBodies.push(body);
      const status = options.launchStatus ?? 201;
      return status === 201
        ? fakeResponse({ opened: true, appId: body['appId'], appName: 'x' }, { status: 201 })
        : fakeResponse(
            {
              status,
              error: options.launchMessage ?? '[OpenWithLaunchError][502] Failed to launch Acme Editor: spawn acme-editor ENOENT',
              timestamp: '2026-12-21T17:14:04.021Z',
              path: '/open-with/launch',
              method: 'POST',
            },
            { status }
          );
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  Object.defineProperty(globalThis, 'fetch', { value: fetchMock, configurable: true, writable: true });
  return { fetchMock, calls, launchBodies };
}

async function create(options: {
  defaultEditor?: string | null;
  workspaceId?: string | null;
  workspacePath?: string;
  apiBaseUrl?: string;
  apiToken?: string;
} = {}) {
  TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', {
    harness: {
      openWith: {
        open: 'Open',
        main: { aria: 'Open workspace folder' },
        menu: { aria: 'Choose an application to open the workspace folder', copyPath: 'Copy path' },
        copied: 'Workspace path copied',
        copyFailed: 'Could not copy the workspace path',
        launchFailed: 'Failed to launch {app}: {reason}',
      },
    },
  });
  translate.use('en');
  const fixture = TestBed.createComponent(OpenWithButtonComponent);
  fixture.componentRef.setInput('workspaceId', options.workspaceId === undefined ? 'ws-1' : options.workspaceId);
  fixture.componentRef.setInput('workspacePath', options.workspacePath ?? '/tmp/ws');
  fixture.componentRef.setInput(
    'defaultEditor',
    options.defaultEditor === undefined ? 'acme-editor.desktop' : options.defaultEditor
  );
  fixture.componentRef.setInput('apiBaseUrl', options.apiBaseUrl ?? 'http://127.0.0.1:3080');
  fixture.componentRef.setInput('apiToken', options.apiToken ?? 'tok');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="open-with-control"]')).not.toBeNull();
  });
  return { fixture, el };
}

function buttonByTestId(el: HTMLElement, testId: string): HTMLButtonElement {
  const host = el.querySelector(`[data-testid="${testId}"]`);
  const button = host?.querySelector('button') ?? host;
  if (!button) throw new Error(`missing button ${testId}`);
  return button as HTMLButtonElement;
}

function menuItems(el: HTMLElement): HTMLButtonElement[] {
  return Array.from(el.querySelectorAll<HTMLButtonElement>('[role="menu"] [role="menuitem"]'));
}

describe('open-with topbar registration', () => {
  it('registers the open-with split button in the workspace topbar registry', () => {
    expect(OPEN_WITH_TOPBAR_ENTRY).toMatchObject({
      id: OPEN_WITH_TOPBAR_ENTRY_ID,
      order: OPEN_WITH_TOPBAR_ENTRY_ORDER,
      component: OpenWithButtonComponent,
      hostInputs: ['workspaceId', 'workspacePath', 'defaultEditor', 'apiBaseUrl', 'apiToken'],
    });
    expect(workspaceTopbarEntries().some((entry) => entry.id === OPEN_WITH_TOPBAR_ENTRY_ID)).toBe(true);
  });
});

describe('OpenWithButtonComponent split button', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('C18 the split button menu lists discovered file manager, terminals, editors and Copy path', async () => {
    const { calls } = installApi();
    const { fixture, el } = await create();
    const main = buttonByTestId(el, 'open-with-main');
    const trigger = buttonByTestId(el, 'open-with-menu-trigger');
    expect(main.getAttribute('aria-label')).toBe('Open workspace folder');
    expect(trigger.getAttribute('aria-label')).toBe('Choose an application to open the workspace folder');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menuItems(el).map((item) => item.textContent?.trim())).toEqual([
      'Files',
      'GNOME Terminal',
      'Acme Editor',
      'Broken Icon Editor',
      'Copy path',
    ]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="open-with-app-acme-editor.desktop"] img')).not.toBeNull();
    });
    expect(el.querySelector('[data-testid="open-with-app-files.desktop"] img')).toBeNull();
    expect(el.querySelector('[data-testid="open-with-app-files.desktop"] ngx-decaf-icon')).not.toBeNull();
    expect(el.querySelector('[data-testid="open-with-app-gnome-terminal.desktop"] ngx-decaf-icon')).not.toBeNull();
    expect(el.querySelector('[data-testid="open-with-app-broken-icon.desktop"] img')).toBeNull();
    expect(el.querySelector('[data-testid="open-with-app-broken-icon.desktop"] ngx-decaf-icon')).not.toBeNull();
    const iconCall = calls.find((call) => call.url.endsWith('/open-with/apps/acme-editor.desktop/icon'));
    expect(iconCall).toBeDefined();
    expect((iconCall?.init?.headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    expect(iconCall?.url).toBe('http://127.0.0.1:3080/open-with/apps/acme-editor.desktop/icon');
  });

  it('C19 the main action opens the discovered default editor or falls back to the file manager', async () => {
    installApi();
    const first = await create({ defaultEditor: 'acme-editor.desktop' });
    buttonByTestId(first.el, 'open-with-main').click();
    await vi.waitFor(() => expect((globalThis.fetch as any).mock.results.length).toBeGreaterThan(0));
    const firstLaunch = async () => {
      const calls = (globalThis.fetch as any).mock.calls as Array<[string, RequestInit?]>;
      return calls.filter(([url]) => String(url).endsWith('/open-with/launch'));
    };
    await vi.waitFor(async () => expect((await firstLaunch()).length).toBe(1));
    expect(JSON.parse(String((await firstLaunch())[0][1]?.body))).toEqual({
      workspaceId: 'ws-1',
      appId: 'acme-editor.desktop',
    });

    TestBed.resetTestingModule();
    installApi();
    const second = await create({ defaultEditor: null });
    buttonByTestId(second.el, 'open-with-main').click();
    await vi.waitFor(async () => expect((await firstLaunch()).length).toBe(1));
    expect(JSON.parse(String((await firstLaunch())[0][1]?.body))).toEqual({
      workspaceId: 'ws-1',
      appId: 'files.desktop',
    });

    TestBed.resetTestingModule();
    installApi();
    const third = await create({ defaultEditor: 'gone.desktop' });
    buttonByTestId(third.el, 'open-with-main').click();
    await vi.waitFor(async () => expect((await firstLaunch()).length).toBe(1));
    expect(JSON.parse(String((await firstLaunch())[0][1]?.body))).toEqual({
      workspaceId: 'ws-1',
      appId: 'files.desktop',
    });

    TestBed.resetTestingModule();
    installApi({
      apps: [
        { id: 'gnome-terminal.desktop', name: 'GNOME Terminal', kind: 'terminal', icon: null },
        { id: 'acme-editor.desktop', name: 'Acme Editor', kind: 'editor', icon: null },
      ],
    });
    const noManager = await create({ defaultEditor: null });
    expect(buttonByTestId(noManager.el, 'open-with-main').disabled).toBe(true);
  });

  it('C20 menu apps launch and Copy path copies the workspace path', async () => {
    const { launchBodies } = installApi();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const { fixture, el } = await create();
    buttonByTestId(el, 'open-with-menu-trigger').click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="open-with-app-acme-editor.desktop"]')!.click();
    await vi.waitFor(() => expect(launchBodies.length).toBe(1));
    fixture.detectChanges();
    expect(launchBodies[0]).toEqual({ workspaceId: 'ws-1', appId: 'acme-editor.desktop' });
    expect(el.querySelector('[role="menu"]')).toBeNull();

    buttonByTestId(el, 'open-with-menu-trigger').click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="open-with-copy-path"]')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('/tmp/ws'));
    fixture.detectChanges();
    expect(el.querySelector('[role="menu"]')).toBeNull();
    expect(el.querySelector('[data-testid="open-with-copied"]')?.textContent).toContain('Workspace path copied');
  });

  it('C21 a failed launch shows the app name and reason and a missing catalog hides the button', async () => {
    installApi({ launchStatus: 502 });
    const { fixture, el } = await create();
    buttonByTestId(el, 'open-with-main').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const alert = el.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain('Acme Editor');
      expect(alert?.textContent).toContain('Failed to launch Acme Editor: spawn acme-editor ENOENT');
    });

    TestBed.resetTestingModule();
    const { fetchMock } = installApi({ appsStatus: 404 });
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const missing = TestBed.createComponent(OpenWithButtonComponent);
    missing.componentRef.setInput('workspaceId', 'ws-1');
    missing.componentRef.setInput('workspacePath', '/tmp/ws');
    missing.componentRef.setInput('defaultEditor', null);
    missing.componentRef.setInput('apiBaseUrl', 'http://127.0.0.1:3080');
    missing.detectChanges();
    await vi.waitFor(() => {
      missing.detectChanges();
      expect(fetchMock).toHaveBeenCalled();
    });
    expect((missing.nativeElement as HTMLElement).querySelector('[data-testid="open-with-control"]')).toBeNull();
  });
});
