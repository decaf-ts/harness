/**
 * @module harness-browser/ui/components/panel/panel.component.spec
 * @description Unit and accessibility coverage for {@link BrowserPanelComponent}.
 */
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import type { Observable } from 'rxjs';
import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_UPDATES } from '@decaf-ts/harness-core/ui/shell';
import { BROWSER_PERMISSIONS } from '../../../shared/permissions.js';
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  IBrowserInstallFeedHandlers,
  IBrowserNoChromeInfo,
  IBrowserPermStateEvent,
  IBrowserStateEvent,
} from '../../../shared/protocol.js';
import type { IBrowserFeed, IBrowserFeedHandlers } from '../../transport/feed.js';
import { BrowserPanelComponent } from './panel.component.js';
import { DcfHarnessBrowserChromeInstallComponent } from '../chrome-install/chrome-install.component.js';
import { browserPanelTheme } from './theme.js';
import { BROWSER_INSTALL_FEED } from '../../transport/install-feed.js';
import { BROWSER_PICK_CHAT } from '../../transport/pick-chat.js';
import type { IBrowserPickReference } from '../../transport/pick-chat.js';
import { BROWSER_SETTINGS_CLIENT, createHttpBrowserSettingsClient } from '../../transport/settings-client.js';
import type { IBrowserHostSettings } from '../../../shared/protocol.js';

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
        host.nativeElement.classList.toggle(name, enabled),
    },
  };
}

function createTranslateStub(): {
  instant: Mock;
  get: Mock;
  getCurrentLang: () => string;
  getFallbackLang: () => string;
  onLangChange: Observable<{ lang: string }>;
  onTranslationChange: Observable<unknown>;
  onDefaultLangChange: Observable<unknown>;
  onFallbackLangChange: Observable<unknown>;
} {
  return {
    instant: vi.fn((key: string, params?: Record<string, unknown>) => {
      if (!key) return key;
      if (!params) return key;
      const rendered = Object.keys(params)
        .sort()
        .map((name) => `${name}=${String(params[name])}`)
        .join(' ');
      return rendered ? `${key} ${rendered}` : key;
    }),
    get: vi.fn((key: string) => of(key)),
    getCurrentLang: () => 'en',
    getFallbackLang: () => 'en',
    onLangChange: of({ lang: 'en' }),
    onTranslationChange: of({}),
    onDefaultLangChange: of({}),
    onFallbackLangChange: of({}),
  };
}

class TestFeed implements IBrowserFeed {
  handlers: IBrowserFeedHandlers | undefined;
  commands: BrowserClientCommand[] = [];
  closed = false;
  openCount = 0;
  closeCount = 0;

  open(handlers: IBrowserFeedHandlers): void {
    this.openCount += 1;
    this.closed = false;
    this.handlers = handlers;
    handlers.onOpen();
  }

  send(command: BrowserClientCommand): void {
    this.commands.push(command);
  }

  close(): void {
    this.closeCount += 1;
    this.closed = true;
  }

  emit(event: BrowserServerEvent): void {
    this.handlers?.onEvent(event);
  }

  emitClose(code: number, reason?: string): void {
    this.handlers?.onClose?.(code, reason);
  }
}

function byTestId<T extends HTMLElement = HTMLElement>(fixture: ComponentFixture<BrowserPanelComponent>, id: string): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
}

