/**
 * @module harness-chat/ui/components/mic-button/mic-button.component.spec
 * @summary The microphone of {@link DcfHarnessChatMicButtonComponent}, disabled and enabled.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatMicButtonComponent } from './mic-button.component';

describe('DcfHarnessChatMicButtonComponent', () => {
  async function mount(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', JSON.parse(readFileSync(join(process.cwd(), 'src/assets/i18n/en.json'), 'utf8')));
    translate.use('en');
    const fixture = TestBed.createComponent(DcfHarnessChatMicButtonComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const toggle = vi.fn();
    fixture.componentInstance.toggleEvent.subscribe(toggle);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const button = () => root.querySelector('button')!;
    const tooltipHost = () => root.querySelector('.dcf-tooltip-parent')!;
    const tooltip = () => {
      tooltipHost().dispatchEvent(new MouseEvent('mouseenter'));
      return root.querySelector('.dcf-tooltip')!.textContent!.trim();
    };
    return { fixture, button, tooltip, toggle };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
  });

  it('C52 stays focusable and silent while disabled, its default', async () => {
    const { fixture, button, toggle } = await mount();
    await vi.waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('true'));
    expect(button().disabled).toBe(false);
    document.body.appendChild(fixture.nativeElement);
    button().focus();
    expect(document.activeElement).toBe(button());
    button().click();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('C53 toggles once for each click, reflects recording and takes the label', async () => {
    const { fixture, button, tooltip, toggle } = await mount({ disabled: false, label: 'Stop dictation' });
    expect(button().hasAttribute('aria-disabled')).toBe(false);
    button().click();
    expect(toggle).toHaveBeenCalledTimes(1);
    button().click();
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(button().getAttribute('aria-label')).toBe('Stop dictation');
    expect(tooltip()).toBe('Stop dictation');
    // Said once: the balloon is hidden from assistive technology and describes nothing.
    expect(fixture.nativeElement.querySelector('.dcf-tooltip-parent .dcf-tooltip').getAttribute('aria-hidden')).toBe('true');
    expect(fixture.nativeElement.querySelector('[aria-describedby]')).toBeNull();
    expect(button().getAttribute('aria-pressed')).toBe('false');
    fixture.componentRef.setInput('recording', true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(button().getAttribute('aria-pressed')).toBe('true'));
  });
});
