/**
 * @module harness-chat/ui/components/goal-bar/goal-bar.component.spec
 * @summary Goal strip phases, actions, inline edit and rejected mutations of
 * {@link DcfHarnessChatGoalBarComponent}.
 */
import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatGoalBarComponent } from './goal-bar.component';
import type { HarnessChatGoal } from './goal-bar.component';
import { harnessChatGoalBarTheme } from './theme';

function goal(over: Partial<HarnessChatGoal> = {}): HarnessChatGoal {
  return {
    id: 'g1',
    revision: 1,
    objective: 'Ship the redesign',
    phase: 'active',
    maxGoalRounds: 4,
    ...over,
  };
}

function mount(inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessChatGoalBarComponent, TranslateModule.forRoot()],
    providers: [
      {
        provide: NgxMediaService,
        useValue: {
          isDarkModeSignal: signal(false),
          toggleClass: (ref: ElementRef<HTMLElement>, name: string, value: boolean) =>
            ref.nativeElement.classList.toggle(name, value),
        },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', JSON.parse(readFileSync(join(process.cwd(), 'src/assets/i18n/en.json'), 'utf8')));
  translate.use('en');
  const actions = {
    onEdit: vi.fn(async (_objective: string): Promise<unknown> => undefined),
    onPause: vi.fn(async (): Promise<unknown> => undefined),
    onResume: vi.fn(async (): Promise<unknown> => undefined),
    onClear: vi.fn(async (): Promise<unknown> => undefined),
  };
  const fixture = TestBed.createComponent(DcfHarnessChatGoalBarComponent);
  const component = fixture.componentInstance;
  const values: Record<string, unknown> = { ...actions, ...inputs };
  for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const root = () => fixture.nativeElement as HTMLElement;
  const bar = () => root().querySelector<HTMLElement>('[data-testid="workspace-goal-bar"]');
  const buttons = () => [...root().querySelectorAll<HTMLButtonElement>('button')];
  const button = (name: string) => buttons().find((entry) => entry.getAttribute('aria-label') === name);
  const click = (name: string) => {
    const target = button(name)!;
    target.click();
    fixture.detectChanges();
    return target;
  };
  const editor = () => root().querySelector<HTMLTextAreaElement>('ngx-decaf-text-area textarea');
  const change = (value: string) => {
    const textarea = editor()!;
    textarea.value = value;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const key = (init: KeyboardEventInit, extra: Record<string, unknown> = {}) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    for (const [name, value] of Object.entries(extra)) Object.defineProperty(event, name, { value });
    editor()!.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const setGoal = (next: HarnessChatGoal | null | undefined) => {
    fixture.componentRef.setInput('goal', next);
    fixture.detectChanges();
  };
  return { fixture, component, root, bar, buttons, button, click, editor, change, key, setGoal, actions };
}

describe('DcfHarnessChatGoalBarComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('renders nothing while loading, absent or complete', () => {
    expect(mount({ goal: undefined }).bar()).toBeNull();
    expect(mount({ goal: null }).bar()).toBeNull();
    expect(mount({ goal: goal({ phase: 'complete' }) }).bar()).toBeNull();
  });

  it('shows the goal glyph, phase label, objective and the edit, clear and pause actions', () => {
    const { bar, click, root, actions } = mount({ goal: goal({ activation: 'armed' }) });
    expect(bar()?.querySelector('ngx-decaf-harness-chat-icon[name="target"]')).not.toBeNull();
    expect(root().querySelector('[data-testid="workspace-goal-label"]')?.textContent?.trim()).toBe('Ongoing Goal');
    expect(root().querySelector('[data-testid="workspace-goal-objective"]')?.textContent?.trim()).toBe('Ship the redesign');
    expect([...root().querySelectorAll('button')].map((entry) => entry.getAttribute('aria-label'))).toEqual([
      'Edit goal',
      'Clear goal',
      'Pause goal',
    ]);
    click('Pause goal');
    expect(actions.onPause).toHaveBeenCalledTimes(1);
    click('Clear goal');
    expect(actions.onClear).toHaveBeenCalledTimes(1);
  });

  it('shows Inactive Goal and Resume for an active but disarmed goal', () => {
    const { root, button, click, actions } = mount({ goal: goal({ activation: 'disarmed' }) });
    expect(root().querySelector('[data-testid="workspace-goal-label"]')?.textContent?.trim()).toBe('Inactive Goal');
    expect(button('Pause goal')).toBeUndefined();
    click('Resume goal');
    expect(actions.onResume).toHaveBeenCalledTimes(1);
  });

  it('shows unknown activation as Ongoing with pause disabled after edit and clear', () => {
    const { root, button, buttons } = mount({ goal: goal() });
    expect(root().querySelector('[data-testid="workspace-goal-label"]')?.textContent?.trim()).toBe('Ongoing Goal');
    expect(buttons().map((entry) => entry.getAttribute('aria-label'))).toEqual([
      'Edit goal',
      'Clear goal',
      'Pause goal',
    ]);
    expect(button('Pause goal')?.disabled).toBe(true);
  });

  it('shows Paused Goal and Blocked Goal with resume and the blocker tooltip', () => {
    const paused = mount({ goal: goal({ phase: 'paused' }) });
    expect(paused.root().querySelector('[data-testid="workspace-goal-label"]')?.textContent?.trim()).toBe('Paused Goal');
    expect(paused.button('Resume goal')).toBeDefined();
    expect(paused.button('Pause goal')).toBeUndefined();

    const blocked = mount({
      goal: goal({ phase: 'blocked', blockedReason: { code: 'stalled', message: 'No progress in 3 rounds' } }),
    });
    const label = blocked.root().querySelector('[data-testid="workspace-goal-label"]');
    expect(label?.textContent?.trim()).toBe('Blocked Goal');
    expect(label?.closest('[title]')?.getAttribute('title')).toBe('No progress in 3 rounds');
    expect(blocked.button('Resume goal')).toBeDefined();
    expect(blocked.button('Pause goal')).toBeUndefined();

    const noReason = mount({ goal: goal({ phase: 'blocked' }) });
    expect(
      noReason.root().querySelector('[data-testid="workspace-goal-label"]')?.closest('[title]')
    ).toBeNull();
  });

  it('single-flights rapid clear clicks and hides the goal until a new identity arrives', async () => {
    const { fixture, button, setGoal, actions, bar } = mount({ goal: goal({ activation: 'armed' }) });
    let resolveClear!: () => void;
    actions.onClear.mockImplementation(
      () => new Promise<void>((resolve) => (resolveClear = resolve))
    );
    const clear = button('Clear goal')!;
    clear.click();
    clear.click();
    fixture.detectChanges();
    expect(actions.onClear).toHaveBeenCalledTimes(1);
    expect(button('Clear goal')?.disabled).toBe(true);

    resolveClear();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(bar()).toBeNull();
    });

    setGoal(goal({ id: 'g2', objective: 'Next goal', activation: 'armed' }));
    expect(bar()).not.toBeNull();
    expect(bar()?.textContent).toContain('Next goal');
  });

  it('edits the objective: Enter saves, blank stays disabled, Shift+Enter and IME do not save', async () => {
    const { fixture, button, click, editor, change, key, actions } = mount({ goal: goal({ activation: 'armed' }) });
    click('Edit goal');
    expect(editor()?.value).toBe('Ship the redesign');

    change('   ');
    expect(button('Save goal')?.disabled).toBe(true);

    change('Ship v2');
    const shift = key({ key: 'Enter', shiftKey: true });
    expect(shift.defaultPrevented).toBe(false);
    const ime = key({ key: 'Enter' }, { isComposing: true });
    expect(ime.defaultPrevented).toBe(false);
    const legacyIme = key({ key: 'Enter' }, { keyCode: 229 });
    expect(legacyIme.defaultPrevented).toBe(false);
    expect(actions.onEdit).not.toHaveBeenCalled();

    const enter = key({ key: 'Enter' });
    expect(enter.defaultPrevented).toBe(true);
    expect(actions.onEdit).toHaveBeenCalledWith('Ship v2');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(editor()).toBeNull();
    });
  });

  it('edits a multi-line objective and keeps the draft when a save is rejected', async () => {
    const { fixture, click, editor, change, root, actions } = mount({
      goal: goal({ objective: 'Line one\nLine two', activation: 'armed' }),
    });
    actions.onEdit.mockRejectedValueOnce({ message: 'stale revision', reason: 'GOAL_STALE_REVISION' });
    click('Edit goal');
    expect(editor()?.value).toBe('Line one\nLine two');
    change('retry this draft');
    click('Save goal');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'stale revision (GOAL_STALE_REVISION)'
      );
    });
    expect(editor()?.value).toBe('retry this draft');
  });

  it('cancels with Escape or the cancel button without editing or keeping the draft', () => {
    const { click, editor, change, key, actions } = mount({ goal: goal({ activation: 'armed' }) });
    click('Edit goal');
    change('abandoned');
    const escape = key({ key: 'Escape' });
    expect(escape.defaultPrevented).toBe(true);
    expect(actions.onEdit).not.toHaveBeenCalled();
    expect(editor()).toBeNull();

    click('Edit goal');
    change('abandoned again');
    click('Cancel edit');
    expect(actions.onEdit).not.toHaveBeenCalled();
    click('Edit goal');
    expect(editor()?.value).toBe('Ship the redesign');
  });

  it('Enter with a blank draft neither saves nor closes the edit form', () => {
    const { click, editor, change, key, actions } = mount({ goal: goal({ activation: 'armed' }) });
    click('Edit goal');
    change('   ');
    key({ key: 'Enter' });
    expect(actions.onEdit).not.toHaveBeenCalled();
    expect(editor()).not.toBeNull();
  });

  it('reports resume and clear failures inline and keeps the goal', async () => {
    const { fixture, click, root, setGoal, actions } = mount({ goal: goal({ phase: 'paused' }) });
    actions.onResume.mockRejectedValueOnce({ message: 'resume failed', reason: 'GOAL_INVALID_TRANSITION' });
    click('Resume goal');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'resume failed (GOAL_INVALID_TRANSITION)'
      );
    });

    setGoal(goal({ activation: 'armed' }));
    actions.onClear.mockRejectedValueOnce({ message: 'clear failed', reason: 'GOAL_STALE_REVISION' });
    click('Clear goal');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'clear failed (GOAL_STALE_REVISION)'
      );
    });
    expect(root().textContent).toContain('Ship the redesign');
    click('Clear goal');
    expect(actions.onClear).toHaveBeenCalledTimes(2);
  });

  it('drops an edit form, error and clear suppression on a new goal identity', async () => {
    const { click, editor, setGoal, root, bar } = mount({ goal: goal({ activation: 'armed' }) });
    click('Edit goal');
    editor()!.value = 'stale draft';
    editor()!.dispatchEvent(new Event('input', { bubbles: true }));
    setGoal(goal({ id: 'g2', objective: 'New goal', activation: 'armed' }));
    expect(editor()).toBeNull();
    expect(root().textContent).toContain('New goal');

    setGoal(null);
    expect(bar()).toBeNull();
  });

  it('labels the inline editor and links it to its label', () => {
    const { click, editor, root } = mount({ goal: goal({ objective: 'Line one\nLine two', activation: 'armed' }) });
    click('Edit goal');
    const textarea = editor()!;
    const label = root().querySelector('label');
    expect(label?.textContent?.trim()).toBe('Goal objective');
    expect(label?.getAttribute('for')).toBe(textarea.id);
  });

  it('renders the theme slots and lets the consumer override a slot', () => {
    const first = mount({ goal: goal({ activation: 'armed' }) });
    const objective = first.root().querySelector('[data-testid="workspace-goal-objective"]') as HTMLElement;
    for (const token of harnessChatGoalBarTheme.objective.split(' ')) {
      expect(objective.classList.contains(token)).toBe(true);
    }
    const overridden = mount({
      goal: goal({ activation: 'armed' }),
      theme: { objective: 'custom-objective-slot' },
    });
    const custom = overridden.root().querySelector('[data-testid="workspace-goal-objective"]') as HTMLElement;
    expect(custom.classList.contains('custom-objective-slot')).toBe(true);
    expect(custom.classList.contains('truncate')).toBe(false);
    overridden.click('Edit goal');
    expect(overridden.root().querySelector('[data-testid="workspace-goal-edit-form"]')).not.toBeNull();
  });

  it('emits shownChange as the strip appears and hides', () => {
    const { fixture, component, setGoal } = mount({ goal: undefined });
    const seen: boolean[] = [];
    component.shownChange.subscribe((shown) => seen.push(shown));
    setGoal(goal({ activation: 'armed' }));
    setGoal(goal({ phase: 'complete' }));
    setGoal(null);
    expect(seen).toEqual([true, false]);
    expect(fixture.componentInstance).toBe(component);
  });
});
