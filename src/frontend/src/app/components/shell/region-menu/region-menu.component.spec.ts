import { signal } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HARNESS_SHORTCUTS } from '@decaf-ts/harness-core/ui/common';
import { ShellRegionMenuComponent } from './region-menu.component';

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] }));

function create() {
  const fixture = TestBed.createComponent(ShellRegionMenuComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance };
}

const trigger = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('[data-testid="shell-region-menu-trigger"] button')!;
const item = (el: HTMLElement, id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`)!;

function open(fixture: ReturnType<typeof create>['fixture'], el: HTMLElement) {
  trigger(el).focus();
  trigger(el).click();
  fixture.detectChanges();
}

describe('ShellRegionMenuComponent', () => {
  it('opens a named menu with the position, expand and detach entries', () => {
    const { fixture, el } = create();
    expect(el.querySelector('[role="menu"]')).toBeNull();
    open(fixture, el);
    const menu = el.querySelector('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Panel options');
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true');
    expect(menu.querySelectorAll('[role="menuitem"]').length).toBe(6);
    expect(item(el, 'shell-region-menu-expand').textContent).toContain('Ctrl+Shift+]');
  });

  it('moves to a position and closes', () => {
    const { fixture, el, cmp } = create();
    open(fixture, el);
    item(el, 'shell-region-menu-position-top').click();
    fixture.detectChanges();
    expect(cmp.position()).toBe('top');
    expect(cmp.lastDocked()).toBe('top');
    expect(el.querySelector('[role="menu"]')).toBeNull();
  });

  it('toggles expand, and detaches to floating then docks back', () => {
    const { fixture, el, cmp } = create();
    open(fixture, el);
    item(el, 'shell-region-menu-expand').click();
    expect(cmp.expanded()).toBe(true);
    open(fixture, el);
    item(el, 'shell-region-menu-detach').click();
    fixture.detectChanges();
    expect(cmp.position()).toBe('floating');
    expect(cmp.expanded()).toBe(false);
    open(fixture, el);
    expect(item(el, 'shell-region-menu-detach').textContent).toContain('Dock panel');
    expect(item(el, 'shell-region-menu-expand').disabled).toBe(false);
    fixture.componentRef.setInput('canExpand', false);
    fixture.detectChanges();
    expect(item(el, 'shell-region-menu-expand').disabled).toBe(true);
    item(el, 'shell-region-menu-detach').click();
    expect(cmp.position()).toBe('right');
  });

  it('shows the expand hint from the shortcut registry and follows a changed key', () => {
    const rows = signal([{ id: 'app.expandPanel', keys: ['Ctrl', '+', 'Shift', '+', ']'] }]);
    TestBed.overrideProvider(HARNESS_SHORTCUTS, {
      useValue: {
        rows,
        keysOf: (id: string) => rows().find((row) => row.id === id)?.keys ?? [],
      },
    });
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const { fixture, el } = create();
    open(fixture, el);
    expect(item(el, 'shell-region-menu-expand').textContent).toContain('Ctrl+Shift+]');
    rows.set([{ id: 'app.expandPanel', keys: ['Ctrl', '+', 'Shift', '+', 'K'] }]);
    fixture.detectChanges();
    expect(item(el, 'shell-region-menu-expand').textContent).toContain('Ctrl+Shift+K');
  });

  it('closes on Escape and returns focus to the trigger', () => {
    const { fixture, el } = create();
    document.body.appendChild(el);
    try {
      open(fixture, el);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(el.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger(el));
    } finally {
      el.remove();
    }
  });
});
