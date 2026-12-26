import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ShellFooterComponent } from './footer.component';
import { shellFooterTheme } from './theme';

function create() {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(ShellFooterComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const region = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="root-shell-footer"]')!;
const handle = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="shell-resize-handle"]');
// jsdom has no PointerEvent: a MouseEvent with a pointerId stands in.
const pointer = (type: string, at: number) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientY: at }), { pointerId: 1 });

describe('ShellFooterComponent', () => {
  it('renders the visible class set and hides through visibility or availability', () => {
    const { fixture, el } = create();
    for (const token of shellFooterTheme.visible.split(' ')) expect(region(el).classList.contains(token), token).toBe(true);
    fixture.componentInstance.visibility.set(false);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellFooterTheme.hidden);
    fixture.componentInstance.visibility.set(true);
    fixture.componentRef.setInput('available', false);
    fixture.detectChanges();
    expect(region(el).dataset['visibility']).toBe('hidden');
  });

  it('asks to be closed by its button, offered only while shown', () => {
    const { fixture, el } = create();
    let asked = 0;
    fixture.componentInstance.closed.subscribe(() => asked++);
    const close = () => el.querySelector<HTMLButtonElement>('[data-testid="root-shell-footer-close"] button');
    expect(close()!.getAttribute('aria-label')).toBe('shell.closeFooter');
    close()!.click();
    expect(asked).toBe(1);
    fixture.componentInstance.visibility.set(false);
    fixture.detectChanges();
    expect(close()).toBeNull();
  });

  it('renders the separator only while resizable', () => {
    const { fixture, el } = create();
    const sep = handle(el)!;
    expect(sep.getAttribute('role')).toBe('separator');
    expect(sep.getAttribute('aria-valuenow')).toBe('36');
    fixture.componentInstance.resizable.set(false);
    fixture.detectChanges();
    expect(handle(el)).toBeNull();
  });

  it('resizes by keyboard within the bounds', () => {
    const { fixture, el } = create();
    handle(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.height()).toBe(36 + 16);
    handle(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.height()).toBe(400);
    handle(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(fixture.componentInstance.height()).toBe(28);
  });

  it('resizes by pointer drag, clamped to maxHeight', () => {
    const { fixture, el } = create();
    fixture.componentRef.setInput('maxHeight', 36 + 50);
    fixture.detectChanges();
    const sep = handle(el)!;
    sep.dispatchEvent(pointer('pointerdown', 500));
    sep.dispatchEvent(pointer('pointermove', 500 + -1 * 30));
    expect(fixture.componentInstance.height()).toBe(36 + 30);
    sep.dispatchEvent(pointer('pointermove', 500 + -1 * 300));
    sep.dispatchEvent(pointer('pointerup', 500 + -1 * 300));
    expect(fixture.componentInstance.height()).toBe(36 + 50);
  });
});
