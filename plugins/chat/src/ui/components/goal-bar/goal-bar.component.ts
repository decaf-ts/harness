/**
 * @module harness-chat/ui/components/goal-bar
 * @description The goal strip docked above the message composer.
 * @summary Shows the current goal's phase label, objective and edit, clear and pause or resume
 * actions; creating a goal stays on `/goal`. Complete, absent and cleared goals render nothing.
 * A rejected mutation stays inline, the edit form keeps its draft and a new goal identity drops it.
 * @class DcfHarnessChatGoalBarComponent
 * @memberOf module:harness-chat/ui/components/goal-bar
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCardComponent,
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
  DcfTooltipDirective,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { GoalActivation, GoalSnapshot } from '@decaf-ts/harness/shared';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { harnessChatGoalBarTheme } from './theme';
import type { IHarnessChatGoalBarTheme } from './theme';

/** Goal shape the strip draws: the durable snapshot and, when known, its process-local activation. */
export type HarnessChatGoal = GoalSnapshot & { readonly activation?: GoalActivation };

/** What the bar does with the edits in progress. */
type GoalAction = () => Promise<unknown>;

function errorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; reason?: unknown; code?: unknown };
    const raw =
      typeof record.message === 'string' && record.message.trim().length > 0
        ? record.message
        : String(error);
    const message = raw.replace(/^\[[^\]]+\]\[\d+\]\s*/, '');
    const suffix =
      typeof record.reason === 'string' && record.reason.trim().length > 0
        ? record.reason
        : typeof record.code === 'string' && record.code.trim().length > 0
          ? record.code
          : undefined;
    return suffix && !message.includes(suffix) ? `${message} (${suffix})` : message;
  }
  return typeof error === 'string' ? error : String(error);
}

