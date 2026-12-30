/**
 * @module harness-chat/ui/components/command-popup-select/command-popup-select.component.spec
 * @summary Popup select of the `/model` and `/permission` commands: focused
 * search, local filtering, current-value highlight and keyboard selection.
 */
import { ElementRef, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { beforeEach, describe, expect, it } from 'vitest';
import { DcfHarnessChatCommandPopupSelectComponent } from './command-popup-select.component';
import type { HarnessCommandPopupOption } from './command-popup-select.component';

const OPTIONS: HarnessCommandPopupOption[] = [
  { id: 'fast', label: 'Fast model', detail: 'mock' },
  { id: 'smart', label: 'Smart model', detail: 'mock', active: true },
  { id: 'other', label: 'Other model', detail: 'provider detail' },
];

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatCommandPopupSelectComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatCommandPopupSelectComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

function searchInput(fixture: ComponentFixture<DcfHarnessChatCommandPopupSelectComponent>): HTMLInputElement {
  return (fixture.nativeElement as HTMLElement).querySelector('ngx-decaf-input input') as HTMLInputElement;
}

function options(fixture: ComponentFixture<DcfHarnessChatCommandPopupSelectComponent>): HTMLElement[] {
  return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="option"]')) as HTMLElement[];
}

function type(fixture: ComponentFixture<DcfHarnessChatCommandPopupSelectComponent>, value: string): void {
  const input = searchInput(fixture);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
}

function keydown(fixture: ComponentFixture<DcfHarnessChatCommandPopupSelectComponent>, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  searchInput(fixture).dispatchEvent(event);
  fixture.detectChanges();
  return event;
}

describe('DcfHarnessChatCommandPopupSelectComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatCommandPopupSelectComponent, TranslateModule.forRoot()],
      providers: [
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (elementRef: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              elementRef.nativeElement.classList.toggle(className, enabled),
          },
        },
      ],
    });
  });

  it('C16 popup select filters and opens on the current value', () => {
    const fixture = mount({
      options: OPTIONS,
      title: '/model options',
      searchPlaceholder: 'Search…',
      searchLabel: 'Filter options',
      emptyLabel: 'No options',
      noResultsLabel: 'No matching options',
    });
    const input = searchInput(fixture);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-controls')).toBe(fixture.componentInstance.listId());
    expect(fixture.componentInstance.activeIndex()).toBe(1);
    expect(options(fixture)[1].getAttribute('aria-selected')).toBe('true');
    expect(options(fixture)[1].getAttribute('data-option-id')).toBe('smart');
    expect(options(fixture)[1].querySelector('[data-slot="check"]')).not.toBeNull();
    expect(input.getAttribute('aria-activedescendant')).toBe(fixture.componentInstance.optionId(1));

    type(fixture, 'oth');
    expect(options(fixture).map((option) => option.getAttribute('data-option-id'))).toEqual(['other']);
    expect(fixture.componentInstance.activeIndex()).toBe(0);

    type(fixture, 'provider');
    expect(options(fixture).map((option) => option.getAttribute('data-option-id'))).toEqual(['other']);

    type(fixture, 'zzz');
    expect(options(fixture)).toEqual([]);
    const empty = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="harness-command-popup-empty"]');
    expect(empty?.textContent).toContain('No matching options');
  });

  it('wraps the highlight with arrows and picks with Enter and Tab', () => {
    const fixture = mount({ options: OPTIONS });
    const picked: HarnessCommandPopupOption[] = [];
    let dismissed = 0;
    fixture.componentInstance.pick.subscribe((option) => picked.push(option));
    fixture.componentInstance.dismiss.subscribe(() => dismissed++);

    const down = keydown(fixture, { key: 'ArrowDown' });
    expect(down.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.activeIndex()).toBe(2);
    keydown(fixture, { key: 'ArrowDown' });
    expect(fixture.componentInstance.activeIndex()).toBe(0);
    keydown(fixture, { key: 'ArrowUp' });
    expect(fixture.componentInstance.activeIndex()).toBe(2);
    keydown(fixture, { key: 'Enter' });
    expect(picked.map((option) => option.id)).toEqual(['other']);

    keydown(fixture, { key: 'Tab' });
    expect(picked.map((option) => option.id)).toEqual(['other', 'other']);
    keydown(fixture, { key: 'Tab', shiftKey: true });
    keydown(fixture, { key: 'Escape' });
    expect(dismissed).toBe(2);
  });

  it('picks a clicked option', () => {
    const fixture = mount({ options: OPTIONS });
    const picked: HarnessCommandPopupOption[] = [];
    fixture.componentInstance.pick.subscribe((option) => picked.push(option));
    options(fixture)[0].click();
    expect(picked.map((option) => option.id)).toEqual(['fast']);
  });

  it('shows the empty-catalog line when no options were loaded', () => {
    const fixture = mount({ options: [], emptyLabel: 'No options', noResultsLabel: 'No matching options' });
    const empty = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="harness-command-popup-empty"]');
    expect(empty?.textContent).toContain('No options');
  });

  it('merges the consumer theme override over the default slots', () => {
    const fixture = mount({ options: OPTIONS, theme: { root: 'custom-popup-root' } });
    const popup = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="harness-command-popup-select"]')!;
    expect(popup.classList.contains('custom-popup-root')).toBe(true);
    expect(popup.classList.contains('[box-shadow:var(--dcf-harness-shadow-popover)]')).toBe(false);
  });
});
