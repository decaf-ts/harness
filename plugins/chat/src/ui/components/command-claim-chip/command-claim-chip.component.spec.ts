/**
 * @module harness-chat/ui/components/command-claim-chip/command-claim-chip.component.spec
 * @summary Claim chip: token, localized title, input hint and the remove action.
 */
import { ElementRef, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { beforeEach, describe, expect, it } from 'vitest';
import { DcfHarnessChatCommandClaimChipComponent } from './command-claim-chip.component';

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatCommandClaimChipComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatCommandClaimChipComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<DcfHarnessChatCommandClaimChipComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('DcfHarnessChatCommandClaimChipComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatCommandClaimChipComponent, TranslateModule.forRoot()],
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
    translate.setTranslation('en', { 'harness.commands.claim.remove': 'Remove command {command}' });
    translate.setDefaultLang('en');
    translate.use('en');
  });

  it('shows the token, title and input hint', () => {
    const fixture = mount({ command: 'goal', token: '/goal', title: 'Goal', hint: '[<objective>]' });
    expect(root(fixture).textContent).toContain('/goal');
    expect(root(fixture).textContent).toContain('Goal');
    expect(root(fixture).querySelector('[data-slot="hint"]')?.textContent).toContain('[<objective>]');
    expect(root(fixture).querySelector('[data-testid="harness-command-claim-chip"]')?.getAttribute('data-command')).toBe('goal');
  });

  it('emits remove from the remove button and names it accessibly', () => {
    const fixture = mount({ command: 'goal', token: '/goal', title: 'Goal', hint: '[<objective>]' });
    let removed = 0;
    fixture.componentInstance.remove.subscribe(() => removed++);
    const button = root(fixture).querySelector('[data-testid="harness-command-claim-remove"] button') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toContain('Remove command');
    expect(button.className).toContain('focus-visible:outline-solid');
    button.click();
    expect(removed).toBe(1);
  });

  it('truncates a long title instead of pushing the remove button out', () => {
    const fixture = mount({ command: 'goal', token: '/goal', title: 'a very long command title', hint: '[x]' });
    const title = root(fixture).querySelector('[data-slot="title"]')!;
    expect(title.className).toContain('min-w-0');
    expect(title.className).toContain('truncate');
  });

  it('truncates a long token and keeps its full text in the title', () => {
    const long = '/' + 'a'.repeat(63);
    const fixture = mount({ command: 'a'.repeat(63), token: long, title: 'Long' });
    const token = root(fixture).querySelector('[data-slot="token"]')!;
    expect(token.className).toContain('min-w-0');
    expect(token.className).toContain('truncate');
    expect(token.getAttribute('title')).toBe(long);
  });
});
