/**
 * @module harness-ui/workspaces/harness-composer-reference-chip/harness-composer-reference-chip.component.spec
 * @summary The chip of {@link DcfHarnessComposerReferenceChipComponent}: its list, removal and keyboard.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { DcfHarnessComposerReferenceChipComponent } from './harness-composer-reference-chip.component';

describe('DcfHarnessComposerReferenceChipComponent', () => {
  function mount() {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessComposerReferenceChipComponent);
    fixture.componentRef.setInput('label', '2 elements');
    fixture.componentRef.setInput('rows', [
      { name: 'Save', code: 'button · #save', page: 'https://a.test/' },
      { name: 'div · .box', code: 'div · .box', page: 'https://a.test/' },
    ]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const chip = root.querySelector<HTMLButtonElement>('[data-testid="composer-reference-chip"] button')!;
    const rows = () => Array.from(root.querySelectorAll('li'));
    return { fixture, root, chip, rows };
  }

  it('lists the picks while the chip is pointed at or focused, and closes on Escape', () => {
    const { fixture, chip, rows } = mount();
    expect(chip.textContent?.trim()).toBe('2 elements');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toHaveLength(0);

    chip.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    fixture.detectChanges();
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(rows()[0].textContent).toContain('#1');
    expect(rows()[0].textContent).toContain('Save');
    expect(rows()[0].textContent).toContain('button · #save');
    expect(rows()[0].textContent).toContain('https://a.test/');

    chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
  });

  it('asks to drop one pick from the list, or the whole chip with Backspace or Delete', () => {
    const { fixture, chip, rows } = mount();
    const removeRow = vi.fn();
    const remove = vi.fn();
    fixture.componentInstance.removeRowEvent.subscribe(removeRow);
    fixture.componentInstance.removeEvent.subscribe(remove);
    chip.click();
    fixture.detectChanges();
    rows()[1].querySelector('button')!.click();
    expect(removeRow).toHaveBeenCalledWith(1);
    for (const key of ['Backspace', 'Delete']) chip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
