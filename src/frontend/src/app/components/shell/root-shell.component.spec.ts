import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, DebugElement, input, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { DECAF_MENU_CONFIG, DcfIMenuComponent, type IDcfMenuItem, NgxMenuService } from '@decaf-ts/for-angular';
import { generalSettingsValues } from '@decaf-ts/harness-core/ui';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';
import { HARNESS_PREFERENCES_API, HARNESS_PROVIDERS_API, HARNESS_SHORTCUTS, HARNESS_UI_API_BASE, HarnessPreferencesService, shellResizeBorder } from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { DcfHarnessSidePanelTabsComponent } from '@decaf-ts/harness-side-panel/ui';
import {
  DcfHarnessSidePanelStateService,
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  registerRightPanelPage,
  requestRightPanelEntry,
} from '@decaf-ts/harness-side-panel/ui/shell';
import { RootShellComponent } from './root-shell.component';
import { classSet } from './shell-spec-helpers';
import { ShellSlotDirective } from './slot.directive';
import { SHELL_LAYOUT_PERSIST_NAME, defaultShellLayout, normalizeShellLayout } from './store/shell-layout.store';
import { rootShellTheme } from './theme';
import { SHELL_FOOTER_MIN_HEIGHT } from './types';

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `
    <app-root-shell>
      <div top data-testid="p-top">top</div>
      <section main data-testid="p-main">main</section>
      <p data-testid="p-default">default</p>
      <div bottom data-testid="p-bottom">composer</div>
      <div footer data-testid="p-footer">footer</div>
      <div right data-testid="p-right">right</div>
      <div absolute data-testid="p-absolute">overlay</div>
    </app-root-shell>
  `,
})
class HostComponent {}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `<app-root-shell><div top>top</div><section main>main</section><button actions data-testid="p-actions">info</button><div footer>footer</div><div right>right</div></app-root-shell>`,
})
class ActionsHostComponent {}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `<app-root-shell><div top>top</div><section main>main</section><button actions data-testid="p-actions">info</button></app-root-shell>`,
})
class OnlyActionsHostComponent {}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `<app-root-shell><section main>main</section></app-root-shell>`,
})
class MainOnlyHostComponent {}

@Component({
  standalone: true,
  selector: 'app-test-left-part',
  template: `<div data-testid="page-left-header">left</div>`,
})
class TestLeftPartComponent {}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `
    <app-root-shell [menuMain]="leftPart">
      <section main data-testid="p-main">main</section>
    </app-root-shell>
  `,
})
class MenuHeaderHostComponent {
  readonly leftPart = TestLeftPartComponent;
}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `
    <app-root-shell [menuMain]="leftPart" [resizableMenu]="resizable()">
      <section main data-testid="p-main">main</section>
    </app-root-shell>
  `,
})
class ResizableMenuHostComponent {
  readonly leftPart = TestLeftPartComponent;
  readonly resizable = signal(true);
}

@Component({
  standalone: true,
  selector: 'ngx-test-files-panel',
  template: `<div data-testid="test-files-panel">{{ focusRequest() }}</div>`,
})
class TestFilesPanelComponent {
  readonly focusRequest = input<number | null>(null);
}

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective, DcfHarnessSidePanelTabsComponent],
  template: `
    <app-root-shell>
      <section main data-testid="p-main">main</section>
      <div right><ngx-decaf-harness-side-panel-tabs /></div>
    </app-root-shell>
  `,
})
class RightPanelHostComponent {}

