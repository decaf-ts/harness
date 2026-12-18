import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ShellSidebarRightComponent } from './sidebar-right.component';
import { shellSidebarRightTheme } from './theme';

function create() {
  const fixture = TestBed.createComponent(ShellSidebarRightComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance };
}

const region = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="root-shell-sidebar-right"]')!;
const handle = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="shell-resize-handle"]');
// jsdom has no PointerEvent: a MouseEvent with a pointerId stands in.
const pointer = (type: string, x: number, y: number) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), { pointerId: 1 });

describe('ShellSidebarRightComponent', () => {
  it('renders the class set of each docked position and its resize edge', () => {
    const { fixture, el, cmp } = create();
    const edges = { right: 'start', left: 'end', top: 'bottom', bottom: 'top' } as const;
    for (const dock of ['right', 'left', 'top', 'bottom'] as const) {
      cmp.position.set(dock);
      fixture.detectChanges();
      expect(region(el).className, dock).toBe(shellSidebarRightTheme.dock[dock]);
      expect(handle(el)?.dataset['edge'], dock).toBe(edges[dock]);
    }
  });

  it('hides through visibility and availability, and shows the drawer at narrow widths', () => {
    const { fixture, el, cmp } = create();
    cmp.visibility.set(false);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellSidebarRightTheme.hidden);
    fixture.componentRef.setInput('narrow', true);
    fixture.componentRef.setInput('drawerOpen', true);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellSidebarRightTheme.drawer);
    fixture.componentRef.setInput('available', false);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellSidebarRightTheme.hidden);
  });

  it('expands and collapses with its expand button; resize is off while expanded', () => {
    const { fixture, el, cmp } = create();
    const expand = () => el.querySelector<HTMLButtonElement>('[data-testid="root-shell-sidebar-right-expand"] button')!;
    expect(expand().getAttribute('aria-label')).toBe('Expand');
    expand().click();
    fixture.detectChanges();
    expect(cmp.expanded()).toBe(true);
    expect(region(el).className).toBe(shellSidebarRightTheme.expanded);
    expect(handle(el)).toBeNull();
    expect(expand().getAttribute('aria-label')).toBe('Collapse');
    expand().click();
    fixture.detectChanges();
    expect(cmp.expanded()).toBe(false);
  });

  it('resizes width by keyboard when docked right', () => {
    const { fixture, el, cmp } = create();
    handle(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(cmp.width()).toBe(336);
  });

  it('floats: drags by the bar and moves by keyboard on the grip, clamped to the viewport', () => {
    const { fixture, el, cmp } = create();
    cmp.position.set('floating');
    cmp.floatingPosition.set({ x: 100, y: 100 });
    fixture.detectChanges();
    expect(region(el).className).toBe(shellSidebarRightTheme.floating);
    expect(region(el).style.left).toBe('100px');
    const bar = el.querySelector<HTMLElement>('[data-testid="root-shell-sidebar-right-bar"]')!;
    bar.dispatchEvent(pointer('pointerdown', 150, 110));
    bar.dispatchEvent(pointer('pointermove', 200, 160));
    bar.dispatchEvent(pointer('pointerup', 200, 160));
    expect(cmp.floatingPosition()).toEqual({ x: 150, y: 150 });
    bar.dispatchEvent(pointer('pointerdown', 150, 150));
    bar.dispatchEvent(pointer('pointermove', -5000, -5000));
    bar.dispatchEvent(pointer('pointerup', -5000, -5000));
    expect(cmp.floatingPosition()).toEqual({ x: 0, y: 0 });
    fixture.detectChanges();
    const grip = el.querySelector<HTMLElement>('[data-testid="root-shell-sidebar-right-grip"]')!;
    grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(cmp.floatingPosition()).toEqual({ x: 16, y: 16 });
    expect(el.querySelector('[data-testid="root-shell-sidebar-right-expand"]')).toBeNull();
  });

  it('resizes the floating window by its edges and corner, clamped to the minimum and the viewport', () => {
    const { fixture, el, cmp } = create();
    cmp.position.set('floating');
    cmp.floatingPosition.set({ x: 0, y: 0 });
    cmp.width.set(300);
    cmp.height.set(200);
    fixture.detectChanges();
    const handles = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="shell-resize-handle"]'));
    expect(handles().map((h) => h.dataset['edge'])).toEqual(['end', 'bottom', 'corner']);
    const byEdge = (edge: string) => handles().find((h) => h.dataset['edge'] === edge)!;
    const key = (h: HTMLElement, k: string) => h.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    key(byEdge('end'), 'ArrowRight');
    key(byEdge('bottom'), 'ArrowDown');
    expect(cmp.width()).toBe(316);
    expect(cmp.height()).toBe(216);
    fixture.detectChanges();
    const corner = byEdge('corner');
    corner.dispatchEvent(pointer('pointerdown', 300, 200));
    corner.dispatchEvent(pointer('pointermove', 340, 230));
    corner.dispatchEvent(pointer('pointerup', 340, 230));
    expect(cmp.width()).toBe(356);
    expect(cmp.height()).toBe(246);
    key(byEdge('corner'), 'Home');
    expect(cmp.width()).toBe(200);
    key(byEdge('end'), 'End');
    expect(cmp.width()).toBe(innerWidth);
    cmp.resizable.set(false);
    fixture.detectChanges();
    expect(handles().length).toBe(0);
  });
});
