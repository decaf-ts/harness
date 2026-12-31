/**
 * @module harness-chat/ui/components/reference-chip/reference-chip.component.spec
 * @summary The chip of {@link DcfHarnessChatReferenceChipComponent}: its list, removal and keyboard.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService, provideTranslateParser } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatReferenceChipComponent } from './reference-chip.component';

describe('DcfHarnessChatReferenceChipComponent', () => {
  function mount() {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideTranslateParser(I18nParser)],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      'harness.workspace.composer.reference.remove': 'Remove element {n}',
      'harness.workspace.composer.reference.removeChip': 'Remove {label}',
    });
    translate.setDefaultLang('en');
    translate.use('en');
    const fixture = TestBed.createComponent(DcfHarnessChatReferenceChipComponent);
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

  it('shows an always-visible remove button named with the chip label', () => {
    const { root } = mount();
    const remove = root.querySelector<HTMLButtonElement>('[data-testid="composer-reference-remove"] button');

    expect(remove).not.toBeNull();
    expect(remove!.classList.contains('size-6')).toBe(true);
    expect(remove!.getAttribute('aria-label')).toBe('Remove 2 elements');
    expect(root.querySelectorAll('li')).toHaveLength(0);
  });

  it('emits removeEvent from the remove button without opening the chip', () => {
    const { fixture, root } = mount();
    const remove = vi.fn();
    const open = vi.fn();
    fixture.componentInstance.removeEvent.subscribe(remove);
    fixture.componentInstance.openEvent.subscribe(open);
    const button = root.querySelector<HTMLButtonElement>('[data-testid="composer-reference-remove"] button')!;

    button.focus();
    fixture.detectChanges();
    expect(root.querySelectorAll('li')).toHaveLength(0);
    button.click();
    fixture.detectChanges();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    expect(root.querySelectorAll('li')).toHaveLength(0);
  });

  it('keeps a long label inside the pill and carries the full label in the tooltip and remove name', () => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideTranslateParser(I18nParser)],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { 'harness.workspace.composer.reference.removeChip': 'Remove {label}' });
    translate.use('en');
    const fixture = TestBed.createComponent(DcfHarnessChatReferenceChipComponent);
    fixture.componentRef.setInput('label', 'very-long-file-name-that-pushes-the-remove-button.ts');
    fixture.componentRef.setInput('fullLabel', 'src/deep/folder/very-long-file-name-that-pushes-the-remove-button.ts');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const chip = root.querySelector('[data-testid="composer-reference-chip"] button')!;
    const remove = root.querySelector('[data-testid="composer-reference-remove"] button')!;
    const label = [...chip.querySelectorAll('span')].find((node) => node.textContent?.includes('very-long'))!;
    expect(chip.className).toContain('max-w-full');
    expect(chip.className).toContain('min-w-0');
    expect(chip.closest('ngx-decaf-button')!.className).toContain('min-w-0');
    expect(chip.closest('ngx-decaf-button')!.className).toContain('[&>div]:min-w-0');
    expect(label.className).toContain('min-w-0');
    expect(label.className).toContain('truncate');
    expect(label.getAttribute('title')).toBe('src/deep/folder/very-long-file-name-that-pushes-the-remove-button.ts');
    expect(chip.getAttribute('aria-label')).toBe('src/deep/folder/very-long-file-name-that-pushes-the-remove-button.ts');
    const removeHost = root.querySelector('[data-testid="composer-reference-remove"]')!;
    expect(removeHost.hasAttribute('title')).toBe(false);
    expect(removeHost.classList.contains('dcf-tooltip-parent')).toBe(true);
    removeHost.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(removeHost.querySelector('.dcf-tooltip')?.textContent).toContain('src/deep/folder/very-long-file-name-that-pushes-the-remove-button.ts');
    removeHost.dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();
    expect(remove.getAttribute('aria-label')).toContain('src/deep/folder/very-long-file-name-that-pushes-the-remove-button.ts');
    expect(remove.className).toContain('focus-visible:outline-solid');
    fixture.destroy();
  });
});
