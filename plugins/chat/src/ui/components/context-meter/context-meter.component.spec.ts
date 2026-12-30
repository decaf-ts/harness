import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { DcfHarnessChatContextMeterComponent } from './context-meter.component';
import { chatContextMeterTheme } from './theme';

describe('DcfHarnessChatContextMeterComponent colour', () => {
  const ring = (inputs: Record<string, unknown>): HTMLElement => {
    const fixture = TestBed.createComponent(DcfHarnessChatContextMeterComponent);
    for (const [name, value] of Object.entries({ used: 10, window: 100, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[role="progressbar"]');
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] }));

  it('uses the brand-primary token by default', () => {
    const element = ring({});
    expect(element.className).toContain(chatContextMeterTheme.normal);
    expect(element.style.color).toBe('');
  });

  it('applies the color input below the warning band only', () => {
    expect(ring({ color: 'rgb(1, 2, 3)' }).style.color).toBe('rgb(1, 2, 3)');
    expect(ring({ color: 'rgb(1, 2, 3)', used: 95 }).style.color).toBe('');
  });

  it('shows both texts in the tooltip of the library, hidden from assistive technology', () => {
    const ringElement = ring({});
    const host = ringElement.parentElement!;
    host.dispatchEvent(new MouseEvent('mouseenter'));
    const tooltip = host.querySelector('.dcf-tooltip')!;
    expect(tooltip.textContent).toBe('harness.workspace.composer.contextWindow · harness.workspace.composer.contextTokens');
    expect(tooltip.getAttribute('aria-hidden')).toBe('true');
  });
});
