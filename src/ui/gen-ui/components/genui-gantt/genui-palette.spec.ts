import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideGenui } from '../../../../../plugins/gen-ui/src/ui/helpers/genui.config';
import { GenuiGanttComponent } from './genui-gantt.component';

/**
 * Contract of the dark palette of the Gantt stylesheet (BUG-10-12-2026-01): it carries the dark
 * `--decaf-*` vocabulary under `.dcf-palette-dark`, so the renderer is dark with no global
 * stylesheet.
 */
const DARK_TOKENS = [
  '--decaf-surface-color',
  '--decaf-surface-alt',
  '--decaf-border-color',
  '--decaf-text-color',
  '--decaf-muted-color',
  '--decaf-accent-color',
  '--decaf-on-accent-color',
  '--decaf-hover-color',
  '--decaf-tint-color',
  '--decaf-muted-strong-color',
  '--decaf-device-switch-active',
  '--decaf-device-switch-active-ink',
];

const COMPONENTS: Array<[string, Type<unknown>]> = [['GenuiGanttComponent', GenuiGanttComponent]];

function compiledStyles(component: Type<unknown>): string {
  const def = (component as unknown as { ɵcmp?: { styles?: string[] } }).ɵcmp;
  return (def?.styles ?? []).join('\n');
}

describe('gen-ui dark palette', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dcf-palette-dark');
  });

  it.each(COMPONENTS)('%s stylesheet defines every dark token under .dcf-palette-dark', (_name, component) => {
    const css = compiledStyles(component);
    const darkRule = css.match(/\.dcf-palette-dark[^{]*\{([^}]*)\}/);
    expect(darkRule, `${_name} has no .dcf-palette-dark rule`).not.toBeNull();
    for (const token of DARK_TOKENS) {
      expect(darkRule![1], `${_name} misses ${token}`).toContain(`${token}:`);
    }
  });

  it('the light palette defines no --decaf-* token, so the light fallbacks stay in charge', () => {
    for (const [name, component] of COMPONENTS) {
      const withoutDark = compiledStyles(component).replace(/[^{}]*\.dcf-palette-dark[^{]*\{[^}]*\}/g, '');
      expect(withoutDark, `${name} defines a --decaf-* token outside the dark rule`).not.toMatch(/--decaf-[a-z-]+\s*:/);
    }
  });

  it('a renderer host resolves the dark surface only when <html> carries dcf-palette-dark', async () => {
    TestBed.configureTestingModule({
      imports: [GenuiGanttComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideGenui({ autoRelay: false })],
    });
    const fixture = TestBed.createComponent(GenuiGanttComponent);
    fixture.componentRef.setInput('node', { type: 'gantt', rows: [] });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(getComputedStyle(host).getPropertyValue('--decaf-surface-color').trim()).toBe('');

    document.documentElement.classList.add('dcf-palette-dark');
    expect(getComputedStyle(host).getPropertyValue('--decaf-surface-color').trim()).toBe('var(--dcf-color-gray-8)');
    fixture.destroy();
  });
});