const q = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
const btn = (root: HTMLElement, id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`)!;
const CENTER = ['root-shell-top', 'root-shell-main', 'root-shell-bottom', 'root-shell-footer'];

function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const shell = fixture.debugElement.children[0].componentInstance as RootShellComponent;
  const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
  return { fixture, el: fixture.nativeElement as HTMLElement, shell, menu };
}

function createWithMenuHeader() {
  const fixture = TestBed.createComponent(MenuHeaderHostComponent);
  fixture.detectChanges();
  const shell = fixture.debugElement.children[0].componentInstance as RootShellComponent;
  const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
  return { fixture, el: fixture.nativeElement as HTMLElement, shell, menu };
}

/** Replaces `matchMedia` with one that answers width queries and fires `change` on `resize`. */
function stubViewport(initial: number) {
  let width = initial;
  const lists: { media: string; matches: boolean; listeners: Set<(event: MediaQueryListEvent) => void> }[] = [];
  const matches = (query: string): boolean => {
    const [, bound, px] = /\((min|max)-width:\s*([\d.]+)px\)/.exec(query) ?? [];
    if (!bound) return false;
    return bound === 'min' ? width >= Number(px) : width <= Number(px);
  };
  vi.stubGlobal('matchMedia', (media: string) => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const list = { media, matches: matches(media), listeners };
    lists.push(list);
    return Object.assign(list, {
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
    });
  });
  return (next: number): void => {
    width = next;
    for (const list of lists) {
      if (list.matches === matches(list.media)) continue;
      list.matches = !list.matches;
      list.listeners.forEach((listener) => listener({ matches: list.matches, media: list.media } as MediaQueryListEvent));
    }
  };
}

const root = (el: HTMLElement) => q(el, 'root-shell')!;
const grid = root;
const collapseButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.dcf-menu-collapse-button');

const registeredShortcuts: { id: string; title: string; group: string; defaults?: Record<string, unknown> }[] = [];
const shortcutMatches = vi.fn((id: string, event: KeyboardEvent) => {
  if (id === 'app.expandPanel') return event.ctrlKey && event.shiftKey && event.code === 'BracketRight';
  if (id === 'files.open')
    return event.ctrlKey && !event.shiftKey && (event.code === 'KeyP' || event.key.toLowerCase() === 'p');
  return false;
});

describe('RootShellComponent', () => {
  let menuItems: IDcfMenuItem[] = [];
  const MENU_TITLE_SIZE = '[&_.dcf-menu-separator-heading]:[font-size:var(--text-xs)]';
  const MENU_TITLE_SPACE = '[&_ul>li:not(:first-child)_.dcf-menu-separator-section]:mt-3';

  beforeEach(async () => {
    registeredShortcuts.splice(0);
    shortcutMatches.mockClear();
    menuItems = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([
          { path: '', children: [] },
          { path: 'home', children: [] },
          { path: 'workspace/:workspaceId', children: [] },
          { path: 'closed', children: [], canActivate: [() => false] },
          { path: 'login', children: [], data: { showMenu: false, showHeader: false } },
          { path: 'settings', children: [] },
          { path: 'settings/:plugin', children: [] },
        ]),
        { provide: DECAF_MENU_CONFIG, useValue: { handlers: { build: () => menuItems } } },
        {
          provide: HARNESS_SHORTCUTS,
          useValue: {
            register: (entry: { id: string; title: string; group: string; defaults?: Record<string, unknown> }) => {
              registeredShortcuts.push(entry);
              return () => undefined;
            },
            matches: shortcutMatches,
            rows: () => [],
            keysOf: () => [],
          },
        },
        {
          provide: HARNESS_PROVIDERS_API,
          useValue: {
            providerDefault: async () => null,
            setProviderDefault: async (provider: string, model?: string) => ({ provider, model }),
          },
        },
        {
          provide: HARNESS_PREFERENCES_API,
          useValue: {
            generalDefaults: generalSettingsValues(), workspaceDefaults: workspaceSettingsValues(),
            settings: async () => ({ values: {} }),
            uploadBrandingAsset: async () => ({ version: 1 }),
            deleteBrandingAsset: async () => undefined,
          },
        },
        { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
        {
          provide: WorkspaceService,
          useValue: {
            activeSessionId: signal<string | null>(null),
            activeWorkspaceId: signal<string | null>(null),
            activeWorkspace: signal(null),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/');
    localStorage.removeItem(SHELL_LAYOUT_PERSIST_NAME);
    localStorage.removeItem(NgxMenuService.STORAGE_MENU_STATE_KEY);
    localStorage.removeItem('dcf-harness-sidebar-width.v1');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.removeItem(SHELL_LAYOUT_PERSIST_NAME);
    localStorage.removeItem(NgxMenuService.STORAGE_MENU_STATE_KEY);
    localStorage.removeItem('dcf-harness-sidebar-width.v1');
  });

  it('grows the docked right panel to the requested minWidth, never shrinks it and leaves the floating one', async () => {
    stubViewport(1400);
    const fixture = TestBed.createComponent(RightPanelHostComponent);
    fixture.detectChanges();
    const shell = fixture.debugElement.query(By.directive(RootShellComponent))
      .componentInstance as RootShellComponent;
    shell.rightWidth.set(320);
    shell.rightVisibility.set(true);
    fixture.detectChanges();
    requestRightPanelEntry('test.panel', undefined, { key: 'a', title: 'a', side: 'right', minWidth: 640 });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shell.rightWidth()).toBe(640);
      expect(TestBed.inject(DcfHarnessSidePanelStateService).panelWidth()).toBe(640);
    });
    requestRightPanelEntry('test.panel', undefined, { key: 'b', title: 'b', side: 'right', minWidth: 400 });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shell.rightWidth()).toBe(640);
    });
    shell.rightPosition.set('floating');
    fixture.detectChanges();
    requestRightPanelEntry('test.panel', undefined, { key: 'c', title: 'c', side: 'right', minWidth: 900 });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shell.rightWidth()).toBe(640);
    });
    shell.rightPosition.set('right');
    fixture.detectChanges();
    requestRightPanelEntry('test.panel', undefined, { key: 'd', title: 'd', side: 'right', minWidth: 3000 });
    const max = (shell as unknown as { maxRightWidth: () => number }).maxRightWidth();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shell.rightWidth()).toBe(max);
    });
    fixture.destroy();
  });

  describe('the width of the side menu', () => {
    const KEY = 'dcf-harness-sidebar-width.v1';
    const openMenu = (resizable = true) => {
      const resize = stubViewport(1400);
      const fixture = TestBed.createComponent(ResizableMenuHostComponent);
      fixture.componentInstance.resizable.set(resizable);
      const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
      menu.fixed.set(true);
      menu.collapsed.set(false);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const shellEl = el.querySelector('ngx-decaf-shell') as HTMLElement;
      const handle = () => el.querySelector<HTMLElement>('ngx-decaf-harness-resize-handle [role="separator"]');
      const widthVar = () => shellEl.style.getPropertyValue('--dcf-sidebar-width-expanded');
      return { fixture, el, menu, shellEl, handle, widthVar, resize };
    };
    const pointer = (sep: HTMLElement, type: string, clientX: number) =>
      sep.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true }), { pointerId: 1 }));

    it('the menu takes the dragged width only in the Workspace', () => {
      const { fixture, handle, widthVar } = openMenu();
      expect(widthVar()).toBe('240px');
      const sep = handle()!;
      expect(sep).not.toBeNull();
      pointer(sep, 'pointerdown', 240);
      pointer(sep, 'pointermove', 320);
      pointer(sep, 'pointerup', 320);
      fixture.detectChanges();
      expect(widthVar()).toBe('320px');
      expect(localStorage.getItem(KEY)).toBe('320');
      fixture.destroy();

      const other = openMenu(false);
      expect(other.widthVar()).toBe('');
      expect(other.handle()).toBeNull();
      other.fixture.destroy();
    });

    it('the width comes back after a reload and stays within the limits', () => {
      const first = openMenu();
      const sep = first.handle()!;
      pointer(sep, 'pointerdown', 240);
      pointer(sep, 'pointermove', 1000);
      pointer(sep, 'pointerup', 1000);
      first.fixture.detectChanges();
      expect(first.widthVar()).toBe('480px');
      first.fixture.destroy();

      const second = openMenu();
      expect(second.widthVar()).toBe('480px');
      second.fixture.destroy();

      localStorage.setItem(KEY, '50');
      const low = openMenu();
      expect(low.widthVar()).toBe('200px');
      low.fixture.destroy();
    });

    it('a double click gives the default back', () => {
      const { fixture, handle, widthVar } = openMenu();
      const sep = handle()!;
      pointer(sep, 'pointerdown', 240);
      pointer(sep, 'pointermove', 360);
      pointer(sep, 'pointerup', 360);
      fixture.detectChanges();
      expect(widthVar()).toBe('360px');
      sep.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      expect(widthVar()).toBe('240px');
      expect(localStorage.getItem(KEY)).toBe('240');
      fixture.destroy();
    });

    it('no handle in the rail nor in the drawer', () => {
      const { fixture, menu, handle, resize } = openMenu();
      menu.fixed.set(false);
      menu.collapsed.set(true);
      fixture.detectChanges();
      expect(handle()).toBeNull();
      const prefs = TestBed.inject(HarnessPreferencesService);
      prefs.general.set({ ...prefs.general(), sideMenu: 'hover' });
      menu.fixed.set(false);
      menu.collapsed.set(false);
      fixture.detectChanges();
      expect(handle()).toBeNull();
      prefs.general.set({ ...prefs.general(), sideMenu: 'button' });
      menu.fixed.set(true);
      menu.collapsed.set(false);
      fixture.detectChanges();
      resize(800);
      fixture.detectChanges();
      expect(handle()).toBeNull();
      fixture.destroy();
    });

    it('a menu at its largest settles in a window of 1250 px and stays', async () => {
      vi.stubGlobal('innerWidth', 1250);
      stubViewport(1250);
      const observers: Array<(entries: ResizeObserverEntry[]) => void> = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: (entries: ResizeObserverEntry[]) => void) {
            observers.push(callback);
          }
          observe(): void {}
          unobserve(): void {}
          disconnect(): void {}
        }
      );
      localStorage.setItem(KEY, '480');
      const fixture = TestBed.createComponent(ResizableMenuHostComponent);
      const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
      menu.fixed.set(true);
      menu.collapsed.set(false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(observers.length).toBeGreaterThan(0);
      const shellEl = (fixture.nativeElement as HTMLElement).querySelector('ngx-decaf-shell') as HTMLElement;
      const widthVar = () => shellEl.style.getPropertyValue('--dcf-sidebar-width-expanded');
      const feed = (): void => {
        const width = 1250 - parseInt(widthVar() || '0', 10);
        for (const callback of observers) callback([{ contentRect: { width, height: 800 } } as ResizeObserverEntry]);
      };
      const seen: string[] = [];
      for (let turn = 0; turn < 8; turn += 1) {
        feed();
        fixture.detectChanges();
        TestBed.tick();
        fixture.detectChanges();
        seen.push(widthVar());
      }
      expect(widthVar()).toBe('480px');
      expect(seen.slice(-3)).toEqual(['480px', '480px', '480px']);
      feed();
      fixture.detectChanges();
      expect(widthVar()).toBe('480px');
      fixture.destroy();
    });

    it('keeps the handle under the open lists, at the layer of the other handles of the shell', () => {
      const { fixture, handle } = openMenu();
      expect(handle()).not.toBeNull();
      const wrapper = handle()!.closest<HTMLElement>('[data-testid="root-shell-sidebar-handle"]')!;
      expect(classSet(wrapper.className)).toContain('z-10');
      expect(classSet(wrapper.className)).not.toContain('z-[999]');
      fixture.destroy();
    });

    it('the handle ends on the menu edge', () => {
      const { fixture, handle } = openMenu();
      const sep = handle()!;
      pointer(sep, 'pointerdown', 240);
      pointer(sep, 'pointermove', 300);
      pointer(sep, 'pointerup', 300);
      fixture.detectChanges();
      const wrapper = sep.closest<HTMLElement>('[data-testid="root-shell-sidebar-handle"]');
      expect(wrapper).not.toBeNull();
      expect(wrapper!.style.left).toBe('292px');
      expect(classSet(wrapper!.className)).toContain('w-2');
      expect(classSet(wrapper!.className)).toContain('fixed');
      fixture.destroy();
    });

    it('marks the edge of the menu as the right panel marks its own', () => {
      const { fixture, el, handle } = openMenu();
      const sep = handle()!;
      const wrapper = sep.closest<HTMLElement>('[data-testid="root-shell-sidebar-handle"]')!;
      const classes = classSet(wrapper.className);
      for (const token of shellResizeBorder.split(' ')) expect(classes, token).toContain(token);
      expect(classes).toContain('border-r');
      expect(classes).toContain('border-transparent');
      const resizeHandle = el.querySelector('ngx-decaf-harness-resize-handle');
      expect(resizeHandle).not.toBeNull();
      expect(resizeHandle!.parentElement).toBe(wrapper);
      fixture.destroy();
    });
  });

  it('projects every slot into its region component', () => {
    const { el } = create();
    const inRegion = (child: string, region: string) => q(el, region)?.contains(q(el, child)) ?? false;
    expect(inRegion('p-top', 'root-shell-top')).toBe(true);
    expect(inRegion('p-main', 'root-shell-main')).toBe(true);
    expect(inRegion('p-default', 'root-shell-main')).toBe(true);
    expect(inRegion('p-bottom', 'root-shell-bottom')).toBe(true);
    expect(inRegion('p-footer', 'root-shell-footer')).toBe(true);
    expect(inRegion('p-right', 'root-shell-right')).toBe(true);
    expect(inRegion('p-absolute', 'root-shell-absolute')).toBe(true);
    for (const token of rootShellTheme.root.split(' ')) expect(grid(el).classList.contains(token), token).toBe(true);
  });

  it('opens and closes right with the toggle of the top bar; no close button inside it', () => {
    const { fixture, el, shell } = create();
    expect(q(el, 'root-shell-top')!.contains(q(el, 'root-shell-top-right-toggle'))).toBe(true);
    expect(q(el, 'root-shell-right-close')).toBeNull();
    const toggle = btn(el, 'root-shell-top-right-toggle');
    expect(toggle.getAttribute('aria-controls')).toBe(q(el, 'root-shell-right')!.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    fixture.detectChanges();
    expect(shell.rightVisibility()).toBe(false);
    expect(root(el).dataset['right']).toBe('closed');
    expect(grid(el).style.getPropertyValue('--rs-dock-right')).toBe('0px');
    expect(btn(el, 'root-shell-top-right-toggle').getAttribute('aria-expanded')).toBe('false');
    btn(el, 'root-shell-top-right-toggle').click();
    fixture.detectChanges();
    expect(root(el).dataset['right']).toBe('open');
  });

  it('expand hides the center column and collapse restores it', () => {
    const { fixture, el, shell } = create();
    shell.footerVisibility.set(true);
    btn(el, 'root-shell-right-expand').click();
    fixture.detectChanges();
    expect(shell.rightExpanded()).toBe(true);
    expect(root(el).dataset['rightExpanded']).toBe('true');
    for (const id of CENTER) expect(q(el, id)!.dataset['visibility'], id).toBe('hidden');
    btn(el, 'root-shell-right-expand').click();
    fixture.detectChanges();
    for (const id of CENTER) expect(q(el, id)!.dataset['visibility'], id).toBe('visible');
  });

  it('toggles expand on Ctrl+Shift+] and ignores editable targets', () => {
    const { fixture, el } = create();
    expect(registeredShortcuts.map((entry) => entry.id)).toContain('app.expandPanel');
    expect(registeredShortcuts.find((entry) => entry.id === 'app.expandPanel')?.defaults).toMatchObject({
      'web:linux': { code: 'BracketRight', modifiers: ['primary', 'shift'] },
      'web:windows': { code: 'BracketRight', modifiers: ['primary', 'shift'] },
      'web:macos': { code: 'BracketRight', modifiers: ['control', 'shift'] },
      'desktop:macos': { code: 'BracketRight', modifiers: ['control', 'shift'] },
    });
    const press = (target: EventTarget) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: ']', code: 'BracketRight', ctrlKey: true, shiftKey: true, bubbles: true }),
      );
    const input = document.createElement('input');
    document.body.appendChild(input);
    try {
      press(input);
      fixture.detectChanges();
      expect(root(el).dataset['rightExpanded']).toBe('false');
      press(document.body);
      fixture.detectChanges();
      expect(root(el).dataset['rightExpanded']).toBe('true');
      expect(shortcutMatches).toHaveBeenCalledWith('app.expandPanel', expect.any(KeyboardEvent));
    } finally {
      input.remove();
    }
  });

  it('leaves the header to the library, on small screens only, without a second one', () => {
    const { el } = create();
    const headers = el.querySelectorAll('ngx-decaf-header');
    expect(headers).toHaveLength(1);
    expect(headers[0].classList.contains('dcf-shell-header-mobile-only')).toBe(true);
  });

  it('re-docks right through its position model', () => {
    const { fixture, el, shell } = create();
    const width = `${shell.rightWidth()}px`;
    shell.rightPosition.set('left');
    fixture.detectChanges();
    expect(grid(el).style.getPropertyValue('--rs-dock-left')).toBe(width);
    expect(grid(el).style.getPropertyValue('--rs-dock-right')).toBe('0px');
    shell.rightPosition.set('bottom');
    fixture.detectChanges();
    expect(grid(el).style.getPropertyValue('--rs-dock-bottom')).toBe(`${shell.rightHeight()}px`);
    expect(q(el, 'root-shell-right')!.dataset['position']).toBe('bottom');
  });

  it('keeps the center minWidth track', () => {
    const { fixture, el, shell } = create();
    shell.mainMinWidth.set(100_000);
    fixture.detectChanges();
    expect(grid(el).style.getPropertyValue('--rs-center-min')).toBe('100000px');
  });

  it('hides the footer by default', () => {
    const { el, shell } = create();
    expect(defaultShellLayout().footer.visibility).toBe(false);
    expect(shell.footerVisibility()).toBe(false);
    expect(q(el, 'root-shell-footer')!.dataset['visibility']).toBe('hidden');
    expect(root(el).dataset['footer']).toBe('closed');
  });

  it('draws the menu after the first navigation, also when a guard stops it', async () => {
    const router = TestBed.inject(Router);
    router.navigated = false;
    const { fixture, el } = create();
    expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
    await router.navigateByUrl('/closed');
    fixture.detectChanges();
    expect(el.querySelector('ngx-decaf-imenu')).not.toBeNull();
  });

  it('renders the library imenu next to the content column inside ion-split-pane', () => {
    stubViewport(1400);
    const { fixture, el, menu } = create();
    const pane = el.querySelector('ion-split-pane')!;
    const imenu = pane.querySelector('ngx-decaf-imenu')!;
    expect(imenu.parentElement).toBe(pane);
    const content = pane.querySelector('#dcf-shell-main')!;
    expect(content.parentElement).toBe(pane);
    expect(content.contains(root(el))).toBe(true);
    menu.fixed.set(false);
    menu.collapsed.set(true);
    fixture.detectChanges();
    expect(pane.classList.contains('dcf-collapsed')).toBe(true);
    expect(pane.classList.contains('dcf-fixed')).toBe(false);
    menu.fixed.set(true);
    menu.collapsed.set(false);
    fixture.detectChanges();
    expect(pane.classList.contains('dcf-fixed')).toBe(true);
    expect(pane.classList.contains('dcf-collapsed')).toBe(false);
  });

  it('hides regions through the shell visibility models', () => {
    const { fixture, el, shell, menu } = create();
    menu.visible.set(false);
    shell.footerVisibility.set(false);
    fixture.detectChanges();
    expect(root(el).dataset['footer']).toBe('closed');
    expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
    expect(grid(el).style.getPropertyValue('--rs-footer')).toBe('0px');
  });

  it('rehydrates the persisted layout', () => {
    const stored = defaultShellLayout();
    stored.right.position = 'top';
    stored.right.expanded = true;
    stored.right.floatingWidth = 440;
    stored.footer.visibility = true;
    localStorage.setItem(SHELL_LAYOUT_PERSIST_NAME, JSON.stringify(stored));
    const { shell } = create();
    expect(shell.rightExpanded()).toBe(true);
    expect(shell.rightPosition()).toBe('top');
    expect(shell.rightFloatingWidth()).toBe(440);
    expect(shell.footerVisibility()).toBe(true);
  });

  it('gives a usable height to a footer stored as a status bar and keeps one the user chose', () => {
    const height = defaultShellLayout().footer.height;
    expect(height).toBeGreaterThanOrEqual(SHELL_FOOTER_MIN_HEIGHT);
    expect(normalizeShellLayout({ footer: { visibility: false, height: 36 } }).footer).toEqual({ visibility: false, height });
    expect(normalizeShellLayout({ footer: { height: 300 } }).footer.height).toBe(300);
  });

  it('closes the footer from inside it and gives the focus to the toggle', () => {
    stubViewport(1400);
    const { fixture, el } = create();
    const toggle = btn(el, 'root-shell-top-footer-toggle');
    if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
    fixture.detectChanges();
    btn(el, 'root-shell-footer-close').click();
    fixture.detectChanges();
    expect(q(el, 'root-shell-footer')!.dataset['visibility']).toBe('hidden');
    expect(document.activeElement).toBe(toggle);
  });

  it('toggles the footer from the top region, before the right sidebar button', () => {
    stubViewport(1400);
    const { fixture, el, shell } = create();
    const toggle = btn(el, 'root-shell-top-footer-toggle');
    const right = btn(el, 'root-shell-top-right-toggle');
    expect(q(el, 'p-top')!.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(classSet(toggle.className)).toEqual(classSet(right.className));
    expect(toggle.getAttribute('aria-label')).toBe(shell.footerToggleLabel());
    expect(toggle.getAttribute('aria-controls')).toBe(q(el, 'root-shell-footer')!.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(grid(el).style.getPropertyValue('--rs-footer')).toBe('0px');
    const content = q(el, 'p-footer');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    // A track of the center column: main gives the height, nothing floats.
    expect(grid(el).style.getPropertyValue('--rs-footer')).toBe(`${shell.footerHeight()}px`);
    expect(q(el, 'root-shell-footer')!.getAttribute('aria-label')).toBe(shell.footerToggleLabel());

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(grid(el).style.getPropertyValue('--rs-footer')).toBe('0px');
    // Hidden, not removed.
    expect(q(el, 'p-footer')).toBe(content);
  });

  it('normalizes a partial snapshot over the defaults', () => {
    const layout = normalizeShellLayout({ right: { expanded: true } });
    expect(layout.right.expanded).toBe(true);
    expect(layout.right.visibility).toBe(true);
    expect(layout.right.position).toBe('right');
  });

  it('keeps the floating size of a snapshot written before the sizes were split', () => {
    const old = normalizeShellLayout({ right: { position: 'floating', width: 680, height: 520 } });
    expect([old.right.floatingWidth, old.right.floatingHeight]).toEqual([680, 520]);
    expect([old.right.width, old.right.height]).toEqual([680, 520]);
    const split = normalizeShellLayout({
      right: { width: 360, height: 280, floatingWidth: 500, floatingHeight: 400 },
    });
    expect([split.right.floatingWidth, split.right.floatingHeight]).toEqual([500, 400]);
  });

  it('writes layout changes back to the store after the debounce', () => {
    vi.useFakeTimers();
    const { fixture, shell } = create();
    shell.footerVisibility.set(true);
    shell.rightFloatingWidth.set(420);
    fixture.detectChanges();
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME) ?? 'null')?.footer?.visibility).not.toBe(true);
    vi.advanceTimersByTime(300);
    const stored = JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME)!);
    expect(stored.footer.visibility).toBe(true);
    expect(stored.right.floatingWidth).toBe(420);
    expect(stored.right.width).toBe(320);
  });

  it('draws the actions row and the left part in the middle of the menu, in place of the items', () => {
    stubViewport(1400);
    const { fixture, el, menu } = createWithMenuHeader();
    const nav = el.querySelector('ngx-decaf-imenu nav')!;
    const prefs = TestBed.inject(HarnessPreferencesService);
    for (const [sidebarActions, home] of [['icons', 'shell-menu-action-home'], ['list', 'shell-menu-action-row-home']] as const) {
      prefs.workspace.set({ ...prefs.workspace(), sidebarActions });
      fixture.detectChanges();
      const actions = q(el, 'shell-menu-actions')!;
      expect(q(el, home), sidebarActions).not.toBeNull();
      expect(nav.contains(actions)).toBe(true);
      expect(actions.compareDocumentPosition(q(el, 'page-left-header')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(nav.querySelector('.dcf-menu-main-items')).toBeNull();
    // The rail keeps the actions as icons and drops the left part.
    menu.fixed.set(false);
    menu.collapsed.set(true);
    fixture.detectChanges();
    expect(q(el, 'shell-menu-action-home')).not.toBeNull();
    expect(q(el, 'page-left-header')).toBeNull();
  });

  it.each(['icons', 'hidden'] as const)(
    'opens the small-screen drawer expanded and without the collapse button when the menu was collapsed (%s mode)',
    async (sidebarCollapse) => {
      await TestBed.inject(Router).navigateByUrl('/workspace/w1');
      const resize = stubViewport(1400);
      const { fixture, el, menu } = createWithMenuHeader();
      const prefs = TestBed.inject(HarnessPreferencesService);
      prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse });
      menu.persistMenuState(true, false);
      menu.applyChosenMenuState();
      fixture.detectChanges();
      expect(collapseButton(el) !== null).toBe(sidebarCollapse === 'icons');

      const expectExpandedDrawer = () => {
        fixture.detectChanges();
        const ionMenu = el.querySelector('ngx-decaf-imenu ion-menu')!;
        expect(menu.collapsed()).toBe(false);
        expect(ionMenu.classList.contains('dcf-collapsed')).toBe(false);
        expect(q(el, 'page-left-header')).not.toBeNull();
        expect(collapseButton(el)).toBeNull();
      };
      resize(1199);
      expectExpandedDrawer();

      resize(1400);
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(true);
    }
  );

  it('keeps initial focus on the page when Ionic focuses the pane menu host', () => {
    const { fixture, el } = create();
    fixture.detectChanges();
    const ionMenu = el.querySelector<HTMLElement>('ngx-decaf-imenu ion-menu')!;
    ionMenu.setAttribute('tabindex', '0');
    ionMenu.focus();
    fixture.detectChanges();
    expect(document.activeElement).not.toBe(ionMenu);

    // A user interaction lets the menu take focus as usual.
    ionMenu.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    ionMenu.focus();
    expect(document.activeElement).toBe(ionMenu);
  });

  it('[C36] opens the closed right region on a wide viewport when an entry is requested', async () => {
    const { fixture, el, shell } = create();
    shell.rightVisibility.set(false);
    fixture.detectChanges();
    expect(root(el).dataset['right']).toBe('closed');

    requestRightPanelEntry('skill.source', { name: 'review-pr' });
    try {
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(root(el).dataset['right']).toBe('open');
      });
      expect(shell.rightVisibility()).toBe(true);
    } finally {
      const stale = pendingRightPanelRequest();
      if (stale) acknowledgeRightPanelRequest(stale.token);
    }
  });

  it('[C36] opens the narrow drawer at 768 px and below when an entry is requested', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.replace(/\s+/g, '') === '(max-width:768px)',
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList) as typeof window.matchMedia;
    try {
      const { fixture, el } = create();
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
      expect(root(el).dataset['drawer']).toBe('closed');

      requestRightPanelEntry('skill.source', { name: 'review-pr' });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(root(el).dataset['drawer']).toBe('open');
      });
    } finally {
      const stale = pendingRightPanelRequest();
      if (stale) acknowledgeRightPanelRequest(stale.token);
      window.matchMedia = originalMatchMedia;
    }
  });

  it('C41 Mod+P opens the files entry shows the region and blocks print', async () => {
    const dispose = registerRightPanelEntry({
      id: 'files.panel',
      labelKey: 'test.files.label',
      descriptionKey: 'test.files.description',
      icon: 'folder-open',
      order: 20,
      registrant: 'test',
      component: TestFilesPanelComponent,
      shortcut: 'Mod+P',
    });
    const disposePage = registerRightPanelPage({
      sessionId: () => null,
      workspaceId: () => null,
      workspacePath: () => undefined,
    });
    try {
      const fixture = TestBed.createComponent(RightPanelHostComponent);
      fixture.detectChanges();
      const shell = fixture.debugElement.query(By.directive(RootShellComponent))
        .componentInstance as RootShellComponent;
      shell.rightVisibility.set(false);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(root(el).dataset['right']).toBe('closed');

      const event = new KeyboardEvent('keydown', {
        key: 'p',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(event);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(root(el).dataset['right']).toBe('open');
        expect(q(el, 'test-files-panel')?.textContent?.trim()).toBe('1');
      });
      expect(event.defaultPrevented).toBe(true);
      expect(el.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
      expect(pendingRightPanelRequest()).toBeNull();
      fixture.destroy();
    } finally {
      dispose();
      disposePage();
      const stale = pendingRightPanelRequest();
      if (stale) acknowledgeRightPanelRequest(stale.token);
    }
  });

  it('keeps the narrow drawer closed', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.replace(/\s+/g, '') === '(max-width:768px)',
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList) as typeof window.matchMedia;
    const disposePage = registerRightPanelPage({
      sessionId: () => null,
      workspaceId: () => 'w1',
      workspacePath: () => '/repo',
    });
    try {
      const store = TestBed.inject(DcfHarnessSidePanelStateService);
      store.settings.set({ closedTabs: 8, openInNewConversation: true, closeWithLastTab: true });
      const fixture = TestBed.createComponent(RightPanelHostComponent);
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => expect(store.state('draft:w1')?.open).toBe(true));
      TestBed.tick();
      fixture.detectChanges();
      expect(root(el).dataset['drawer']).toBe('closed');
      expect(store.isOpen('draft:w1')).toBe(true);
      fixture.destroy();
    } finally {
      disposePage();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('keeps the collapsed rail collapsed on hover and keyboard focus', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.replace(/\s+/g, '') === '(min-width:1200px)',
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList) as typeof window.matchMedia;
    vi.useFakeTimers();
    try {
      const { fixture, menu } = create();
      menu.fixed.set(false);
      menu.collapsed.set(true);
      fixture.detectChanges();
      TestBed.tick();
      const imenu = fixture.debugElement.query(By.directive(DcfIMenuComponent))?.componentInstance as
        | (DcfIMenuComponent & { handlePanelFocusIn(): void; handlePanelMouseEnter(): void })
        | undefined;
      expect(imenu).toBeTruthy();
      imenu!.handlePanelFocusIn();
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(true);
      imenu!.handlePanelMouseEnter();
      vi.advanceTimersByTime(250);
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(true);
    } finally {
      window.matchMedia = originalMatchMedia;
      vi.useRealTimers();
    }
  });

  it('keeps the open menu open when the pointer and the focus leave it', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.replace(/\s+/g, '') === '(min-width:1200px)',
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList) as typeof window.matchMedia;
    vi.useFakeTimers();
    try {
      const { fixture, menu } = create();
      fixture.detectChanges();
      TestBed.tick();
      const imenu = fixture.debugElement.query(By.directive(DcfIMenuComponent))?.componentInstance as
        | (DcfIMenuComponent & {
            handlePanelMouseLeave(relatedTarget: EventTarget | null): void;
            handlePanelFocusOut(event: FocusEvent): void;
          })
        | undefined;
      expect(imenu).toBeTruthy();
      imenu!.handlePanelMouseLeave(document.body);
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(false);
      imenu!.handlePanelFocusOut(new FocusEvent('focusout', { relatedTarget: document.body }));
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(false);
    } finally {
      window.matchMedia = originalMatchMedia;
      vi.useRealTimers();
    }
  });

  it.each([
    ['the first item of the top bar', HostComponent, true],
    ['alone on a page without one', MainOnlyHostComponent, false],
  ])('shows the logo of the hidden sidebar as %s', async (_, host, inTopBar) => {
    await TestBed.inject(Router).navigateByUrl('/workspace/w1');
    stubViewport(1400);
    const fixture = TestBed.createComponent(host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
    const prefs = TestBed.inject(HarnessPreferencesService);
    prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse: 'hidden' });
    menu.persistMenuState(true, false);
    menu.applyChosenMenuState();
    fixture.detectChanges();
    const button = q(el, 'root-shell-expand-sidebar')!;
    expect(button.querySelector('ngx-decaf-logo')).not.toBeNull();
    expect(btn(el, 'root-shell-expand-sidebar').getAttribute('aria-label')).toBe('shell.expandSidebar');
    expect(!!q(el, 'root-shell-top')?.firstElementChild?.contains(button)).toBe(inTopBar);
    btn(el, 'root-shell-expand-sidebar').click();
    fixture.detectChanges();
    expect(q(el, 'root-shell-expand-sidebar')).toBeNull();
    // The menu that mounts again takes the choice just stored, not the collapsed one of before.
    await fixture.whenStable();
    expect({ collapsed: menu.collapsed(), fixed: menu.fixed() }).toEqual({ collapsed: false, fixed: true });
    expect(el.querySelector('ngx-decaf-imenu')).not.toBeNull();
  });

  it('applies the "hidden" setting to the Workspace only, following the route', async () => {
    stubViewport(1400);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/home');
    const { fixture, el, menu } = create();
    const prefs = TestBed.inject(HarnessPreferencesService);
    prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse: 'hidden' });
    menu.fixed.set(false);
    menu.collapsed.set(true);
    for (const [url, hidden] of [['/home', false], ['/workspace/w1', true], ['/workspace/w2', true], ['/home', false]] as const) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      expect(!!q(el, 'root-shell-expand-sidebar'), url).toBe(hidden);
      expect(!!el.querySelector('ngx-decaf-imenu'), url).toBe(!hidden);
    }
    // What the setting hid never comes back on a page that has no menu.
    await router.navigateByUrl('/workspace/w1');
    fixture.detectChanges();
    await router.navigateByUrl('/login');
    fixture.detectChanges();
    expect(q(el, 'root-shell-expand-sidebar')).toBeNull();
    expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
  });

  describe('open or collapsed, as the library remembers it', () => {
    const RAIL = { collapsed: true, fixed: false };
    const PINNED = { collapsed: false, fixed: true };
    const DRAWER = { collapsed: false, fixed: false };
    const state = (menu: NgxMenuService) => ({ collapsed: menu.collapsed(), fixed: menu.fixed() });
    const rendered = (fixture: { debugElement: DebugElement }) => {
      const imenu = fixture.debugElement.query(By.directive(DcfIMenuComponent)).componentInstance as DcfIMenuComponent;
      return { collapsed: imenu.collapsed(), fixed: imenu.fixed() };
    };
    const choose = (next: typeof RAIL) => TestBed.inject(NgxMenuService).persistMenuState(next.collapsed, next.fixed);
    const stored = () => JSON.parse(localStorage.getItem(NgxMenuService.STORAGE_MENU_STATE_KEY)!);

    /** The state of the service and the one drawn agree: they are two copies in the library. */
    const settled = (fixture: ComponentFixture<unknown>, menu: NgxMenuService, expected: typeof RAIL) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        TestBed.tick();
        expect(state(menu)).toEqual(expected);
        expect(rendered(fixture)).toEqual(expected);
      });

    it('starts open and switches between the two states with the button of the library', async () => {
      stubViewport(1400);
      const { fixture, el, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(PINNED);
      for (const expected of [RAIL, PINNED]) {
        collapseButton(el)!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(state(menu)).toEqual(expected);
        expect(rendered(fixture)).toEqual(expected);
        await vi.waitFor(() => expect(stored()).toEqual(expected));
      }
    });

    it.each([
      ['pinned', PINNED],
      ['rail', RAIL],
    ])('returns from the drawer to the state of before (%s), without writing the stored state', async (_, before) => {
      const resize = stubViewport(1400);
      choose(before);
      const { fixture, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(before);
      resize(1199);
      fixture.detectChanges();
      expect(state(menu)).toEqual(DRAWER);
      resize(1400);
      await settled(fixture, menu, before);
      await vi.waitFor(() => expect(stored()).toEqual(before));
    });

    it('draws the stored rail on a reload and when the menu comes back', async () => {
      stubViewport(1400);
      localStorage.setItem(NgxMenuService.STORAGE_MENU_STATE_KEY, JSON.stringify(RAIL));
      const { fixture, menu } = createWithMenuHeader();
      await settled(fixture, menu, RAIL);
      menu.visible.set(false);
      fixture.detectChanges();
      menu.visible.set(true);
      await settled(fixture, menu, RAIL);
    });

    it('follows the "Side menu" setting at once and gives the stored choice back', async () => {
      stubViewport(1400);
      choose(RAIL);
      const { fixture, el, menu } = createWithMenuHeader();
      const prefs = TestBed.inject(HarnessPreferencesService);
      const use = (sideMenu: 'button' | 'hover' | 'open') => prefs.general.set({ ...prefs.general(), sideMenu });
      const glass = () => !!el.querySelector('ion-menu.dcf-imenu-glass');
      await settled(fixture, menu, RAIL);
      expect([glass(), !!collapseButton(el)]).toEqual([false, true]);
      use('open');
      await settled(fixture, menu, PINNED);
      expect([glass(), !!collapseButton(el)]).toEqual([false, false]);
      use('hover');
      await settled(fixture, menu, RAIL);
      expect(glass()).toBe(true);
      const panel = el.querySelector('ngx-decaf-imenu aside')!;
      panel.dispatchEvent(new MouseEvent('mouseenter'));
      await settled(fixture, menu, DRAWER);
      expect(q(el, 'page-left-header')).not.toBeNull();
      use('button');
      await settled(fixture, menu, RAIL);
      expect(glass()).toBe(false);
      expect(stored()).toEqual(RAIL);
      // Starts collapsed even when the stored choice is open, which comes back with the button.
      choose(PINNED);
      menu.applyChosenMenuState();
      await settled(fixture, menu, PINNED);
      use('hover');
      await settled(fixture, menu, RAIL);
      use('button');
      await settled(fixture, menu, PINNED);
    });

    it.each(['button', 'hover', 'open'] as const)('hides a collapsed menu in the Workspace, side menu "%s"', async (sideMenu) => {
      stubViewport(1400);
      choose(RAIL);
      await TestBed.inject(Router).navigateByUrl('/workspace/w1');
      const { fixture, el, menu } = createWithMenuHeader();
      const prefs = TestBed.inject(HarnessPreferencesService);
      prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse: 'hidden' });
      await vi.waitFor(() => {
        fixture.detectChanges();
        TestBed.tick();
        expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
      });
      prefs.general.set({ ...prefs.general(), sideMenu });
      if (sideMenu !== 'open') {
        fixture.detectChanges();
        TestBed.tick();
        expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
        btn(el, 'root-shell-expand-sidebar').click();
      }
      await settled(fixture, menu, PINNED);
      expect(q(el, 'root-shell-expand-sidebar')).toBeNull();
    });

    it('applies the stored rail when the window grows after a start in the drawer', async () => {
      const resize = stubViewport(1000);
      choose(RAIL);
      const { fixture, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(DRAWER);
      resize(1400);
      await settled(fixture, menu, RAIL);
    });
  });

  it('C15 draws the actions between the two buttons', () => {
    const order = (host: typeof ActionsHostComponent): string[] => {
      const fixture = TestBed.createComponent(host);
      fixture.detectChanges();
      const ids = [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid]')]
        .map((element) => element.getAttribute('data-testid')!)
        .filter((id) => id === 'p-actions' || id.startsWith('root-shell-top-'));
      fixture.destroy();
      return ids;
    };
    expect(order(ActionsHostComponent)).toEqual(['root-shell-top-footer-toggle', 'p-actions', 'root-shell-top-right-toggle']);
    expect(order(OnlyActionsHostComponent)).toEqual(['p-actions']);
  });

  describe('the group titles of the Settings menu', () => {
    const settingsItems = (): IDcfMenuItem[] => [
      { label: 'settings.groups.basics', separator: true },
      { label: 'General', url: '/settings/general', icon: 'ti-settings' },
      { label: 'settings.groups.tools', separator: true },
      { label: 'Commands', url: '/settings/commands', icon: 'ti-terminal' },
    ];

    const headings = (el: HTMLElement): HTMLElement[] =>
      [...el.querySelectorAll<HTMLElement>('.dcf-menu-separator-heading')];

    const sectionsOf = (el: HTMLElement): HTMLElement[] =>
      [...el.querySelectorAll<HTMLElement>('.dcf-menu-separator-section')];

    it('gives the titles the small text step and the space above from the second one on', async () => {
      stubViewport(1400);
      menuItems = settingsItems();
      await TestBed.inject(Router).navigateByUrl('/settings/general');
      const { fixture, el } = create();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(headings(el).length).toBe(2);
      });
      const shellEl = el.querySelector('ngx-decaf-shell') as HTMLElement;
      expect(classSet(shellEl.className)).toContain(MENU_TITLE_SIZE);
      expect(classSet(shellEl.className)).toContain(MENU_TITLE_SPACE);
      const [first, second] = sectionsOf(el);
      expect(first.matches('li:not(:first-child) .dcf-menu-separator-section')).toBe(false);
      expect(second.matches('li:not(:first-child) .dcf-menu-separator-section')).toBe(true);
    });

    it('gives no extra space to the first title when the search hides the groups before it', async () => {
      stubViewport(1400);
      menuItems = [
        { label: 'settings.groups.tools', separator: true },
        { label: 'Browser', url: '/settings/browser', icon: 'ti-world' },
      ];
      await TestBed.inject(Router).navigateByUrl('/settings/browser');
      const { fixture, el } = create();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(headings(el).length).toBe(1);
      });
      const [only] = sectionsOf(el);
      expect(only.matches('li:not(:first-child) .dcf-menu-separator-section')).toBe(false);
    });

    it('leaves a heading of another menu as the library draws it', async () => {
      stubViewport(1400);
      menuItems = [
        { label: 'Group', separator: true },
        { label: 'Page', url: '/home', icon: 'ti-home' },
      ];
      await TestBed.inject(Router).navigateByUrl('/home');
      const { fixture, el } = create();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(headings(el).length).toBe(1);
      });
      const shellEl = el.querySelector('ngx-decaf-shell') as HTMLElement;
      expect(classSet(shellEl.className)).not.toContain(MENU_TITLE_SIZE);
      expect(classSet(shellEl.className)).not.toContain(MENU_TITLE_SPACE);
      expect(classSet(headings(el)[0].className)).toContain('text-sm');
    });
  });
});
