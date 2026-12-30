import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ShellRightComponent } from './right.component';
import { shellRightTheme } from './theme';
import { classSet } from '../shell-spec-helpers';

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] }));

function create() {
  const fixture = TestBed.createComponent(ShellRightComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance };
}

const region = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="root-shell-right"]')!;
const handle = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="shell-resize-handle"]');
// jsdom has no PointerEvent: a MouseEvent with a pointerId stands in.
const pointer = (type: string, x: number, y: number) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), { pointerId: 1 });

describe('ShellRightComponent', () => {
  it('renders the class set of each docked position and its resize edge', () => {
    const { fixture, el, cmp } = create();
    const edges = { right: 'start', left: 'end', top: 'bottom', bottom: 'top' } as const;
    for (const dock of ['right', 'left', 'top', 'bottom'] as const) {
      cmp.position.set(dock);
      fixture.detectChanges();
      expect(classSet(region(el).className), dock).toEqual(classSet(shellRightTheme.dock[dock]));
      expect(handle(el)?.dataset['edge'], dock).toBe(edges[dock]);
    }
  });

  it('hides through visibility and availability, and shows the drawer at narrow widths', () => {
    const { fixture, el, cmp } = create();
    cmp.visibility.set(false);
    fixture.detectChanges();
    // Docked and not narrow: keeps its dock class set until the column shrinks, then drops out.
    expect(classSet(region(el).className)).toEqual(classSet(`${shellRightTheme.dock.right} ${shellRightTheme.hidden}`));
    fixture.componentRef.setInput('narrow', true);
    fixture.componentRef.setInput('drawerOpen', true);
    fixture.detectChanges();
    expect(classSet(region(el).className)).toEqual(classSet(shellRightTheme.drawer));
    fixture.componentRef.setInput('available', false);
    fixture.detectChanges();
    expect(classSet(region(el).className)).toEqual(classSet(shellRightTheme.hidden));
  });

  it('expands and collapses with its expand button; resize is off while expanded', () => {
    const { fixture, el, cmp } = create();
    const expand = () => el.querySelector<HTMLButtonElement>('[data-testid="root-shell-right-expand"] button')!;
    expect(expand().getAttribute('aria-label')).toBe('Expand');
    expand().click();
    fixture.detectChanges();
    expect(cmp.expanded()).toBe(true);
    expect(classSet(region(el).className)).toEqual(classSet(shellRightTheme.expanded));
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
    expect(classSet(region(el).className)).toEqual(classSet(shellRightTheme.floating));
    expect(region(el).style.left).toBe('100px');
    const bar = el.querySelector<HTMLElement>('[data-testid="root-shell-right-bar"]')!;
    bar.dispatchEvent(pointer('pointerdown', 150, 110));
    bar.dispatchEvent(pointer('pointermove', 200, 160));
    bar.dispatchEvent(pointer('pointerup', 200, 160));
    expect(cmp.floatingPosition()).toEqual({ x: 150, y: 150 });
    bar.dispatchEvent(pointer('pointerdown', 150, 150));
    bar.dispatchEvent(pointer('pointermove', -5000, -5000));
    bar.dispatchEvent(pointer('pointerup', -5000, -5000));
    expect(cmp.floatingPosition()).toEqual({ x: 0, y: 0 });
    fixture.detectChanges();
    const grip = el.querySelector<HTMLElement>('[data-testid="root-shell-right-grip"]')!;
    grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(cmp.floatingPosition()).toEqual({ x: 16, y: 16 });
    expect(el.querySelector('[data-testid="root-shell-right-expand"]')).toBeNull();
  });

  it('resizes the floating window by its edges and corner, clamped to the minimum and the viewport', () => {
    const { fixture, el, cmp } = create();
    cmp.position.set('floating');
    cmp.floatingPosition.set({ x: 0, y: 0 });
    cmp.floatingWidth.set(300);
    cmp.floatingHeight.set(200);
    fixture.detectChanges();
    const handles = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="shell-resize-handle"]'));
    expect(handles().map((h) => h.dataset['edge'])).toEqual(['end', 'bottom', 'corner']);
    const byEdge = (edge: string) => handles().find((h) => h.dataset['edge'] === edge)!;
    const key = (h: HTMLElement, k: string) => h.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    key(byEdge('end'), 'ArrowRight');
    key(byEdge('bottom'), 'ArrowDown');
    expect(cmp.floatingWidth()).toBe(316);
    expect(cmp.floatingHeight()).toBe(216);
    expect([cmp.width(), cmp.height()]).toEqual([320, 260]);
    fixture.detectChanges();
    const corner = byEdge('corner');
    corner.dispatchEvent(pointer('pointerdown', 300, 200));
    corner.dispatchEvent(pointer('pointermove', 340, 230));
    corner.dispatchEvent(pointer('pointerup', 340, 230));
    expect(cmp.floatingWidth()).toBe(356);
    expect(cmp.floatingHeight()).toBe(246);
    key(byEdge('corner'), 'Home');
    expect(cmp.floatingWidth()).toBe(300);
    key(byEdge('end'), 'End');
    expect(cmp.floatingWidth()).toBe(innerWidth);
    cmp.resizable.set(false);
    fixture.detectChanges();
    expect(handles().length).toBe(0);
  });

  it('clamps a floating window larger than the viewport without touching the docked size', () => {
    const win = Object.getOwnPropertyDescriptors(window);
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
      const { fixture, cmp } = create();
      cmp.position.set('floating');
      cmp.floatingWidth.set(5000);
      cmp.floatingHeight.set(5000);
      cmp.floatingPosition.set({ x: 100, y: 100 });
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
      expect(cmp.floatingWidth()).toBe(1024);
      expect(cmp.floatingHeight()).toBe(768);
      expect(cmp.floatingPosition()).toEqual({ x: 0, y: 0 });
      expect([cmp.width(), cmp.height()]).toEqual([320, 260]);
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 480 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 360 });
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      TestBed.tick();
      fixture.detectChanges();
      expect([cmp.floatingWidth(), cmp.floatingHeight()]).toEqual([480, 360]);
      expect([cmp.width(), cmp.height()]).toEqual([320, 260]);
    } finally {
      if (win.innerWidth) Object.defineProperty(window, 'innerWidth', win.innerWidth);
      if (win.innerHeight) Object.defineProperty(window, 'innerHeight', win.innerHeight);
    }
  });
});
