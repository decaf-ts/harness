/**
 * @module harness-chat/ui/components/plan-table/plan-table.component
 * @description The todo list of the session as a table, for the card of the todo tool rows.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { ChatPlanStep, ChatPlanStepStatus } from "./plan-table.model";
import type { IChatPlanTableTheme } from "./theme";
import { chatPlanTableTheme } from "./theme";

/**
 * @description Numbered table of the steps of a plan, with the state of each one
 * @summary Only draws what {@link ChatPlanStep} carries; an empty plan draws a text instead of a table. The
 * `chat-plan-*` data-testids are the verification contract.
 * @class DcfHarnessChatPlanTableComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-chat-plan-table",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfTranslatePipe],
  templateUrl: "./plan-table.component.html",
  styleUrl: "./plan-table.component.scss",
})
export class DcfHarnessChatPlanTableComponent implements IDecafComponent {
  /** Theme slots of the plan table. */
  readonly theme: IChatPlanTableTheme = chatPlanTableTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-chat-plan-table-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Plan steps, in order. */
  readonly steps = input<readonly ChatPlanStep[]>([]);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  /**
   * @description Header cell classes for one column.
   * @summary Shared column slot plus the column-specific width slot.
   * @param {string} specific - Column width slot (`columnNumber` or `columnState`).
   * @return {string} Composed class string.
   */
  protected columnClass(specific: string): string {
    return `${this.theme.columnHeader} ${specific}`;
  }

  /**
   * @description Body cell classes for one column.
   * @summary Shared cell slot plus the cell-specific slot (`number` or `label`).
   * @param {string} specific - Cell slot appended to the shared cell classes.
   * @return {string} Composed class string.
   */
  protected cellClass(specific: string): string {
    return `${this.theme.cell} ${specific}`;
  }

  /**
   * @description State label classes for one step status.
   * @summary Base state slot plus the tone keyed by the step status (`pending`,
   * `in_progress`, `completed`).
   * @param {ChatPlanStepStatus} status - Step status.
   * @return {string} Composed class string.
   */
  protected stateClass(status: ChatPlanStepStatus): string {
    return `${this.theme.state} ${this.theme.stateTone[status]}`;
  }
}
