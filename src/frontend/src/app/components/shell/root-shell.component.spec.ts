import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, DebugElement, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { DcfIMenuComponent, NgxMenuService } from '@decaf-ts/for-angular';
import { generalSettingsValues } from '@decaf-ts/harness-core/ui';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';
import {
  HARNESS_PREFERENCES_API,
  HARNESS_PROVIDERS_API,
  HARNESS_UI_API_BASE,
  HarnessPreferencesService,
  HarnessRightPanelComponent,
  WorkspaceService,
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  requestRightPanelEntry,
} from '@harness/ui';
import { RootShellComponent } from './root-shell.component';
import { classSet } from './shell-spec-helpers';
import { ShellSlotDirective } from './slot.directive';
import { loadSidebarState, saveSidebarState } from './store/sidebar-state';
import { SHELL_LAYOUT_PERSIST_NAME, defaultShellLayout, normalizeShellLayout } from './store/shell-layout.store';
import { rootShellTheme } from './theme';
import { SHELL_FOOTER_MIN_HEIGHT } from './types';

@Component({
  standalone: true,
  imports: [RootShellComponent, ShellSlotDirective],
  template: `
    <app-root-shell [headerEnabled]="true">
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
    <app-root-shell [headerEnabled]="true" [menuHeader]="leftPart">
      <section main data-testid="p-main">main</section>
    </app-root-shell>
  `,
})
class MenuHeaderHostComponent {
  readonly leftPart = TestLeftPartComponent;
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
  imports: [RootShellComponent, ShellSlotDirective, HarnessRightPanelComponent],
  template: `
    <app-root-shell [headerEnabled]="true">
      <section main data-testid="p-main">main</section>
      <div right><ngx-decaf-harness-right-panel /></div>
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
const grid = (el: HTMLElement) => q(el, 'root-shell-grid')!;

describe('RootShellComponent', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([
          { path: '', children: [] },
          { path: 'home', children: [] },
          { path: 'workspace/:workspaceId', data: { sidebar: 'setting' }, children: [] },
          { path: 'settings', data: { sidebar: 'fixed' }, children: [] },
        ]),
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
    localStorage.removeItem('harness.shell-sidebar.v1');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.removeItem(SHELL_LAYOUT_PERSIST_NAME);
    localStorage.removeItem('harness.shell-sidebar.v1');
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

  it('opens and closes right with the header toggle; no close button inside it', () => {
    const { fixture, el, shell } = create();
    expect(q(el, 'root-shell-header')!.contains(q(el, 'root-shell-right-toggle'))).toBe(true);
    expect(q(el, 'root-shell-right-close')).toBeNull();
    const toggle = btn(el, 'root-shell-right-toggle');
    expect(toggle.getAttribute('aria-controls')).toBe(q(el, 'root-shell-right')!.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    fixture.detectChanges();
    expect(shell.rightVisibility()).toBe(false);
    expect(root(el).dataset['right']).toBe('closed');
    expect(grid(el).style.getPropertyValue('--rs-dock-right')).toBe('0px');
    expect(btn(el, 'root-shell-right-toggle').getAttribute('aria-expanded')).toBe('false');
    btn(el, 'root-shell-right-toggle').click();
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
    } finally {
      input.remove();
    }
  });

  it('renders the header when enabled', () => {
    const { el } = create();
    expect(q(el, 'root-shell-header')).not.toBeNull();
    expect(btn(el, 'root-shell-right-toggle')).toBeTruthy();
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

  it('hides the footer by default and toggles it from the header', () => {
    const { fixture, el, shell } = create();
    expect(defaultShellLayout().footer.visibility).toBe(false);
    expect(shell.footerVisibility()).toBe(false);
    expect(q(el, 'root-shell-footer')!.dataset['visibility']).toBe('hidden');
    expect(root(el).dataset['footer']).toBe('closed');
    expect(q(el, 'root-shell-header')!.contains(q(el, 'root-shell-footer-toggle'))).toBe(true);
    const toggle = () => btn(el, 'root-shell-footer-toggle');
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBe(q(el, 'root-shell-footer')!.id);
    toggle().click();
    fixture.detectChanges();
    expect(shell.footerVisibility()).toBe(true);
    expect(q(el, 'root-shell-footer')!.dataset['visibility']).toBe('visible');
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    toggle().click();
    fixture.detectChanges();
    expect(root(el).dataset['footer']).toBe('closed');
  });

  it('renders the library imenu next to the content column inside ion-split-pane', () => {
    stubViewport(1400);
    const { fixture, el, menu } = create();
    const pane = el.querySelector('ion-split-pane')!;
    const imenu = pane.querySelector('ngx-decaf-imenu')!;
    expect(imenu.parentElement).toBe(pane);
    expect(root(el).id).toBe(pane.getAttribute('contentid') ?? root(el).id);
    expect(root(el).parentElement).toBe(pane);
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
    stored.footer.visibility = true;
    localStorage.setItem(SHELL_LAYOUT_PERSIST_NAME, JSON.stringify(stored));
    const { shell } = create();
    expect(shell.rightExpanded()).toBe(true);
    expect(shell.rightPosition()).toBe('top');
    expect(shell.footerVisibility()).toBe(true);
  });

  it('gives a usable height to a footer stored as a status bar and keeps one the user chose', () => {
    const height = defaultShellLayout().footer.height;
    expect(height).toBeGreaterThanOrEqual(SHELL_FOOTER_MIN_HEIGHT);
    expect(normalizeShellLayout({ footer: { visibility: false, height: 36 } }).footer).toEqual({ visibility: false, height });
    expect(normalizeShellLayout({ footer: { height: 300 } }).footer.height).toBe(300);
  });

  it('toggles the footer from the top region, before the right sidebar button, when there is no header', () => {
    stubViewport(1400);
    const { fixture, el, shell } = create();
    shell.headerEnabled.set(false);
    fixture.detectChanges();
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

  it('writes layout changes back to the store after the debounce', () => {
    vi.useFakeTimers();
    const { fixture, shell } = create();
    shell.footerVisibility.set(true);
    fixture.detectChanges();
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME) ?? 'null')?.footer?.visibility).not.toBe(true);
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME)!).footer.visibility).toBe(true);
  });

  it('renders the header actions on their own row below the logo row and above the page-left header', () => {
    stubViewport(1400);
    const { fixture, el, menu } = createWithMenuHeader();
    menu.fixed.set(true);
    menu.collapsed.set(false);
    fixture.detectChanges();
    const header = q(el, 'root-shell-menu-header')!;
    const row = header.firstElementChild as HTMLElement;
    const pin = q(el, 'root-shell-menu-pin')!;
    const actions = q(el, 'shell-menu-actions')!;
    const left = q(el, 'page-left-header')!;
    expect(row.contains(pin)).toBe(true);
    expect(row.contains(actions)).toBe(false);
    expect(row.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actions.compareDocumentPosition(left) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const prefs = TestBed.inject(HarnessPreferencesService);
    prefs.workspace.set({ ...prefs.workspace(), sidebarActions: 'list' });
    fixture.detectChanges();
    const listRow = q(el, 'root-shell-menu-header')!.firstElementChild as HTMLElement;
    const listActions = q(el, 'shell-menu-actions')!;
    expect(q(el, 'shell-menu-action-row-home')).not.toBeNull();
    expect(listRow.contains(pin)).toBe(true);
    expect(listRow.contains(listActions)).toBe(false);
    expect(listRow.compareDocumentPosition(listActions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(listActions.compareDocumentPosition(q(el, 'page-left-header')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(['icons', 'hidden'] as const)(
    'opens the small-screen drawer expanded and without the pin when the menu was collapsed (%s mode)',
    async (sidebarCollapse) => {
      await TestBed.inject(Router).navigateByUrl('/workspace/w1');
      const resize = stubViewport(1400);
      const { fixture, el, menu } = createWithMenuHeader();
      const prefs = TestBed.inject(HarnessPreferencesService);
      prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse });
      menu.fixed.set(false);
      menu.collapsed.set(true);
      fixture.detectChanges();
      expect(q(el, 'root-shell-menu-pin') !== null).toBe(sidebarCollapse === 'icons');

      const expectExpandedDrawer = () => {
        fixture.detectChanges();
        const ionMenu = el.querySelector('ngx-decaf-imenu ion-menu')!;
        expect(menu.collapsed()).toBe(false);
        expect(ionMenu.classList.contains('dcf-collapsed')).toBe(false);
        expect(q(el, 'page-left-header')).not.toBeNull();
        expect(q(el, 'root-shell-menu-pin')).toBeNull();
      };
      resize(1199);
      expectExpandedDrawer();

      // A page entry applies the stored choice again while the drawer is in use.
      menu.collapsed.set(true);
      expectExpandedDrawer();

      resize(1400);
      fixture.detectChanges();
      expect(menu.collapsed()).toBe(true);
    }
  );

  it('reveals the collapsed rail pin only on hover or keyboard focus inside the logo slot', () => {
    stubViewport(1400);
    const { fixture, el, menu } = createWithMenuHeader();
    menu.fixed.set(false);
    menu.collapsed.set(true);
    fixture.detectChanges();
    const logo = q(el, 'root-shell-menu-logo')!;
    const pin = q(el, 'root-shell-menu-pin')!;
    const actions = q(el, 'shell-menu-actions')!;
    const slot = pin.parentElement!;
    expect(slot).toBe(logo.parentElement);
    expect(slot.contains(logo)).toBe(true);
    expect(slot.contains(actions)).toBe(false);
    expect(slot.classList.contains('group/brand')).toBe(true);
    for (const cls of ['opacity-0', 'group-hover/brand:opacity-100', 'focus-visible:opacity-100', 'absolute', 'inset-0', 'cursor-pointer']) {
      expect(pin.classList.contains(cls), cls).toBe(true);
    }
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
      const stale = pendingRightPanelRequest();
      if (stale) acknowledgeRightPanelRequest(stale.token);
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

  it('keeps the open unpinned menu open when the pointer and the focus leave it', () => {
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
      menu.collapsed.set(false);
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
    ['alone, without bringing up a header, on a page without one', MainOnlyHostComponent, false],
  ])('shows the logo of the hidden sidebar as %s', async (_, host, inTopBar) => {
    await TestBed.inject(Router).navigateByUrl('/workspace/w1');
    stubViewport(1400);
    const fixture = TestBed.createComponent(host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const menu = fixture.debugElement.children[0].injector.get(NgxMenuService);
    const prefs = TestBed.inject(HarnessPreferencesService);
    prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse: 'hidden' });
    menu.fixed.set(false);
    menu.collapsed.set(true);
    fixture.detectChanges();
    const button = q(el, 'root-shell-expand-sidebar')!;
    expect(button.querySelector('ngx-decaf-logo')).not.toBeNull();
    expect(btn(el, 'root-shell-expand-sidebar').getAttribute('aria-label')).toBe('shell.expandSidebar');
    expect(!!q(el, 'root-shell-top')?.firstElementChild?.contains(button)).toBe(inTopBar);
    if (!inTopBar) expect(q(el, 'root-shell-header')).toBeNull();
    btn(el, 'root-shell-expand-sidebar').click();
    fixture.detectChanges();
    expect(q(el, 'root-shell-expand-sidebar')).toBeNull();
  });

  it('applies the "hidden" setting only to a page that asks for it, following the route', async () => {
    stubViewport(1400);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/home');
    const { fixture, el, menu } = create();
    const prefs = TestBed.inject(HarnessPreferencesService);
    prefs.workspace.set({ ...prefs.workspace(), sidebarCollapse: 'hidden' });
    menu.fixed.set(false);
    menu.collapsed.set(true);
    for (const [url, hidden] of [['/home', false], ['/workspace/w1', true], ['/home', false]] as const) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      expect(!!q(el, 'root-shell-expand-sidebar'), url).toBe(hidden);
      expect(!!el.querySelector('ngx-decaf-imenu'), url).toBe(!hidden);
    }
  });

  it.each([
    ['the route menu', create, 'ngx-decaf-imenu button[aria-pressed]'],
    ['a page left part', createWithMenuHeader, '[data-testid="root-shell-menu-pin"]'],
  ])('holds %s expanded on a fixed page, without saving, and gives the choice back', async (_, make, collapse) => {
    stubViewport(1400);
    const router = TestBed.inject(Router);
    const rail = { collapsed: true, fixed: false };
    saveSidebarState(rail);
    await router.navigateByUrl('/home');
    const { fixture, el, menu } = make();
    const state = () => ({ collapsed: menu.collapsed(), fixed: menu.fixed() });
    const visit = async (url: string) => {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await visit('/settings');
    expect(state()).toEqual({ collapsed: false, fixed: true });
    expect(el.querySelector(collapse)).toBeNull();
    // State applied after entry (a page left part does it) does not win.
    menu.collapsed.set(true);
    menu.fixed.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(state()).toEqual({ collapsed: false, fixed: true });
    expect(loadSidebarState()).toEqual(rail);
    await visit('/home');
    expect(state()).toEqual(rail);
    expect(el.querySelector(collapse)).not.toBeNull();
  });

  describe('sidebar of a page with a left part', () => {
    const RAIL = { collapsed: true, fixed: false };
    const PINNED = { collapsed: false, fixed: true };
    const FLOATING = { collapsed: false, fixed: false };
    const state = (menu: NgxMenuService) => ({ collapsed: menu.collapsed(), fixed: menu.fixed() });
    const rendered = (fixture: { debugElement: DebugElement }) => {
      const imenu = fixture.debugElement.query(By.directive(DcfIMenuComponent)).componentInstance as DcfIMenuComponent;
      return { collapsed: imenu.collapsed(), fixed: imenu.fixed() };
    };
    const apply = (menu: NgxMenuService, next: typeof RAIL) => {
      menu.fixed.set(next.fixed);
      menu.collapsed.set(next.collapsed);
    };

    it('switches between the rail and the pinned menu with the header button', () => {
      stubViewport(1400);
      const { fixture, el, menu } = createWithMenuHeader();
      apply(menu, RAIL);
      fixture.detectChanges();
      const label = () => q(el, 'root-shell-menu-pin')!.getAttribute('aria-label');
      expect(label()).toBe('shell.expandSidebar');
      for (const [expected, text] of [[PINNED, 'menu.collapse'], [RAIL, 'shell.expandSidebar']] as const) {
        q(el, 'root-shell-menu-pin')!.click();
        fixture.detectChanges();
        expect(state(menu)).toEqual(expected);
        expect(rendered(fixture)).toEqual(expected);
        expect(loadSidebarState()).toEqual(expected);
        expect(label()).toBe(text);
      }
    });

    it('opens a stored floating state pinned, without writing the stored state', () => {
      stubViewport(1400);
      saveSidebarState(FLOATING);
      const { fixture, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(PINNED);
      expect(rendered(fixture)).toEqual(PINNED);
      expect(loadSidebarState()).toEqual(FLOATING);
    });

    it('keeps the unpinned open menu on a page without a left part', () => {
      stubViewport(1400);
      const { fixture, menu } = create();
      apply(menu, FLOATING);
      fixture.detectChanges();
      expect(state(menu)).toEqual(FLOATING);
    });

    it.each([
      ['pinned', PINNED],
      ['rail', RAIL],
    ])('returns from the drawer to the state of before (%s), without writing the stored state', (_, before) => {
      const resize = stubViewport(1400);
      saveSidebarState(before);
      const { fixture, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(before);
      resize(1199);
      fixture.detectChanges();
      expect(state(menu)).toEqual(FLOATING);
      resize(1400);
      fixture.detectChanges();
      expect(state(menu)).toEqual(before);
      expect(rendered(fixture)).toEqual(before);
      expect(loadSidebarState()).toEqual(before);
    });

    it('applies the stored rail when the window grows after a start in the drawer', () => {
      const resize = stubViewport(1000);
      saveSidebarState(RAIL);
      const { fixture, menu } = createWithMenuHeader();
      expect(state(menu)).toEqual(FLOATING);
      resize(1400);
      fixture.detectChanges();
      expect(state(menu)).toEqual(RAIL);
    });
  });
});
