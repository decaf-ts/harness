import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ShellMainComponent } from './main.component';
import { shellMainTheme } from './theme';

function create() {
  const fixture = TestBed.createComponent(ShellMainComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const region = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="root-shell-main"]')!;

describe('ShellMainComponent', () => {
  it('renders the visible class set by default', () => {
    const { el } = create();
    for (const token of shellMainTheme.visible.split(' ')) expect(region(el).classList.contains(token), token).toBe(true);
  });

  it('hides through the visibility model and through layoutHidden', () => {
    const { fixture, el } = create();
    fixture.componentInstance.visibility.set(false);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellMainTheme.hidden);
    fixture.componentInstance.visibility.set(true);
    fixture.componentRef.setInput('layoutHidden', true);
    fixture.detectChanges();
    expect(region(el).dataset['visibility']).toBe('hidden');
  });

  it('applies minWidth to the region', () => {
    const { fixture, el } = create();
    fixture.componentRef.setInput('minWidth', 420);
    fixture.detectChanges();
    expect(region(el).style.minWidth).toBe('420px');
  });
});