function buttonInside(root: ParentNode, testId: string): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button, button[data-testid="${testId}"]`);
}

function expectSlotRendered(fixture: ComponentFixture<BrowserPanelComponent>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

function stateEvent(overrides: Partial<IBrowserStateEvent> = {}): IBrowserStateEvent {
  return {
    t: 'state',
    url: 'https://example.test/',
    title: 'Example',
    loading: false,
    canBack: false,
    canForward: false,
    ...overrides,
  };
}

function permState(overrides: Partial<IBrowserPermStateEvent> = {}): IBrowserPermStateEvent {
  return {
    t: 'perm-state',
    origin: 'https://example.test',
    shared: true,
    insecure: false,
    items: BROWSER_PERMISSIONS.map((row) => ({ id: row.id, setting: 'prompt' as const, supported: true })),
    ...overrides,
  };
}

describe('BrowserPanelComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        mediaProvider(),
        { provide: TranslateService, useValue: createTranslateStub() },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    mediaDark?.set(false);
  });

  /** Mounts the panel and waits for its feed, which opens after the first render. */
  async function mount(
    inputs: Record<string, unknown> = {}
  ): Promise<{ fixture: ComponentFixture<BrowserPanelComponent>; feed: TestFeed }> {
    const feed = new TestFeed();
    const fixture = TestBed.createComponent(BrowserPanelComponent);
    fixture.componentRef.setInput('feed', feed);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    await vi.waitFor(() => expect(feed.openCount).toBe(1));
    fixture.detectChanges();
    return { fixture, feed };
  }

  it('renders the toolbar, address pill and canvas with accessible names and theme classes', async () => {
    const { fixture } = await mount();
    expectSlotRendered(fixture, browserPanelTheme.root);
    expectSlotRendered(fixture, browserPanelTheme.toolbar);
    expectSlotRendered(fixture, browserPanelTheme.stage);
    const toolbar = byTestId(fixture, 'browser-toolbar');
    expect(toolbar?.getAttribute('role')).toBe('toolbar');
    expect(toolbar?.getAttribute('aria-label')).toBe('browser.toolbar');
    for (const id of ['browser-back', 'browser-forward', 'browser-reload', 'browser-new-tab', 'browser-perm-button', 'browser-free-size', 'browser-inspect', 'browser-more-button']) {
      const button = buttonInside(fixture.nativeElement as HTMLElement, id);
      expect(button, id).toBeTruthy();
      expect(button?.getAttribute('aria-label'), id).toBeTruthy();
    }
    const address = byTestId(fixture, 'browser-address');
    expect(address?.getAttribute('aria-label')).toBe('browser.address');
    const canvas = byTestId(fixture, 'browser-canvas');
    expect(canvas?.getAttribute('aria-label')).toBe('browser.start');
    expect(canvas?.getAttribute('tabindex')).toBe('0');
  });

  it('does not ship fake data as default behaviour and never shows a no-session restriction', async () => {
    const { fixture } = await mount();
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-toolbar')).toBeTruthy();
    expect(byTestId(fixture, 'browser-blocked')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('browser.noSession');
    expect(byTestId(fixture, 'browser-tabs')).toBeNull();
  });

  it('works without a session: toolbar and address bar stay enabled and navigation sends commands', async () => {
    const { fixture, feed } = await mount();
    expect(byTestId(fixture, 'browser-blocked')).toBeNull();
    expect(byTestId(fixture, 'browser-toolbar')).toBeTruthy();
    const input = byTestId<HTMLInputElement>(fixture, 'browser-address')!;
    input.value = 'https://example.com/page';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'nav', url: 'https://example.com/page' });
    expect(byTestId(fixture, 'browser-blocked')).toBeNull();
  });

  it('reports the backend unavailable state without a session when the feed route is missing', async () => {
    const { fixture, feed } = await mount();
    feed.emitClose(4504, 'backend-unavailable');
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-blocked')?.textContent).toContain('browser.backendUnavailable');
  });

  it('uses the opt-in dev fixture with canned tabs and a static frame', async () => {
    const fixture = TestBed.createComponent(BrowserPanelComponent);
    fixture.componentRef.setInput('devFixture', true);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]')).toHaveLength(2);
    });
    const tabs = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]');
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('false');
    expect(byTestId(fixture, 'browser-canvas')?.getAttribute('aria-label')).toBe('https://example.test/');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('browser.tabs');
  });

  it('sends an open command on connect and follows state and tab events', async () => {
    const { fixture, feed } = await mount();
    expect(feed.commands[0]).toMatchObject({ t: 'open' });
    feed.emit(stateEvent({ url: 'https://example.test/a', canBack: true }));
    feed.emit({ t: 'tabs', tabs: [
      { id: 'tab0', title: 'One', url: 'https://example.test/a', active: true },
      { id: 'tab1', title: 'Two', url: 'https://example.test/b', active: false },
    ] });
    feed.emit({ t: 'agent', busy: true });
    fixture.detectChanges();
    expect(byTestId<HTMLInputElement>(fixture, 'browser-address')?.value).toBe('https://example.test/a');
    expect(byTestId(fixture, 'browser-tabs')).toBeTruthy();
    expect(byTestId(fixture, 'browser-agent-busy')?.getAttribute('role')).toBe('status');
    expect(buttonInside(fixture.nativeElement as HTMLElement, 'browser-back')?.disabled).toBe(false);
    const tabs = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]');
    expect(tabs).toHaveLength(2);
    tabs[1]?.click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'tab-select', id: 'tab1' });
    const close = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="browser-tab-close"] button')[0] as HTMLButtonElement;
    close.click();
    expect(feed.commands).toContainEqual({ t: 'tab-close', id: 'tab0' });
  });

  it('applies the client URL policy on navigate and reports refusals', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    fixture.detectChanges();
    const input = byTestId<HTMLInputElement>(fixture, 'browser-address')!;
    input.value = 'javascript:alert(1)';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-message')?.textContent?.trim()).toBe('browser.blockedScheme');
    input.value = 'https://example.com/page';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'nav', url: 'https://example.com/page' });
    expect(byTestId(fixture, 'browser-message')).toBeNull();
  });

  it('toggles the free-size preview bar and sends resized dimensions', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-viewport')).toBeNull();
    (buttonInside(fixture.nativeElement as HTMLElement, 'browser-free-size') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-viewport')).toBeTruthy();
    expect(byTestId(fixture, 'browser-preset')?.getAttribute('aria-label')).toBe('browser.preset');
    const preset = byTestId<HTMLSelectElement>(fixture, 'browser-preset')!;
    preset.value = 'phone';
    preset.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(byTestId<HTMLInputElement>(fixture, 'browser-width')?.value).toBe('390');
    expect(byTestId<HTMLInputElement>(fixture, 'browser-height')?.value).toBe('844');
    expect(feed.commands.some((command) => command.t === 'resize' && command.fixed === true && command.w === 390)).toBe(true);
    expect(preset.value).toBe('phone');
    const zoom = byTestId<HTMLSelectElement>(fixture, 'browser-zoom')!;
    expect(zoom.value).toBe('fit');
    zoom.value = '100';
    zoom.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(zoom.value).toBe('100');
  });

  it('renders dialog, auth, select and permission ask overlays and answers them', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    feed.emit({ t: 'dialog', kind: 'prompt', message: 'Name?', defaultPrompt: 'x' });
    fixture.detectChanges();
    const dialog = byTestId(fixture, 'browser-dialog')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const dialogInput = dialog.querySelector<HTMLInputElement>('input')!;
    dialogInput.value = 'hello';
    dialogInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    dialog.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'dialog-answer', accept: true, text: 'hello' });
    expect(byTestId(fixture, 'browser-dialog')).toBeNull();

    feed.emit({ t: 'auth', origin: 'https://example.test', realm: 'Realm' });
    fixture.detectChanges();
    const auth = byTestId(fixture, 'browser-auth')!;
    const inputs = auth.querySelectorAll<HTMLInputElement>('input');
    inputs[0]!.value = 'user';
    inputs[0]!.dispatchEvent(new Event('input'));
    inputs[1]!.value = 'pass';
    inputs[1]!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    auth.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'auth-answer', username: 'user', password: 'pass' });

    feed.emit({
      t: 'select',
      selected: 'b',
      rect: { x: 0, y: 0, width: 40, height: 20 },
      options: [
        { label: 'A', value: 'a', disabled: false },
        { label: 'B', value: 'b', disabled: false },
      ],
    });
    fixture.detectChanges();
    const list = byTestId(fixture, 'browser-select-list')!;
    expect(list.getAttribute('role')).toBe('listbox');
    const option = list.querySelectorAll<HTMLButtonElement>('[role="option"]')[0]!;
    option.click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'select-answer', value: 'a' });
    expect(byTestId(fixture, 'browser-select-list')).toBeNull();

    feed.emit({ t: 'perm-ask', id: 4, origin: 'https://example.test', permission: 'location' });
    fixture.detectChanges();
    const ask = byTestId(fixture, 'browser-perm-ask')!;
    expect(ask.getAttribute('role')).toBe('alertdialog');
    expect(ask.getAttribute('aria-label')).toContain('browser.perm.askWants');
    const allow = Array.from(ask.querySelectorAll('button')).find((button) => button.textContent?.includes('browser.perm.allow'))!;
    allow.click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'perm-answer', id: 4, allow: true });
  });

  it('opens the permissions modal, shows the 13 rows, applies changes and closes on Escape', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    feed.emit(permState());
    fixture.detectChanges();
    const permButton = buttonInside(fixture.nativeElement as HTMLElement, 'browser-perm-button')!;
    permButton.click();
    fixture.detectChanges();
    const menu = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu).toBeTruthy();
    expect(menu.getAttribute('aria-label')).toBe('browser.sitePermissions');
    (menu.querySelector('[role="menuitem"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'perm-list' });
    const modal = byTestId(fixture, 'browser-perm-modal')!;
    const dialog = modal.closest('[role="dialog"]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('https://example.test');
    expect(modal.querySelectorAll('[data-testid="browser-perm-row"]')).toHaveLength(13);
    const firstSelect = modal.querySelector<HTMLSelectElement>('select')!;
    expect(firstSelect.getAttribute('aria-label')).toBe('browser.perm.rows.cameraMicrophone');
    firstSelect.value = 'granted';
    firstSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'perm-set', id: 'camera-microphone', setting: 'granted' });
    const success = permState({
      origin: 'https://example.test',
      items: BROWSER_PERMISSIONS.map((row) => ({
        id: row.id,
        setting: row.id === 'camera-microphone' ? ('granted' as const) : ('prompt' as const),
        supported: true,
      })),
    });
    feed.emit(success);
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-perm-fail')).toBeNull();
    const grantedSelect = modal.querySelector<HTMLSelectElement>('select')!;
    expect(grantedSelect.value).toBe('granted');
    buttonInside(modal, 'browser-perm-reset')!.click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'perm-reset' });
    const root = byTestId(fixture, 'browser-panel')!;
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-perm-modal')).toBeNull();
  });

  it('annotates duplicate rows and disables rows on an insecure origin', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    feed.emit(permState({ insecure: true }));
    fixture.detectChanges();
    (buttonInside(fixture.nativeElement as HTMLElement, 'browser-perm-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (byTestId(fixture, 'browser-perm-menu-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    const modal = byTestId(fixture, 'browser-perm-modal')!;
    expect(modal.textContent).toContain('browser.perm.insecureNote');
    for (const select of Array.from(modal.querySelectorAll<HTMLSelectElement>('select'))) {
      expect(select.disabled).toBe(true);
    }
    const described = modal.querySelectorAll('[aria-describedby]');
    expect(described.length).toBe(0);
    const ids = new Set(Array.from(modal.querySelectorAll('[id]')).map((element) => element.id));
    for (const id of ['browser-perm-desc-midi-sysex', 'browser-perm-desc-top-level-storage-access']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('sends canvas pointer, key, paste and composition input commands', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    fixture.detectChanges();
    const canvas = byTestId(fixture, 'browser-canvas') as HTMLCanvasElement;
    const pointerDown = new MouseEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, clientX: 5, clientY: 5 });
    canvas.dispatchEvent(pointerDown);
    canvas.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }));
    canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    expect(feed.commands.filter((command) => command.t === 'mouse').map((command) => (command as { k: string }).k)).toEqual(['down', 'move', 'up']);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', bubbles: true }));
    expect(feed.commands.filter((command) => command.t === 'key').map((command) => (command as { k: string }).k)).toEqual(['down', 'up']);

    const paste = new Event('paste', { bubbles: true }) as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => 'pasted' } });
    canvas.dispatchEvent(paste);
    expect(feed.commands).toContainEqual({ t: 'text', text: 'pasted' });

    canvas.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    canvas.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'café' }));
    expect(feed.commands).toContainEqual({ t: 'text', text: 'café' });
  });

  it('forwards non-passive wheel input from the canvas', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    fixture.detectChanges();
    fixture.detectChanges();
    const canvas = byTestId(fixture, 'browser-canvas') as HTMLCanvasElement;
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 4, deltaY: 12, clientX: 3, clientY: 4 });
    canvas.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(feed.commands).toContainEqual(
      expect.objectContaining({ t: 'wheel', dx: 4, dy: 12, mods: 0 })
    );
  });

  it('reacts to later feed and initialUrl changes and closes the replaced feed', async () => {
    const { fixture, feed } = await mount();
    const replacement = new TestFeed();
    fixture.componentRef.setInput('feed', replacement);
    fixture.componentRef.setInput('initialUrl', 'https://example.com/next');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(replacement.openCount).toBe(1);
    });
    expect(feed.closeCount).toBe(1);
    expect(replacement.commands[0]).toMatchObject({ t: 'open', url: 'https://example.com/next' });
    expect(byTestId<HTMLInputElement>(fixture, 'browser-address')?.value).toBe('https://example.com/next');
  });

  it('shows blocked notices and retries a lost connection with backoff', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, feed } = await mount();
      feed.emitClose(1006);
      fixture.detectChanges();
      expect(feed.closeCount).toBe(1);
      expect(byTestId(fixture, 'browser-reconnecting')).toBeTruthy();
      await vi.advanceTimersByTimeAsync(500);
      fixture.detectChanges();
      expect(feed.openCount).toBe(2);
      feed.emitClose(1006);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(1000);
      fixture.detectChanges();
      expect(feed.openCount).toBe(3);
      feed.emitClose(4404);
      fixture.detectChanges();
      expect(byTestId(fixture, 'browser-blocked')?.textContent).toContain('browser.screencastClosed');
    } finally {
      vi.useRealTimers();
    }
    const second = await mount();
    second.feed.emitClose(4503, 'missing chrome');
    second.fixture.detectChanges();
    expect(byTestId(second.fixture, 'browser-blocked')?.textContent).toContain('missing chrome');
    const third = await mount();
    third.feed.emitClose(4000);
    third.fixture.detectChanges();
    expect(byTestId(third.fixture, 'browser-blocked')?.textContent).toContain('browser.screencastLaunchFailed');
  });

  it('reconnects with a fresh view after the browser plugin restarts with 1012', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, feed } = await mount();
      feed.emitClose(1012);
      fixture.detectChanges();
      expect(feed.closeCount).toBe(1);
      expect(byTestId(fixture, 'browser-reconnecting')).toBeTruthy();
      await vi.advanceTimersByTimeAsync(500);
      fixture.detectChanges();
      expect(feed.openCount).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('C49 shows the reason of a Node without a WebSocket in place of the lost notice, and stops trying', async () => {
    vi.useFakeTimers();
    const reason =
      'Node v22.17.0 cannot filter WebSocket upgrades; the terminal and the live image need Node ^22.21.0 || >=24.9.0';
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ state: 'ready', chrome: {}, activeSessions: 0, cause: reason }), {
            status: 200,
          })
      )
    );
    try {
      const { fixture, feed } = await mount();
      for (const delay of [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000]) {
        feed.emitClose(1006);
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(delay);
        fixture.detectChanges();
      }
      feed.emitClose(1006);
      fixture.detectChanges();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(byTestId(fixture, 'browser-lost-reason')?.textContent).toBe(reason);
      });
      expect(feed.openCount).toBe(9);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(feed.openCount).toBe(9);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the refused token and the missing backend from the status route when lost', async () => {
    vi.useFakeTimers();
    try {
      for (const [status, key] of [
        [401, 'browser.unauthorized'],
        [404, 'browser.backendUnavailable'],
      ] as const) {
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => new Response('{}', { status }))
        );
        const { fixture, feed } = await mount();
        for (const delay of [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000]) {
          feed.emitClose(1006);
          fixture.detectChanges();
          await vi.advanceTimersByTimeAsync(delay);
          fixture.detectChanges();
        }
        feed.emitClose(1006);
        fixture.detectChanges();
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(byTestId(fixture, 'browser-blocked')?.textContent).toContain(key);
        });
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('[C69] offers the download when the server has no browser and opens the view again once it is ready', async () => {
    const { fixture, feed } = await mount();
    const noChrome: IBrowserNoChromeInfo = {
      state: 'no-chrome',
      platform: 'linux',
      arch: 'x64',
      searched: [],
      install: { commands: ['install it'], note: '' },
    };
    feed.emit({ t: 'error', code: 'no-chrome', message: 'No Chrome', noChrome });
    feed.emitClose(4503, 'No Chrome');
    fixture.detectChanges();
    const install = fixture.debugElement.query(By.directive(DcfHarnessBrowserChromeInstallComponent));
    expect((install.componentInstance as DcfHarnessBrowserChromeInstallComponent).info()).toBe(noChrome);
    expect(byTestId(fixture, 'browser-blocked')).toBeNull();
    expect(byTestId(fixture, 'browser-stage')).toBeNull();
    expect(feed.openCount).toBe(1);
    (install.componentInstance as DcfHarnessBrowserChromeInstallComponent).readyEvent.emit();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'browser-stage')).toBeTruthy();
    });
    expect(feed.openCount).toBe(2);
    expect(byTestId(fixture, 'browser-chrome-install')).toBeNull();
  });

  it('keeps the libraries command when the browser still does not open after a new check', async () => {
    const installFeed = { handlers: undefined as IBrowserInstallFeedHandlers | undefined, cancel: vi.fn(), close: vi.fn() };
    const start = vi.fn((handlers: IBrowserInstallFeedHandlers) => void (installFeed.handlers = handlers));
    TestBed.overrideProvider(BROWSER_INSTALL_FEED, { useValue: () => ({ ...installFeed, start }) });
    const { fixture, feed } = await mount();
    const noChrome: IBrowserNoChromeInfo = {
      state: 'no-chrome',
      platform: 'linux',
      arch: 'x64',
      searched: [],
      install: {
        commands: [],
        note: '',
        download: { browser: 'Chrome', version: '1', url: 'https://cdn.test/a.zip', maxBytes: 1 },
      },
    };
    const refuse = (): void => {
      feed.emit({ t: 'error', code: 'no-chrome', noChrome });
      feed.emitClose(4503);
      fixture.detectChanges();
    };
    refuse();
    const host = fixture.nativeElement as HTMLElement;
    buttonInside(host, 'browser-download-chrome')!.click();
    installFeed.handlers!.onEvent({ t: 'install', state: 'ready', deps: { status: 'declined', manualCommand: 'sudo fix' } });
    fixture.detectChanges();
    expect(feed.openCount).toBe(1);
    buttonInside(host, 'browser-check-again')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(feed.openCount).toBe(2);
      expect(byTestId(fixture, 'browser-chrome-install')).toBeNull();
    });
    refuse();
    expect(byTestId(fixture, 'browser-install-libraries')?.textContent).toContain('sudo fix');
    expect(buttonInside(host, 'browser-check-again')).toBeTruthy();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('stops with its own notice when the server refuses the token', async () => {
    const { fixture, feed } = await mount();
    feed.emitClose(4401);
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-blocked')?.textContent).toContain('browser.unauthorized');
    expect(byTestId(fixture, 'browser-reconnecting')).toBeNull();
    expect(feed.openCount).toBe(1);
  });

  it('gives each panel a view of its own', () => {
    const ids = [0, 1].map(() => TestBed.createComponent(BrowserPanelComponent).componentInstance.viewId());
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('maps url-blocked loopback and link-local reasons to the loopback notice', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    feed.emit({ t: 'error', code: 'url-blocked', message: 'loopback' });
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-message')?.textContent?.trim()).toBe('browser.blockedLoopback');
    feed.emit({ t: 'error', code: 'url-blocked', message: 'link-local' });
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-message')?.textContent?.trim()).toBe('browser.blockedLoopback');
    feed.emit({ t: 'error', code: 'url-blocked', message: 'harness' });
    fixture.detectChanges();
    expect(byTestId(fixture, 'browser-message')?.textContent?.trim()).toBe('browser.blockedHarness');
  });

  it('reacts to the dark palette media signal and toggles inspection', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    fixture.detectChanges();
    mediaDark.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).classList.contains('dcf-palette-dark')).toBe(true);
    mediaDark.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).classList.contains('dcf-palette-dark')).toBe(false);
    const inspect = buttonInside(fixture.nativeElement as HTMLElement, 'browser-inspect')!;
    inspect.click();
    fixture.detectChanges();
    expect(feed.commands).toContainEqual({ t: 'inspect', on: true });
  });

  it('avoids focusable aria-hidden nodes and dangling associations', async () => {
    const { fixture, feed } = await mount();
    feed.emit(stateEvent());
    feed.emit(permState());
    fixture.detectChanges();
    (buttonInside(fixture.nativeElement as HTMLElement, 'browser-perm-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (byTestId(fixture, 'browser-perm-menu-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const focusableHidden = Array.from(host.querySelectorAll('[tabindex="0"][aria-hidden="true"], [aria-hidden="true"] button'));
    expect(focusableHidden).toHaveLength(0);
    const ids = new Set(Array.from(host.querySelectorAll('[id]')).map((element) => element.id));
    for (const element of Array.from(host.querySelectorAll('[aria-describedby]'))) {
      const target = element.getAttribute('aria-describedby');
      if (target) expect(ids.has(target.split(' ')[0]!), target).toBe(true);
    }
  });
});

describe('BrowserPanelComponent: show browser window', () => {
  let host: IBrowserHostSettings | undefined;
  const writeHeadless = vi.fn(async (headless: boolean) => void headless);

  beforeEach(() => {
    host = { headless: true, display: true };
    writeHeadless.mockClear();
    TestBed.configureTestingModule({
      providers: [
        mediaProvider(),
        { provide: TranslateService, useValue: createTranslateStub() },
        { provide: BROWSER_SETTINGS_CLIENT, useValue: { read: async () => host, writeHeadless } },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  async function openMenu(): Promise<ComponentFixture<BrowserPanelComponent>> {
    const fixture = TestBed.createComponent(BrowserPanelComponent);
    fixture.componentRef.setInput('feed', new TestFeed());
    fixture.detectChanges();
    buttonInside(fixture.nativeElement as HTMLElement, 'browser-more-button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const item = (fixture: ComponentFixture<BrowserPanelComponent>): HTMLButtonElement | null =>
    byTestId<HTMLButtonElement>(fixture, 'browser-more-window');

  it('offers the window above fullscreen, unchecked while headless, and writes the flipped setting', async () => {
    const fixture = await openMenu();
    const menu = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="browser-more"]');
    expect(Array.from(menu?.querySelectorAll('button') ?? []).map((b) => b.getAttribute('data-testid'))).toEqual([
      'browser-more-window',
      'browser-more-fullscreen',
    ]);
    expect(item(fixture)?.getAttribute('role')).toBe('menuitemcheckbox');
    expect(item(fixture)?.getAttribute('aria-checked')).toBe('false');
    expect(item(fixture)?.textContent?.trim()).toBe('browser.showWindow');
    item(fixture)?.click();
    fixture.detectChanges();
    expect(writeHeadless).toHaveBeenCalledWith(false, expect.anything());
    expect(item(fixture)).toBeNull();
  });

  it('is checked while the browser shows its window', async () => {
    host = { headless: false, display: true };
    expect(item(await openMenu())?.getAttribute('aria-checked')).toBe('true');
  });

  it('is disabled and says why on a host without a display', async () => {
    host = { headless: true, display: false };
    const fixture = await openMenu();
    expect(item(fixture)?.disabled).toBe(true);
    expect(item(fixture)?.textContent).toContain('browser.noDisplay');
  });

  it('is absent when the settings cannot be read', async () => {
    host = undefined;
    const fixture = await openMenu();
    expect(item(fixture)).toBeNull();
    expect(byTestId(fixture, 'browser-more-fullscreen')).toBeTruthy();
  });

  it('reads and writes the settings route with the token', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ settings: { headless: true }, display: false }));
    });
    const client = createHttpBrowserSettingsClient();
    expect(await client.read({ baseUrl: 'http://h/', token: 't' })).toEqual({ headless: true, display: false });
    await client.writeHeadless(false, { baseUrl: 'http://h', token: 't' });
    expect(calls.map(([url, init]) => [url, init?.method ?? 'GET', init?.body ?? null])).toEqual([
      ['http://h/browser/settings', 'GET', null],
      ['http://h/browser/settings', 'PUT', '{"settings":{"headless":false}}'],
    ]);
    expect((calls[0][1]?.headers as Record<string, string>)['authorization']).toBe('Bearer t');
  });
});

describe('BrowserPanelComponent: picked elements', () => {
  const references = new Map<string, IBrowserPickReference>();
  const chat = {
    readReference: (sessionId: string) => references.get(sessionId),
    writeReference: (sessionId: string, reference: IBrowserPickReference | null) => {
      if (reference) references.set(sessionId, reference);
      else references.delete(sessionId);
    },
  };
  const pick = (selector: string): BrowserServerEvent => ({
    t: 'inspect-pick',
    item: { selector, tag: 'button', text: 'Save', html: '', rect: { x: 0, y: 0, width: 1, height: 1 }, styles: {} },
  });

  beforeEach(() => references.clear());
  afterEach(() => TestBed.resetTestingModule());

  async function mount(provideChat: boolean) {
    TestBed.configureTestingModule({
      providers: [
        mediaProvider(),
        { provide: TranslateService, useValue: createTranslateStub() },
        ...(provideChat ? [{ provide: BROWSER_PICK_CHAT, useValue: chat }] : []),
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
      ],
    });
    const feed = new TestFeed();
    const fixture = TestBed.createComponent(BrowserPanelComponent);
    fixture.componentRef.setInput('feed', feed);
    fixture.componentRef.setInput('sessionId', 's1');
    fixture.detectChanges();
    await vi.waitFor(() => expect(feed.openCount).toBe(1));
    feed.emit(stateEvent({ url: 'https://a.test/' }));
    return { fixture, feed };
  }

  it('keeps one reference per conversation that grows with each pick and shrinks on removal', async () => {
    const { feed } = await mount(true);
    feed.emit(pick('#a'));
    expect(references.get('s1')?.label).toBe('browser.inspectOne n=1');
    feed.emit(pick('#b'));
    expect(references.get('s1')?.label).toBe('browser.inspectMany n=2');
    expect(references.get('s1')?.text).toContain('2. button #b');
    references.get('s1')?.removeRow(0);
    expect(references.get('s1')?.rows.map((row) => row.code)).toEqual(['button · #b']);
    references.get('s1')?.removeRow(0);
    expect(references.has('s1')).toBe(false);
  });

  it('starts over for another session, without sending it the address of the previous one', async () => {
    const { fixture, feed } = await mount(false);
    fixture.componentRef.setInput('sessionId', 's2');
    fixture.detectChanges();
    await vi.waitFor(() => expect(feed.openCount).toBe(2));
    expect(feed.commands.filter((command) => command.t === 'open').at(-1)).toMatchObject({ url: '' });
    expect(byTestId<HTMLInputElement>(fixture, 'browser-address')?.value).toBe('');
  });

  it('lets its stream go while hidden and opens it again when shown', async () => {
    let resized = (): void => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = (): void => undefined;
        disconnect = (): void => undefined;
      }
    );
    const size = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    const sized = (width: number): void => {
      size.mockReturnValue({ width, height: width, left: 0, top: 0 } as DOMRect);
      resized();
    };
    TestBed.configureTestingModule({
      providers: [
        mediaProvider(),
        { provide: TranslateService, useValue: createTranslateStub() },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
      ],
    });
    const feed = new TestFeed();
    const fixture = TestBed.createComponent(BrowserPanelComponent);
    fixture.componentRef.setInput('feed', feed);
    fixture.detectChanges();
    await fixture.whenStable();
    // Restored hidden, never sized: no stream yet.
    sized(0);
    expect(feed.openCount).toBe(0);
    sized(320);
    await vi.waitFor(() => expect(feed.openCount).toBe(1));
    sized(0);
    expect(feed.closed).toBe(true);
    sized(320);
    await vi.waitFor(() => expect(feed.openCount).toBe(2));
    size.mockRestore();
    vi.unstubAllGlobals();
  });

  it('says when the list is full', async () => {
    const { fixture, feed } = await mount(true);
    for (let index = 0; index <= 20; index += 1) feed.emit(pick(`#${index}`));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('browser.inspectFull');
    expect(references.get('s1')?.rows).toHaveLength(20);
  });

  it('says so when there is no composer to receive the pick', async () => {
    const { fixture, feed } = await mount(false);
    feed.emit(pick('#a'));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('browser.inspectNoConversation');
  });
});
