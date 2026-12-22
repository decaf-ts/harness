import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, ElementRef, isSignal, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NgxMediaService } from '@decaf-ts/for-angular';

import { DcfChatIconComponent } from '../chat-icon/chat-icon.component';
import { DcfChatSkillRowComponent } from './chat-skill-row.component';
import { chatSkillRowTheme } from './theme';
import {
  firstLine,
  resolveSkillInstructions,
  resolveSkillName,
  resolveSkillRowView,
  resolveSkillState,
} from './skill-row.model';

let dark = signal(false);

function providers() {
  return [
    provideTranslateService(),
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: dark,
        toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
          host.nativeElement.classList.toggle(name, value),
      },
    },
  ];
}

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfChatSkillRowComponent> {
  const fixture = TestBed.createComponent(DcfChatSkillRowComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfChatSkillRowComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function triggerOf(fixture: ComponentFixture<DcfChatSkillRowComponent>): HTMLButtonElement {
  return element(fixture).querySelector('ngx-decaf-button[data-action="trigger"] button') as HTMLButtonElement;
}

/** Simulates the browser's native button activation for Enter and Space in jsdom. */
function pressKey(fixture: ComponentFixture<DcfChatSkillRowComponent>, key: 'Enter' | ' '): void {
  const button = triggerOf(fixture);
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  const allowed = button.dispatchEvent(event);
  if (allowed && (key === 'Enter' || key === ' ')) button.click();
  fixture.detectChanges();
}

/**
 * Asserts one theme slot renders: scans the DOM for ONE element carrying every token of the
 * slot's class string, then asserts each token individually (theme contract rule).
 */
function expectSlotRendered(root: HTMLElement, classes: string, message: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const host = Array.from(root.querySelectorAll('*')).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(host, `${message}: no element carries the full slot class list`).toBeTruthy();
  for (const token of tokens) {
    expect((host as HTMLElement).classList.contains(token), `${message}: missing "${token}"`).toBe(true);
  }
}

/** Direct theme render used to prove the `stopped` accent, unreachable through `resolveSkillState`. */
@Component({
  standalone: true,
  template: `<div [class]="stateClass">stopped state</div>`,
})
class SkillRowStateHostComponent {
  readonly stateClass = chatSkillRowTheme.state.stopped;
}

describe('chat skill row view model', () => {
  it('resolves the skill name from an object, a JSON string, a truncated string and the raw name', () => {
    expect(resolveSkillName({ name: 'summarize-release' }, 'skill')).toBe('summarize-release');
    expect(resolveSkillName('{"name":"review-changes"}', 'skill')).toBe('review-changes');
    expect(resolveSkillName('{"name":"review-cha', 'skill')).toBe('{"name":"review-cha');
    expect(resolveSkillName(undefined, 'skill')).toBe('skill');
    expect(resolveSkillName({ other: 1 }, 'fallback-name')).toBe('fallback-name');
  });

  it('keeps only the first physical line', () => {
    expect(firstLine('first\nsecond')).toBe('first');
    expect(firstLine('only')).toBe('only');
  });

  it('serializes the instructions of a string, an empty string, null and an object', () => {
    expect(resolveSkillInstructions('Use the checklist.')).toBe('Use the checklist.');
    expect(resolveSkillInstructions('')).toBeNull();
    expect(resolveSkillInstructions(null)).toBeNull();
    expect(resolveSkillInstructions(undefined)).toBeNull();
    expect(resolveSkillInstructions({ steps: 2 })).toBe('{\n  "steps": 2\n}');
  });

  it('maps every tool status onto the four display states', () => {
    expect(resolveSkillState('queued')).toBe('running');
    expect(resolveSkillState('running')).toBe('running');
    expect(resolveSkillState('succeeded')).toBe('ok');
    expect(resolveSkillState('failed')).toBe('error');
  });

  it('summarizes the error only in the error state and expands only with instructions', () => {
    const failed = resolveSkillRowView({
      name: 'skill',
      status: 'failed',
      input: { name: 'review-changes' },
      output: 'Skill timed out\nsecond line',
      error: 'Skill timed out\nsecond line',
    });
    expect(failed.state).toBe('error');
    expect(failed.title).toBe('review-changes');
    expect(failed.errorSummary).toBe('Skill timed out');

    const succeeded = resolveSkillRowView({
      name: 'skill',
      status: 'succeeded',
      output: 'Body',
      error: 'ignored',
    });
    expect(succeeded.errorSummary).toBeNull();
    expect(succeeded.expandable).toBe(true);

    const empty = resolveSkillRowView({ name: 'skill', status: 'succeeded', output: null });
    expect(empty.expandable).toBe(false);
    expect(empty.instructions).toBeNull();
  });
});

describe('DcfChatSkillRowComponent', () => {
  beforeEach(() => {
    dark = signal(false);
    TestBed.configureTestingModule({ imports: [DcfChatSkillRowComponent], providers: providers() });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('[C16] renders the skill icon, the Skill title and the requested name when collapsed', () => {
    const fixture = mount({ toolInput: { name: 'review-pr' } });
    const host = element(fixture);
    const icons = fixture.debugElement
      .queryAll(By.directive(DcfChatIconComponent))
      .map((icon) => (icon.componentInstance as DcfChatIconComponent).name());

    expect(icons).toContain('sparkles');
    expect(host.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe('Skill');
    expect(host.querySelector('[data-slot="name"]')?.textContent?.trim()).toBe('review-pr');
    expect(host.querySelector('section')?.getAttribute('data-state')).toBe('running');
  });

  it('[C16] adds the running highlight class only while the call is running', () => {
    const fixture = mount({ status: 'running', toolInput: { name: 'review-pr' } });
    const name = element(fixture).querySelector('[data-slot="name"]') as HTMLElement;
    const highlight = chatSkillRowTheme.highlight.split(/\s+/).filter(Boolean);

    for (const token of highlight) expect(name.classList.contains(token), token).toBe(true);
    expect(name.getAttribute('data-running')).toBe('true');
    expect(chatSkillRowTheme.highlight).toContain('motion-reduce:animate-none');

    fixture.componentRef.setInput('status', 'succeeded');
    fixture.detectChanges();
    for (const token of highlight) expect(name.classList.contains(token), token).toBe(false);
    expect(name.getAttribute('data-running')).toBeNull();
  });

  it('[C16] shows the first error line instead of the name on failure', () => {
    const fixture = mount({
      status: 'failed',
      toolInput: { name: 'review-pr' },
      error: 'boom\nstack',
    });
    const host = element(fixture);
    const name = host.querySelector('[data-slot="name"]') as HTMLElement;

    expect(name.textContent?.trim()).toBe('boom');
    expect(host.textContent).not.toContain('review-pr');
    for (const token of chatSkillRowTheme.nameError.split(/\s+/).filter(Boolean)) {
      expect(name.classList.contains(token), token).toBe(true);
    }
    expect(host.querySelector('[data-slot="status"]')?.textContent?.trim()).toBe('error');
  });

  it('[C17] expands a settled row into an Instructions card with the exact output in a scroll container', () => {
    const output = '# Release checklist\n\n- Run the tests.\n- Tag the release.';
    const fixture = mount({
      status: 'succeeded',
      toolInput: { name: 'review-pr' },
      toolOutput: output,
    });
    const trigger = triggerOf(fixture);

    trigger.click();
    fixture.detectChanges();
    fixture.detectChanges();

    const host = element(fixture);
    const card = host.querySelector('[data-slot="instructions"]') as HTMLElement;
    const header = card?.querySelector('[data-slot="instructions-header"]') as HTMLElement;
    const body = card?.querySelector('[data-slot="body"]') as HTMLElement;

    expect(card).not.toBeNull();
    expect(card.getAttribute('role')).toBe('region');
    expect(card.getAttribute('aria-label')).toBe('Instructions');
    expect(card.id).toBe(fixture.componentInstance.contentId());
    expect(header?.textContent?.trim()).toBe('Instructions');
    expect(body?.textContent).toBe(output);
    expect(card.classList.contains('max-h-[260px]')).toBe(true);
    expect(body.classList.contains('max-h-72')).toBe(true);
    expect(body.classList.contains('overflow-auto')).toBe(true);
  });

  it('[C19] toggles with the mouse, Enter and Space and flips aria-expanded', () => {
    const fixture = mount({ status: 'succeeded', toolOutput: 'Instructions body' });
    const events: boolean[] = [];
    fixture.componentInstance.toggle.subscribe((value) => events.push(value));
    const trigger = triggerOf(fixture);

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-controls')).toBe(fixture.componentInstance.contentId());

    trigger.click();
    fixture.detectChanges();
    expect(events).toEqual([true]);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(element(fixture).querySelector('[data-slot="instructions"]')).not.toBeNull();

    pressKey(fixture, 'Enter');
    expect(events).toEqual([true, false]);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(element(fixture).querySelector('[data-slot="instructions"]')).toBeNull();

    pressKey(fixture, ' ');
    expect(events).toEqual([true, false, true]);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('disables the trigger and renders no chevron or disclosure region without output', () => {
    const fixture = mount({ toolOutput: null, open: true });
    const host = element(fixture);
    const trigger = triggerOf(fixture);

    expect(trigger.hasAttribute('disabled')).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBeNull();
    expect(trigger.getAttribute('aria-controls')).toBeNull();
    expect(host.querySelector('[data-slot="chevron"]')).toBeNull();
    expect(host.querySelector('[data-slot="instructions"]')).toBeNull();
  });

  it('joins the theme root with the caller className in elementClass', () => {
    const fixture = mount({ className: 'custom-root' });
    const component = fixture.componentInstance;

    expect(component.elementClass()).toContain(chatSkillRowTheme.root);
    expect(component.elementClass()).toContain('custom-root');
    expect(element(fixture).querySelector('section')?.className).toContain('custom-root');
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    dark.set(true);
    expect((mount().nativeElement as HTMLElement).classList).toContain('dcf-palette-dark');
    expect((mount({ enableDarkMode: false }).nativeElement as HTMLElement).classList).not.toContain('dcf-palette-dark');
  });

  it('exposes the IDecafComponent members as signals', () => {
    const component = mount().componentInstance as unknown as Record<string, unknown>;
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'])
      expect(isSignal(component[name])).toBe(true);
  });

  it('renders every theme slot through the DOM', () => {
    const open = element(
      mount({
        status: 'succeeded',
        toolInput: { name: 'review-pr' },
        toolOutput: 'Check the files.',
        open: true,
      })
    );
    for (const [slot, classes] of Object.entries({
      root: chatSkillRowTheme.root,
      trigger: chatSkillRowTheme.trigger,
      label: chatSkillRowTheme.label,
      separator: chatSkillRowTheme.separator,
      name: chatSkillRowTheme.name,
      chevron: chatSkillRowTheme.chevron,
      instructions: chatSkillRowTheme.instructions,
      instructionsHeader: chatSkillRowTheme.instructionsHeader,
      body: chatSkillRowTheme.body,
    }))
      expectSlotRendered(open, classes, slot);

    const running = element(mount({ status: 'running' }));
    expectSlotRendered(running, chatSkillRowTheme.highlight, 'highlight');
    expectSlotRendered(running, chatSkillRowTheme.status, 'status');

    const failed = element(mount({ status: 'failed', error: 'boom', toolOutput: 'x', open: true }));
    expectSlotRendered(failed, chatSkillRowTheme.nameError, 'nameError');
    expectSlotRendered(failed, chatSkillRowTheme.bodyError, 'bodyError');
  });

  it('renders every state accent through the DOM', () => {
    const running = element(mount());
    expectSlotRendered(running, chatSkillRowTheme.state.running, 'state.running');

    const ok = element(mount({ status: 'succeeded' }));
    expectSlotRendered(ok, chatSkillRowTheme.state.ok, 'state.ok');

    const error = element(mount({ status: 'failed' }));
    expectSlotRendered(error, chatSkillRowTheme.state.error, 'state.error');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SkillRowStateHostComponent], providers: providers() });
    const stopped = TestBed.createComponent(SkillRowStateHostComponent);
    stopped.detectChanges();
    expectSlotRendered(stopped.nativeElement as HTMLElement, chatSkillRowTheme.state.stopped, 'state.stopped');
    stopped.destroy();
  });
});
