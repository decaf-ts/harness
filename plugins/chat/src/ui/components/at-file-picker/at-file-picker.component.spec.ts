/**
 * @module harness-chat/ui/components/at-file-picker/at-file-picker.component.spec
 * @summary The picker of {@link DcfHarnessChatAtFilePickerComponent}: its active row, its terminal
 * events and its states.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatAtFilePickerComponent, type HarnessAtFileCandidate } from './at-file-picker.component';

const CANDIDATES: HarnessAtFileCandidate[] = [
  { relative: 'src', kind: 'dir', name: 'src' },
  { relative: 'a.ts', kind: 'file', name: 'a.ts' },
  { relative: 'b.ts', kind: 'file', name: 'b.ts' },
];

describe('DcfHarnessChatAtFilePickerComponent', () => {
  function mount(inputs: Record<string, unknown> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', JSON.parse(readFileSync(join(process.cwd(), 'src/assets/i18n/en.json'), 'utf8')));
    translate.use('en');
    const fixture = TestBed.createComponent(DcfHarnessChatAtFilePickerComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const find = (testid: string) => root.querySelector<HTMLElement>(`[data-testid="harness-at-file-picker-${testid}"]`);
    const rows = () => Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'));
    const events = { pick: vi.fn(), navigate: vi.fn(), dismiss: vi.fn() };
    fixture.componentInstance.pick.subscribe(events.pick);
    fixture.componentInstance.navigate.subscribe(events.navigate);
    fixture.componentInstance.dismiss.subscribe(events.dismiss);
    return { fixture, root, find, rows, ...events };
  }

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
  });

  it('C46 keeps the active row inside the list', () => {
    const { root, rows } = mount({ candidates: CANDIDATES, activeIndex: 9 });
    expect(rows().map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(root.querySelector('[role="listbox"]')!.getAttribute('aria-activedescendant')).toBe(rows()[2].id);

    const none = mount({ candidates: [], activeIndex: 9 });
    expect(none.rows()).toHaveLength(0);
    expect(none.root.querySelector('[aria-activedescendant]')).toBeNull();
  });

  it('C47 emits one terminal event after the leave, and navigates folders only', () => {
    vi.useFakeTimers();
    const clicked = mount({ candidates: CANDIDATES });
    const [first, second] = clicked.rows();
    second.click();
    first.click();
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(99);
    expect(clicked.pick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(clicked.pick).toHaveBeenCalledTimes(1);
    expect(clicked.pick).toHaveBeenCalledWith(CANDIDATES[1]);
    expect(clicked.dismiss).not.toHaveBeenCalled();

    const escaped = mount({ candidates: CANDIDATES });
    escaped.rows()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(100);
    expect(escaped.dismiss).toHaveBeenCalledTimes(1);
    expect(escaped.pick).not.toHaveBeenCalled();

    const folder = mount({ candidates: CANDIDATES, activeIndex: 0 });
    folder.fixture.componentInstance.navigateActive();
    expect(folder.navigate).toHaveBeenCalledWith(CANDIDATES[0]);
    const file = mount({ candidates: CANDIDATES, activeIndex: 1 });
    file.fixture.componentInstance.navigateActive();
    expect(file.navigate).not.toHaveBeenCalled();
  });

  it('C48 tells its states apart', () => {
    const states = (inputs: Record<string, unknown>) => {
      const { find, root } = mount(inputs);
      const shown = ['loading', 'error', 'empty', 'truncated'].filter((state) => find(state));
      return { shown, find, root };
    };
    expect(states({ loading: true }).shown).toEqual(['loading']);
    const failed = states({ error: 'index is gone' });
    expect(failed.shown).toEqual(['error']);
    expect(failed.find('error')!.getAttribute('role')).toBe('alert');
    expect(failed.find('error')!.textContent).toContain('index is gone');
    expect(states({}).shown).toEqual(['empty']);
    const cut = states({ candidates: CANDIDATES, truncated: true });
    expect(cut.shown).toEqual(['truncated']);

    const texts = [{ loading: true }, { error: 'x' }, {}, { candidates: CANDIDATES, truncated: true }].map((inputs) => {
      const { find } = mount(inputs);
      return (find('loading') ?? find('error') ?? find('empty') ?? find('truncated'))!.textContent!.trim();
    });
    expect(new Set(texts).size).toBe(4);
    expect(texts.join(' ')).not.toContain('harness.atFile');
  });
});
