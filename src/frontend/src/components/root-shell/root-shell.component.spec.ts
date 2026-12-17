import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { RootShellComponent } from './root-shell.component';
import { SHELL_LAYOUT_PERSIST_NAME, defaultShellLayout, normalizeShellLayout } from './store/shell-layout.store';
import { rootShellTheme } from './theme';

@Component({
  standalone: true,
  imports: [RootShellComponent],
  template: `
    <app-root-shell>
      <div top data-testid="p-top">top</div>
      <div header data-testid="p-header">tabs</div>
      <section main data-testid="p-main">main</section>
      <p data-testid="p-default">default</p>
      <div bottom data-testid="p-bottom">composer</div>
      <div footer data-testid="p-footer">footer</div>
      <div sidebarRight data-testid="p-right">right</div>
      <div absolute data-testid="p-absolute">overlay</div>
    </app-root-shell>
  `,
})
class HostComponent {}

const q = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
const btn = (root: HTMLElement, id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`)!;
const CENTER = ['root-shell-top', 'root-shell-header', 'root-shell-main', 'root-shell-bottom', 'root-shell-footer'];

function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const shell = fixture.debugElement.children[0].componentInstance as RootShellComponent;
  return { fixture, el: fixture.nativeElement as HTMLElement, shell };
}

const root = (el: HTMLElement) => q(el, 'root-shell')!;
const grid = (el: HTMLElement) => q(el, 'root-shell-grid')!;

describe('RootShellComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    localStorage.removeItem(SHELL_LAYOUT_PERSIST_NAME);
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem(SHELL_LAYOUT_PERSIST_NAME);
  });

  it('projects every slot into its region component', () => {
    const { el } = create();
    const inRegion = (child: string, region: string) => q(el, region)?.contains(q(el, child)) ?? false;
    expect(inRegion('p-top', 'root-shell-top')).toBe(true);
    expect(inRegion('p-header', 'root-shell-header')).toBe(true);
    expect(inRegion('p-main', 'root-shell-main')).toBe(true);
    expect(inRegion('p-default', 'root-shell-main')).toBe(true);
    expect(inRegion('p-bottom', 'root-shell-bottom')).toBe(true);
    expect(inRegion('p-footer', 'root-shell-footer')).toBe(true);
    expect(inRegion('p-right', 'root-shell-sidebar-right')).toBe(true);
    expect(inRegion('p-absolute', 'root-shell-absolute')).toBe(true);
    for (const token of rootShellTheme.root.split(' ')) expect(grid(el).classList.contains(token), token).toBe(true);
  });

  it('opens and closes sidebarRight with the header toggle; no close button inside it', () => {
    const { fixture, el, shell } = create();
    expect(q(el, 'root-shell-header')!.contains(q(el, 'root-shell-sidebar-right-toggle'))).toBe(true);
    expect(q(el, 'root-shell-sidebar-right-close')).toBeNull();
    const toggle = btn(el, 'root-shell-sidebar-right-toggle');
    expect(toggle.getAttribute('aria-controls')).toBe(q(el, 'root-shell-sidebar-right')!.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    fixture.detectChanges();
    expect(shell.sidebarRightVisibility()).toBe(false);
    expect(root(el).dataset['sidebarRight']).toBe('closed');
    expect(grid(el).style.getPropertyValue('--rs-dock-right')).toBe('0px');
    expect(btn(el, 'root-shell-sidebar-right-toggle').getAttribute('aria-expanded')).toBe('false');
    btn(el, 'root-shell-sidebar-right-toggle').click();
    fixture.detectChanges();
    expect(root(el).dataset['sidebarRight']).toBe('open');
  });

  it('expand hides the center column and collapse restores it', () => {
    const { fixture, el, shell } = create();
    shell.footerVisibility.set(true);
    btn(el, 'root-shell-sidebar-right-expand').click();
    fixture.detectChanges();
    expect(shell.sidebarRightExpanded()).toBe(true);
    expect(root(el).dataset['sidebarRightExpanded']).toBe('true');
    for (const id of CENTER) expect(q(el, id)!.dataset['visibility'], id).toBe('hidden');
    expect(root(el).dataset['sidebarLeft']).toBe('open');
    btn(el, 'root-shell-sidebar-right-expand').click();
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
      expect(root(el).dataset['sidebarRightExpanded']).toBe('false');
      press(document.body);
      fixture.detectChanges();
      expect(root(el).dataset['sidebarRightExpanded']).toBe('true');
    } finally {
      input.remove();
    }
  });

  it('toggles the color scheme from the header theme button', () => {
    const { fixture, el } = create();
    const toggle = btn(el, 'root-shell-theme-toggle');
    expect(q(el, 'root-shell-header')!.contains(toggle)).toBe(true);
    const initial = document.documentElement.classList.contains('dcf-palette-dark');
    expect(toggle.getAttribute('aria-pressed')).toBe(String(initial));
    toggle.click();
    fixture.detectChanges();
    expect(document.documentElement.classList.contains('dcf-palette-dark')).toBe(!initial);
    expect(btn(el, 'root-shell-theme-toggle').getAttribute('aria-pressed')).toBe(String(!initial));
    btn(el, 'root-shell-theme-toggle').click();
    fixture.detectChanges();
    expect(document.documentElement.classList.contains('dcf-palette-dark')).toBe(initial);
  });

  it('re-docks sidebarRight through its position model', () => {
    const { fixture, el, shell } = create();
    const width = `${shell.sidebarRightWidth()}px`;
    shell.sidebarRightPosition.set('left');
    fixture.detectChanges();
    expect(grid(el).style.getPropertyValue('--rs-dock-left')).toBe(width);
    expect(root(el).style.getPropertyValue('--rs-dock-right')).toBe('0px');
    shell.sidebarRightPosition.set('bottom');
    fixture.detectChanges();
    expect(grid(el).style.getPropertyValue('--rs-dock-bottom')).toBe(`${shell.sidebarRightHeight()}px`);
    expect(q(el, 'root-shell-sidebar-right')!.dataset['position']).toBe('bottom');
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
    const { fixture, el, shell } = create();
    const pane = el.querySelector('ion-split-pane')!;
    const menu = pane.querySelector('ngx-decaf-imenu')!;
    expect(menu.parentElement).toBe(pane);
    expect(root(el).id).toBe(pane.getAttribute('contentid') ?? root(el).id);
    expect(root(el).parentElement).toBe(pane);
    shell.sidebarLeftFixed.set(false);
    shell.sidebarLeftCollapsed.set(true);
    fixture.detectChanges();
    expect(root(el).dataset['sidebarLeftRail']).toBe('true');
    shell.sidebarLeftFixed.set(true);
    shell.sidebarLeftCollapsed.set(false);
    fixture.detectChanges();
    expect(root(el).dataset['sidebarLeftRail']).toBe('false');
  });

  it('hides regions through the shell visibility models', () => {
    const { fixture, el, shell } = create();
    shell.sidebarLeftVisibility.set(false);
    shell.footerVisibility.set(false);
    fixture.detectChanges();
    expect(root(el).dataset['sidebarLeft']).toBe('closed');
    expect(root(el).dataset['footer']).toBe('closed');
    expect(el.querySelector('ngx-decaf-imenu')).toBeNull();
    expect(grid(el).style.getPropertyValue('--rs-footer')).toBe('0px');
  });

  it('rehydrates the persisted layout', () => {
    const stored = defaultShellLayout();
    stored.sidebarRight.position = 'top';
    stored.footer.visibility = true;
    stored.sidebarLeft.fixed = false;
    stored.sidebarLeft.collapsed = true;
    localStorage.setItem(SHELL_LAYOUT_PERSIST_NAME, JSON.stringify(stored));
    const { shell } = create();
    expect(shell.sidebarLeftFixed()).toBe(false);
    expect(shell.sidebarLeftCollapsed()).toBe(true);
    expect(shell.sidebarRightPosition()).toBe('top');
    expect(shell.footerVisibility()).toBe(true);
  });

  it('normalizes an older snapshot without the sidebar rail state', () => {
    const older: Record<string, unknown> = { ...defaultShellLayout(), sidebarLeft: { visibility: true } };
    const layout = normalizeShellLayout(older);
    expect(layout.sidebarLeft).toEqual({ visibility: true, collapsed: false, fixed: true });
    expect(normalizeShellLayout({ sidebarLeft: { fixed: true, collapsed: true } }).sidebarLeft.collapsed).toBe(false);
  });

  it('writes layout changes back to the store after the debounce', () => {
    vi.useFakeTimers();
    const { fixture, shell } = create();
    shell.sidebarLeftFixed.set(false);
    shell.sidebarLeftCollapsed.set(true);
    fixture.detectChanges();
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME) ?? 'null')?.sidebarLeft?.collapsed).not.toBe(true);
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem(SHELL_LAYOUT_PERSIST_NAME)!).sidebarLeft.collapsed).toBe(true);
  });
});
