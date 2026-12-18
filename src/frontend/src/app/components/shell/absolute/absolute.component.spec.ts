import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ShellAbsoluteComponent } from './absolute.component';
import { shellAbsoluteTheme } from './theme';

function create() {
  const fixture = TestBed.createComponent(ShellAbsoluteComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const region = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-testid="root-shell-absolute"]')!;

describe('ShellAbsoluteComponent', () => {
  it('renders the visible class set by default', () => {
    const { el } = create();
    for (const token of shellAbsoluteTheme.visible.split(' ')) expect(region(el).classList.contains(token), token).toBe(true);
  });

  it('hides through the visibility model and through layoutHidden', () => {
    const { fixture, el } = create();
    fixture.componentInstance.visibility.set(false);
    fixture.detectChanges();
    expect(region(el).className).toBe(shellAbsoluteTheme.hidden);
    fixture.componentInstance.visibility.set(true);
    fixture.componentRef.setInput('layoutHidden', true);
    fixture.detectChanges();
    expect(region(el).dataset['visibility']).toBe('hidden');
  });
});
