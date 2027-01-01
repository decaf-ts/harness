/**
 * @module harness-prompt-studio/ui/components/variable-popover
 * @description Popover of a highlighted variable: its scope and value, editable in place, and the
 * list of variable names offered while typing `{{`.
 * @summary Shows the prompt or project scope beside the name and the value of the variable.
 * When the person presses the highlighted variable the value turns into a field and Save emits
 * `valueChange`; the owner stores it in the prompt or project variables. For a project-scoped
 * variable the edit also offers "Override in prompt", which turns the scope into prompt and makes
 * Save emit a prompt-scoped change, so a name the project defines can still get a prompt value
 * that wins. The suggestion list offers the prompt and project names and emits the chosen one.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  harnessPromptStudioVariablePopoverTheme,
  type IHarnessPromptStudioVariablePopoverTheme,
  type PromptStudioVariableInfo,
  type PromptStudioVariableOffer,
} from "./theme";

/** Value written for a variable. */
export interface IPromptStudioVariableChange {
  readonly name: string;
  readonly scope: "prompt" | "project";
  readonly value: string;
}

/**
 * @description Variable popover (`ngx-decaf-harness-prompt-studio-variable-popover`)
 * @class DcfHarnessPromptStudioVariablePopoverComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-variable-popover",
  standalone: true,
  imports: [
    CommonModule,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./variable-popover.component.html",
  styleUrl: "./variable-popover.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioVariablePopoverComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioVariablePopoverTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioVariablePopoverTheme>(() =>
    mergeTheme<IHarnessPromptStudioVariablePopoverTheme>(
      harnessPromptStudioVariablePopoverTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-variable-popover-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Variable pointed at, focused or pressed; `null` shows nothing. */
  readonly variable = input<PromptStudioVariableInfo | null>(null);
  /** Whether the value is being edited; pressing the variable sets it. */
  readonly editing = input(false);
  /** Whether the name offers while typing `{{` are shown. */
  readonly suggestionOpen = input(false);
  /** Names offered while typing `{{`. */
  readonly suggestions = input<readonly PromptStudioVariableOffer[]>([]);
  /** Index of the offer the arrow keys point at. */
  readonly activeIndex = input(0);
  /** Whether a save is in flight. */
  readonly saving = input(false);

  /** Emitted when the person saves the value of the variable. */
  readonly valueChange = output<IPromptStudioVariableChange>();
  /** Emitted with the offered name chosen. */
  readonly pickEvent = output<string>();
  /** Emitted when the value edit is cancelled. */
  readonly closeEvent = output<void>();

  /** Draft value of the edit field. */
  protected readonly draft = signal("");
  /** Whether the person asked to override a project-scoped variable in the prompt. */
  protected readonly overridePrompt = signal(false);

  /** Scope shown and saved: the prompt once the person asks to override a project variable. */
  protected readonly effectiveScope = computed<"prompt" | "project">(() => {
    const variable = this.variable();
    if (!variable) return "prompt";
    return variable.scope === "project" && !this.overridePrompt() ? "project" : "prompt";
  });

  constructor() {
    effect(() => {
      const variable = this.variable();
      this.editing();
      untracked(() => {
        this.draft.set(variable?.value ?? "");
        this.overridePrompt.set(false);
      });
    });
  }

  /** Scope text key. */
  protected scopeKey(scope: "prompt" | "project"): string {
    return scope === "project"
      ? "harness.promptStudio.variables.scope.project"
      : "harness.promptStudio.variables.scope.prompt";
  }

  /** Turns a project-scoped variable edit into a prompt override (the prompt value wins). */
  protected override(): void {
    if (this.variable()?.scope !== "project") return;
    this.overridePrompt.set(true);
  }

  /** Keeps the value typed in the edit field. */
  protected handleInput(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.draft.set(value === null || value === undefined ? "" : String(value));
  }

  /** Emits the new value of the variable, in the scope shown (prompt when overridden). */
  protected save(): void {
    const variable = this.variable();
    if (!variable || this.saving()) return;
    this.valueChange.emit({
      name: variable.name,
      scope: this.effectiveScope(),
      value: this.draft(),
    });
  }

  /** Closes the edit without storing. */
  protected cancel(): void {
    this.draft.set(this.variable()?.value ?? "");
    this.closeEvent.emit();
  }

  /** Chooses one offered variable name. */
  protected pick(name: string): void {
    this.pickEvent.emit(name);
  }

}
