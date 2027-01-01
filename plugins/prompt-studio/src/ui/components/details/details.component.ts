/**
 * @module harness-prompt-studio/ui/components/details
 * @description Details tab of Prompt Studio: created on, completions, cost and notes.
 * @summary Shows "Created on", "Total completions" and "Inference cost" per currency, and the
 * editable "Description / Notes", which is never sent to a model. The save button emits the
 * notes; the owner patches the prompt.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { PromptStudioPromptView } from "../../../shared/contracts";
import { formatPromptStudioMoney, promptStudioDate, type PromptStudioCost } from "../../helpers/format";
import { harnessPromptStudioDetailsTheme, type IHarnessPromptStudioDetailsTheme } from "./theme";

/**
 * @description Details tab (`ngx-decaf-harness-prompt-studio-details`)
 * @class DcfHarnessPromptStudioDetailsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-details",
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfTextAreaComponent, DcfTranslatePipe],
  templateUrl: "./details.component.html",
  styleUrl: "./details.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioDetailsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioDetailsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioDetailsTheme>(() =>
    mergeTheme<IHarnessPromptStudioDetailsTheme>(harnessPromptStudioDetailsTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-details-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The prompt whose details are shown. */
  readonly prompt = input<PromptStudioPromptView | null>(null);
  /** Total completions of the prompt. */
  readonly totalCompletions = input(0);
  /** Inference cost per currency. */
  readonly costs = input<readonly PromptStudioCost[]>([]);

  /** Emitted when the person saves the notes. */
  readonly notesEvent = output<{ notes: string }>();

  private readonly translate = inject(TranslateService);
  private lastPromptId: string | null = null;

  /** Draft of the notes field. */
  protected readonly notes = signal("");

  /** The date shown for "Created on". */
  protected readonly createdOn = computed(() => {
    const prompt = this.prompt();
    if (!prompt) return "";
    return promptStudioDate(prompt.createdAt, this.translate.currentLang ?? "");
  });

  constructor() {
    effect(() => {
      const prompt = this.prompt();
      if (prompt && prompt.id !== this.lastPromptId) {
        this.lastPromptId = prompt.id;
        untracked(() => this.notes.set(prompt.notes ?? ""));
      }
    });
  }

  /** Writes one amount in its currency. */
  protected money(cost: PromptStudioCost): string {
    return formatPromptStudioMoney(cost.amount, cost.currency, this.translate.currentLang ?? "");
  }

  /** Keeps the notes typed in the field. */
  protected handleNotesInput(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.notes.set(value === null || value === undefined ? "" : String(value));
  }

  /** Emits the notes typed. */
  protected saveNotes(): void {
    this.notesEvent.emit({ notes: this.notes() });
  }
}
