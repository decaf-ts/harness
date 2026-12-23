/**
 * @module harness-chat/ui/components/rewind-dialog/rewind-dialog.component.spec
 * @summary The question before a rewind: its texts in both languages, the quote, the first focus, the buttons and
 * every theme slot.
 */
import { isSignal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DcfButtonComponent } from '@decaf-ts/for-angular';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en, pt } from '../../../../../../src/ui/harness/testing/catalogs';
import { DcfHarnessChatRewindDialogComponent } from './rewind-dialog.component';
import { chatRewindDialogTheme } from './theme';

type Fixture = ComponentFixture<DcfHarnessChatRewindDialogComponent>;

describe('DcfHarnessChatRewindDialogComponent', () => {
  let fixture: Fixture;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatRewindDialogComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('pt', pt);
    translate.use('en');
  });

  afterEach(() => fixture.nativeElement.remove());

  async function mount(inputs: Record<string, unknown> = {}): Promise<HTMLElement> {
    fixture = TestBed.createComponent(DcfHarnessChatRewindDialogComponent);
    // Focus needs a connected element.
    document.body.appendChild(fixture.nativeElement);
    for (const [key, value] of Object.entries({ open: true, reply: 'done', ...inputs })) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement;
  }
  const text = (root: HTMLElement) => root.textContent!.replace(/\s+/g, ' ');
  const get = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-testid="rewind-dialog-${id}"]`);
  const kitButton = (id: string): DcfButtonComponent =>
    fixture.debugElement.query(By.css(`[data-testid="rewind-dialog-${id}"]`)).componentInstance;

  it('is a harness modal, drawn only while open', async () => {
    const root = await mount();
    const dialog = root.querySelector('ngx-decaf-harness-modal [role="dialog"]')!;
    expect(dialog.getAttribute('aria-label')).toBe('Roll back to this reply?');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(['en', 'pt'])('names what happens, with no missing text: %s', async (language) => {
    TestBed.inject(TranslateService).use(language);
    const root = await mount();
    expect(root.querySelectorAll('li')).toHaveLength(4);
    expect(text(root)).not.toContain('rewind.confirm');
  });

  it('says what is kept, the new session, the archived one and the files', async () => {
    const shown = text(await mount());
    expect(shown).toContain('Everything after it is left out.');
    expect(shown).toContain('Kept: Everything saved up to this reply. If the reply was stopped, the part that was not saved is lost');
    expect(shown).toContain('Opens in the place of this one');
    expect(shown).toContain('Archived and still readable. Its side panel tabs close and what they run ends');
    expect(shown).toContain('Changes already made to files stay as they are');
    expect(shown).toContain('Chosen reply');
  });

  it('quotes the start of the reply as text', async () => {
    const root = await mount({ reply: '<img src=x onerror="a()">\n  & more' });
    expect(root.querySelector('img')).toBeNull();
    expect(get(root, 'reply')!.textContent).toBe('<img src=x onerror="a()"> & more');
    fixture.componentRef.setInput('reply', 'a'.repeat(300));
    fixture.detectChanges();
    expect(get(root, 'reply')!.textContent).toBe(`${'a'.repeat(200)}…`);
    fixture.componentRef.setInput('reply', ' ');
    fixture.detectChanges();
    expect(get(root, 'reply')).toBeNull();
    expect(text(root)).not.toContain('Chosen reply');
  });

  it('focuses Cancel and ends with the destructive button, named by the action', async () => {
    const root = await mount();
    expect(document.activeElement).toBe(get(root, 'cancel')!.querySelector('button'));
    const names = [...root.querySelectorAll('[data-testid="modal-footer"] button')].map((button) => button.textContent!.trim());
    expect(names).toEqual(['Cancel', 'Roll back and continue']);
    expect(kitButton('confirm').color()).toBe('danger');
    expect(kitButton('cancel').color()).not.toBe('danger');
    for (const id of ['cancel', 'confirm']) {
      // The default control height of the library, with no class of ours on the button.
      expect(kitButton(id).size()).toBe('default');
      expect(kitButton(id).className()).toBe('');
    }
  });

  it('emits the answer, and nothing while busy', async () => {
    const root = await mount();
    const confirmed = vi.fn();
    fixture.componentInstance.confirmEvent.subscribe(confirmed);
    const confirm = () => get(root, 'confirm')!.querySelector('button')!;
    confirm().click();
    expect(confirmed).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    confirm().click();
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect([confirm().disabled, get(root, 'cancel')!.querySelector('button')!.disabled]).toEqual([true, true]);
  });

  it.each<[string, (root: HTMLElement) => void]>([
    ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
    ['the close button', (root) => root.querySelector<HTMLElement>('[data-testid="modal-close"] button')!.click()],
    ['a click on the mask', (root) => root.querySelector('[role="dialog"]')!.parentElement!.click()],
  ])('stays open while busy, and closes after it, with %s', async (_name, close) => {
    const root = await mount({ busy: true });
    close(root);
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(root.querySelector('[role="dialog"]')).not.toBeNull();
    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    close(root);
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('draws every theme slot and follows the shared component contract', async () => {
    const root = await mount({ className: 'caller-class' });
    for (const [slot, classes] of Object.entries(chatRewindDialogTheme)) {
      const drawn = [...root.querySelectorAll('*')].some((element) => classes.split(' ').every((name) => element.classList.contains(name)));
      expect(drawn, slot).toBe(true);
    }
    expect(root.querySelector('[role="dialog"]')!.classList.contains('caller-class')).toBe(true);
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) expect(isSignal(fixture.componentInstance[name])).toBe(true);
  });
});
