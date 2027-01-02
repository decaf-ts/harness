/**
 * @module harness-chat/ui/components/feedback-dialog/feedback-dialog.component.spec
 * @summary Feedback dialog: seven optional category chips, optional description
 * and the optional draft emitted on submit.
 */
import { ElementRef, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatFeedbackDialogComponent } from './feedback-dialog.component';
import type { HarnessFeedbackDraft } from './feedback-dialog.component';

const EN: Record<string, string> = {
  'harness.commands.feedback.title': 'Submit feedback',
  'harness.commands.feedback.categories': 'Feedback category',
  'harness.commands.feedback.detail': 'Feedback details',
  'harness.commands.feedback.hint': 'Add details to help us improve.',
  'harness.commands.feedback.submit': 'Submit',
  'harness.commands.feedback.submitting': 'Submitting…',
  'harness.commands.feedback.category.task-result': 'Task result',
  'harness.commands.feedback.category.instruction-following': 'Instruction understanding and following',
  'harness.commands.feedback.category.product-interaction': 'Product features and interaction',
  'harness.commands.feedback.category.service-stability': 'Stability and speed',
  'harness.commands.feedback.category.resource-cost': 'Resource usage and cost',
  'harness.commands.feedback.category.security-privacy-permission': 'Security, privacy, and permissions',
  'harness.commands.feedback.category.other': 'Other',
  'component.dialog.close': 'Close',
};

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatFeedbackDialogComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatFeedbackDialogComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<DcfHarnessChatFeedbackDialogComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('DcfHarnessChatFeedbackDialogComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatFeedbackDialogComponent, TranslateModule.forRoot()],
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
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', EN);
    translate.setDefaultLang('en');
    translate.use('en');
  });

  it('puts the focus on the first category when it opens', async () => {
    const fixture = TestBed.createComponent(DcfHarnessChatFeedbackDialogComponent);
    fixture.componentRef.setInput('open', true);
    const host = root(fixture);
    document.body.appendChild(host);
    fixture.detectChanges();
    try {
      const first = host.querySelector<HTMLButtonElement>('[data-testid="harness-feedback-category-task-result"]')!;
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(document.activeElement).toBe(first);
      });
    } finally {
      fixture.destroy();
      host.remove();
    }
  });

  it('renders the seven categories and an optional description', () => {
    const fixture = mount({ open: true });
    const chips = Array.from(root(fixture).querySelectorAll('[data-testid^="harness-feedback-category-"]')) as HTMLElement[];
    expect(chips).toHaveLength(7);
    expect(chips.map((chip) => chip.getAttribute('data-testid'))).toEqual([
      'harness-feedback-category-task-result',
      'harness-feedback-category-instruction-following',
      'harness-feedback-category-product-interaction',
      'harness-feedback-category-service-stability',
      'harness-feedback-category-resource-cost',
      'harness-feedback-category-security-privacy-permission',
      'harness-feedback-category-other',
    ]);
    expect(root(fixture).querySelector('[data-testid="harness-feedback-description"]')).not.toBeNull();
  });

  it('emits the selected category and trimmed description', () => {
    const fixture = mount({ open: true });
    const emitted: HarnessFeedbackDraft[] = [];
    fixture.componentInstance.submit.subscribe((draft) => emitted.push(draft));
    const chip = root(fixture).querySelector('[data-testid="harness-feedback-category-task-result"]') as HTMLButtonElement;
    chip.click();
    fixture.detectChanges();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    const textarea = root(fixture).querySelector('ngx-decaf-text-area textarea') as HTMLTextAreaElement;
    textarea.value = '  felt slow  ';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const submit = root(fixture).querySelector('[data-testid="harness-feedback-submit"] button') as HTMLButtonElement;
    submit.click();
    expect(emitted).toEqual([{ category: 'task-result', description: 'felt slow' }]);
  });

  it('accepts an empty submission and disables the controls while busy', () => {
    const fixture = mount({ open: true });
    const emitted: HarnessFeedbackDraft[] = [];
    fixture.componentInstance.submit.subscribe((draft) => emitted.push(draft));
    const submit = root(fixture).querySelector('[data-testid="harness-feedback-submit"] button') as HTMLButtonElement;
    submit.click();
    expect(emitted).toEqual([{}]);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect((root(fixture).querySelector('[data-testid="harness-feedback-submit"] button') as HTMLButtonElement).disabled).toBe(true);
    expect((root(fixture).querySelector('[data-testid="harness-feedback-category-other"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
