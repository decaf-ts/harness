/**
 * @module harness-prompt-studio/ui/components/variables
 * @description Variables tab of Prompt Studio: the prompt variables, editable, and the project
 * variables, read only, with a link to the project panel.
 * @summary Prompts save one value at a time; the owner patches the prompt variables. Project
 * variables come from the project variables route and are changed in the project panel.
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
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { setOwnProperty } from "../../../shared/own";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import {
  harnessPromptStudioVariablesTheme,
  type IHarnessPromptStudioVariablesTheme,
} from "./theme";

/**
 * @description Variables tab (`ngx-decaf-harness-prompt-studio-variables`)
 * @class DcfHarnessPromptStudioVariablesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-variables",
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfInputFieldComponent, DcfTranslatePipe],
  templateUrl: "./variables.component.html",
  styleUrl: "./variables.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioVariablesComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioVariablesTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioVariablesTheme>(() =>
    mergeTheme<IHarnessPromptStudioVariablesTheme>(harnessPromptStudioVariablesTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-variables-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Prompt variables: editable. */
  readonly promptVariables = input<Record<string, string>>({});
  /** Project variables: read only here. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Whether the values are not editable. */
  readonly disabled = input(false);

  /** Emitted with a prompt variable value changed. */
  readonly promptVariableChange = output<IPromptStudioVariableChange>();
  /** Emitted when the link to the project panel is pressed. */
  readonly openProjectEvent = output<void>();

  /** Draft values by prompt variable name. */
  protected readonly drafts = signal<Record<string, string>>({});
  /** Prompt variable names, in stored order. */
  protected readonly promptNames = computed(() => Object.keys(this.promptVariables() ?? {}));
  /** Project variables as name and value pairs, in stored order. */
  protected readonly projectRows = computed(() =>
    Object.entries(this.projectVariables() ?? {}).map(([name, value]) => ({ name, value }))
  );

  constructor() {
    effect(() => {
      const variables = this.promptVariables() ?? {};
      untracked(() => {
        const previous = this.drafts();
        const next: Record<string, string> = {};
        for (const [name, value] of Object.entries(variables)) {
          setOwnProperty(
            next,
            name,
            Object.prototype.hasOwnProperty.call(previous, name) ? previous[name] : value
          );
        }
        this.drafts.set(next);
      });
    });
  }

  /** Value of the draft of a prompt variable. */
  protected valueOf(name: string): string {
    const drafts = this.drafts();
    if (Object.prototype.hasOwnProperty.call(drafts, name)) return drafts[name];
    return this.promptVariables()[name] ?? "";
  }

  /** Keeps the value typed for a prompt variable. */
  protected handleInput(name: string, event: unknown): void {
    if (this.disabled()) return;
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.drafts.set({
      ...this.drafts(),
      [name]: value === null || value === undefined ? "" : String(value),
    });
  }

  /** Emits the new value of a prompt variable. */
  protected save(name: string): void {
    if (this.disabled()) return;
    this.promptVariableChange.emit({ name, scope: "prompt", value: this.valueOf(name) });
  }

  /** Opens the project panel. */
  protected openProject(): void {
    this.openProjectEvent.emit();
  }
}