/**
 * @description Composer goal strip
 * @summary Presentational strip over the page's goal verbs; owns the edit draft, the pending
 * single-flight gate, the inline error and the cleared-goal suppression until the projection catches up.
 * @class DcfHarnessChatGoalBarComponent
 * @category Agent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-goal-bar',
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCardComponent,
    DcfLabelComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
    DcfHarnessChatIconComponent,
    DcfTooltipDirective,
  ],
  templateUrl: './goal-bar.component.html',
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatGoalBarComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private pendingRef = false;
  private resetForGoalId: string | null | undefined = null;

  /** Current goal snapshot; `undefined` while loading and `null` when none is set. */
  readonly goal = input<HarnessChatGoal | null | undefined>(undefined);
  /** Process-local continuation activation; absent while unknown. */
  readonly activation = input<GoalActivation | undefined>(undefined);
  /** Replaces the objective, compare-and-set on the current revision. */
  readonly onEdit = input.required<(objective: string) => Promise<unknown>>();
  /** Pauses an active goal. */
  readonly onPause = input.required<GoalAction>();
  /** Resumes a paused, blocked or active-disarmed goal. */
  readonly onResume = input.required<GoalAction>();
  /** Clears the current goal. */
  readonly onClear = input.required<GoalAction>();
  /** Emits whether the strip is currently drawn (a goal is visible, loading, absent, complete and just-cleared goals draw nothing). */
  readonly shownChange = output<boolean>();

  /** Caller-provided classes. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-chat-goal-bar-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Refreshing model of the shared component contract. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);
  /** Consumer theme override. */
  readonly theme = input<Partial<IHarnessChatGoalBarTheme>>();

  /** Resolved Tailwind slots of the component. */
  protected readonly resolvedTheme = computed<IHarnessChatGoalBarTheme>(() =>
    mergeTheme<IHarnessChatGoalBarTheme>(harnessChatGoalBarTheme, this.theme())
  );
  /** Whether the inline editor replaces the strip. */
  protected readonly editing = signal(false);
  /** Textarea draft while editing. */
  protected readonly draft = signal('');
  /** Whether a mutation is on its way. */
  protected readonly pending = signal(false);
  /** Last rejected mutation, shown inline. */
  protected readonly actionError = signal<string | null>(null);
  /** Goal id cleared successfully but still carried by the old projection. */
  protected readonly clearedGoalId = signal<string | null>(null);

  /** Visible goal: absent, complete and just-cleared goals render nothing. */
  protected readonly visibleGoal = computed<HarnessChatGoal | null>(() => {
    const goal = this.goal();
    if (!goal || goal.phase === 'complete' || goal.id === this.clearedGoalId()) return null;
    return goal;
  });
  /** Activation shown for the visible goal: explicit input wins over the goal view's field. */
  protected readonly effectiveActivation = computed<GoalActivation | undefined>(
    () => this.activation() ?? this.visibleGoal()?.activation
  );
  /** Translation key of the phase label. */
  protected readonly labelKey = computed(() => {
    const goal = this.visibleGoal();
    if (!goal) return '';
    if (goal.phase === 'active') {
      return this.effectiveActivation() === 'disarmed'
        ? 'goal.phase.active.disarmed'
        : 'goal.phase.active';
    }
    return `goal.phase.${goal.phase}`;
  });
  /** Whether the toggle resumes instead of pauses. */
  protected readonly resumes = computed(() => {
    const goal = this.visibleGoal();
    return !!goal && (goal.phase !== 'active' || this.effectiveActivation() === 'disarmed');
  });
  /** Translation key of the pause or resume action. */
  protected readonly toggleLabelKey = computed(() =>
    this.resumes() ? 'goal.action.resume' : 'goal.action.pause'
  );
  /** Pause waits until activation is known; resume is always available. */
  protected readonly toggleDisabled = computed(
    () => this.pending() || (!this.resumes() && this.effectiveActivation() === undefined)
  );
  /** Blocked reason shown as the strip tooltip, when present. */
  protected readonly blockedTitle = computed(() => {
    const goal = this.visibleGoal();
    return goal?.phase === 'blocked' ? goal.blockedReason?.message ?? null : null;
  });
  /** Editor label id, linked to the library textarea. */
  protected readonly editorId = computed(() => `${this.uid()}-objective`);

  constructor() {
    effect(() => {
      const shown = this.visibleGoal() !== null;
      untracked(() => this.shownChange.emit(shown));
    });
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
    // A new goal identity invalidates a local draft, error or clear suppression.
    effect(() => {
      const id = this.goal()?.id;
      if (id === this.resetForGoalId) return;
      this.resetForGoalId = id;
      untracked(() => {
        this.editing.set(false);
        this.actionError.set(null);
        this.clearedGoalId.set(null);
      });
    });
  }

  /** Updates the editor draft; a cleared library value is empty text. */
  protected handleDraftChange(value: string | null | undefined): void {
    this.draft.set(value ?? '');
  }

  /** Enter saves, Shift+Enter breaks the line, IME composition does nothing and Escape cancels. */
  protected handleEditorKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.editing.set(false);
      return;
    }
    const composing =
      event.isComposing ||
      (event as KeyboardEvent & { keyCode?: number }).keyCode === 229;
    if (event.key !== 'Enter' || event.shiftKey || composing) return;
    event.preventDefault();
    void this.handleSave();
  }

  /** Opens the inline editor prefilled with the current objective. */
  protected handleStartEdit(): void {
    const goal = this.visibleGoal();
    if (!goal || this.pending()) return;
    this.draft.set(goal.objective);
    this.editing.set(true);
  }

  /** Cancels the inline editor and drops the draft. */
  protected handleCancel(): void {
    this.editing.set(false);
  }

  /** Saves the trimmed draft and closes the editor only on success. */
  protected async handleSave(): Promise<void> {
    const trimmed = this.draft().trim();
    if (trimmed.length === 0) return;
    const succeeded = await this.runAction(() => this.onEdit()(trimmed));
    if (succeeded) this.editing.set(false);
  }

  /** Clears the goal and suppresses the strip until the projection catches up. */
  protected async handleClear(): Promise<void> {
    const goal = this.visibleGoal();
    if (!goal) return;
    const succeeded = await this.runAction(this.onClear());
    if (succeeded) this.clearedGoalId.set(goal.id);
  }

  /** Pauses an armed active goal or resumes a paused, blocked or disarmed one. */
  protected async handleToggle(): Promise<void> {
    if (this.pending()) return;
    const action = this.resumes() ? this.onResume() : this.onPause();
    await this.runAction(action);
  }

  /** Single-flights mutations synchronously and reports a rejection inline. */
  private async runAction(action: () => Promise<unknown>): Promise<boolean> {
    if (this.pendingRef) return false;
    this.pendingRef = true;
    this.pending.set(true);
    this.actionError.set(null);
    try {
      await action();
      return true;
    } catch (error) {
      this.actionError.set(errorText(error));
      return false;
    } finally {
      this.pendingRef = false;
      this.pending.set(false);
    }
  }
}
