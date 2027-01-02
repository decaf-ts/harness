/**
 * @module harness-prompt-studio/ui/components/evaluator-list
 * @description Evaluators tab of Prompt Studio: the prompt evaluators with their kind icon, name,
 * config version, one-line rule in words, description, on/off switch, edit action and the form
 * that creates or edits one.
 * @summary An empty prompt explains what evaluators do and offers "Add New". Each row shows the
 * type icon, name, "(vN)", the rule in words and the description; the on/off switch owns the
 * `PATCH /prompt-studio/evaluators/:id { enabled }` and the list reports every change with
 * `changedEvent` so its owner reloads the list and the Evaluators tab count. Turning on an
 * external evaluator asks confirmation with its URL; turning on a code evaluator asks
 * confirmation showing its code, and cancelling leaves it off; confirming a code evaluator
 * sends `confirmCode: true` and the confirmed row's `baseUpdatedAt` so the server refuses stale
 * code with `409` and the list reloads the row for the next confirmation. The evaluator form is
 * hosted by the list in add and edit modes; Edit reloads the stored row before opening the form, so
 * a stale save followed by closing and reopening shows the other tab's values.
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
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  DcfDialogComponent,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessChatCodeBlockComponent,
  HarnessInnerAriaDirective,
} from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioCodeSandboxView,
  PromptStudioEvaluatorView,
} from "../../../shared/contracts";
import { evaluatorRule } from "../../../shared/evaluators";
import {
  promptStudioEvaluatorIcon,
  promptStudioEvaluatorKindKey,
} from "../../helpers/evaluators";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessEvaluatorFormComponent } from "../evaluator-form/evaluator-form.component";
import {
  harnessPromptStudioEvaluatorListTheme,
  type IHarnessPromptStudioEvaluatorListTheme,
} from "./theme";

/** Reads the boolean of a checkbox `changeEvent` payload. */
function toggleValue(event: unknown): boolean {
  if (typeof event === "boolean") return event;
  if (typeof event === "string") return event === "true";
  if (event && typeof event === "object") {
    const source = event as {
      value?: unknown;
      detail?: unknown;
      target?: { checked?: boolean; value?: unknown };
    };
    const detail = source.detail;
    if (typeof detail === "string") return detail === "true";
    const candidate =
      source.value ??
      (detail && typeof detail === "object"
        ? (detail as { value?: unknown }).value
        : detail) ??
      source.target?.value ??
      source.target?.checked;
    if (typeof candidate === "boolean") return candidate;
    if (typeof candidate === "string") return candidate === "true";
  }
  return false;
}

/**
 * @description Evaluators tab list (`ngx-decaf-harness-evaluator-list`)
 * @class DcfHarnessEvaluatorListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-evaluator-list",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessEvaluatorFormComponent,
    DcfDialogComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./evaluator-list.component.html",
  styleUrl: "./evaluator-list.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessEvaluatorListComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioEvaluatorListTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioEvaluatorListTheme>(
    () =>
      mergeTheme<IHarnessPromptStudioEvaluatorListTheme>(
        harnessPromptStudioEvaluatorListTheme,
        this.theme()
      )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-evaluator-list-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Prompt whose evaluators are listed. */
  readonly promptId = input("");
  /** Evaluators of the prompt, in their stored order. */
  readonly evaluators = input<readonly PromptStudioEvaluatorView[]>([]);
  /** Whether the controls are disabled. */
  readonly disabled = input(false);

  /** Emitted after a toggle, a save or a delete; the owner reloads the list. */
  readonly changedEvent = output<void>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Whether the evaluator form is open. */
  protected readonly formOpen = signal(false);
  /** Evaluator opened for edit; `null` creates one. */
  protected readonly editing = signal<PromptStudioEvaluatorView | null>(null);
  /** Rows stored by the last toggle answer, shown until the owner reloads the list. */
  private readonly overrides = signal<Record<string, PromptStudioEvaluatorView>>({});
  /** Refusal text of the last toggle request. */
  protected readonly error = signal<string | null>(null);
  /** External evaluator waiting for the confirmation that shows its URL before turning on. */
  protected readonly externalConfirm = signal<PromptStudioEvaluatorView | null>(null);
  /** Code evaluator waiting for the confirmation that shows its code before turning on. */
  protected readonly codeConfirm = signal<PromptStudioEvaluatorView | null>(null);
  /** Sandbox isolation reported by the server (network cut and Bubblewrap). */
  protected readonly codeSandbox = signal<PromptStudioCodeSandboxView | null>(null);
  /** Whether a code evaluator is listed while the sandbox cannot isolate the network. */
  protected readonly codeNetworkNotIsolated = computed<boolean>(
    () => this.rows().some((row) => row.kind === "code") && this.codeSandbox()?.networkIsolated === false
  );

  /** Sequence of the last sandbox read so a late answer never replaces a newer one. */
  private sandboxRequest = 0;

  constructor() {
    effect(() => {
      this.promptId();
      this.evaluators();
      untracked(() => {
        this.overrides.set({});
        // Re-read the server's proven isolation on every list change so the notice follows a
        // code run that started after this tab was opened.
        void this.loadCodeSandbox();
      });
    });
  }

  /** Loads how the server confines a code check, to warn when the network is not isolated. */
  private async loadCodeSandbox(): Promise<void> {
    const request = ++this.sandboxRequest;
    try {
      const view = await this.transport.codeSandbox();
      if (request === this.sandboxRequest) this.codeSandbox.set(view ?? null);
    } catch {
      if (request === this.sandboxRequest) this.codeSandbox.set(null);
    }
  }

  /** Rows shown: the input with the last toggle answers applied. */
  protected readonly rows = computed<PromptStudioEvaluatorView[]>(() => {
    const overrides = this.overrides();
    return this.evaluators().map((row) => overrides[row.id] ?? row);
  });

  /** Whether the prompt already holds the most evaluators it may keep. */
  protected readonly atLimit = computed<boolean>(() => this.evaluators().length >= 6);

  /** Kind icon of an evaluator. */
  protected iconOf(kind: string): string {
    return promptStudioEvaluatorIcon(kind);
  }

  /** Translation key of the kind name of an evaluator. */
  protected kindKey(kind: string): string {
    return promptStudioEvaluatorKindKey(kind);
  }

  /** One-line rule in words of an evaluator, in the application language. */
  protected ruleOf(evaluator: PromptStudioEvaluatorView): string {
    return evaluatorRule(evaluator.kind, evaluator.config, (key, params) =>
      this.translate.instant(key, params)
    );
  }

  /** Accessible label of the on/off switch of a row. */
  protected toggleLabel(evaluator: PromptStudioEvaluatorView): string {
    return this.translate.instant("harness.promptStudio.evaluators.toggleLabel", {
      name: evaluator.name,
    });
  }

  /** Accessible label and tooltip of the edit action of a row. */
  protected editLabel(evaluator: PromptStudioEvaluatorView): string {
    return this.translate.instant("harness.promptStudio.evaluators.editLabel", {
      name: evaluator.name,
    });
  }

  /** Opens the form in add mode. */
  protected openAdd(): void {
    if (this.disabled()) return;
    this.editing.set(null);
    this.formOpen.set(true);
  }

  /** Opens the form in edit mode for one evaluator, reloading its stored row first. */
  protected async openEdit(evaluator: PromptStudioEvaluatorView): Promise<void> {
    if (this.disabled()) return;
    let row = evaluator;
    try {
      const rows = await this.transport.listEvaluators(
        this.promptId() || evaluator.promptId
      );
      const fresh = (rows ?? []).find((entry) => entry.id === evaluator.id);
      if (fresh) {
        row = fresh;
        this.overrides.update((current) => ({ ...current, [fresh.id]: fresh }));
      }
    } catch {
      // the row the caller has is used when the reload fails
    }
    this.editing.set(row);
    this.formOpen.set(true);
  }

  /** URL of an external evaluator, shown in its confirmation. */
  protected externalUrl(evaluator: PromptStudioEvaluatorView): string {
    const url = evaluator.config?.["url"];
    return typeof url === "string" ? url : "";
  }

  /** Code body of a code evaluator, shown in its confirmation. */
  protected codeOf(evaluator: PromptStudioEvaluatorView): string {
    const code = evaluator.config?.["code"];
    return typeof code === "string" ? code : "";
  }

  /**
   * Turns a row on or off. Turning an external evaluator on first shows a confirmation with its
   * URL, and turning a code evaluator on shows a confirmation with its code; nothing is sent
   * until the person confirms.
   */
  protected async handleToggle(
    evaluator: PromptStudioEvaluatorView,
    event: unknown
  ): Promise<void> {
    if (this.disabled()) return;
    const enabled = toggleValue(event);
    if (enabled && (evaluator.kind === "external" || evaluator.kind === "code")) {
      this.error.set(null);
      // Optimistic visual state keeps the checkbox and its bound input in step; cancel reverts it
      // and confirm sends the PATCH.
      this.overrides.update((current) => ({
        ...current,
        [evaluator.id]: { ...evaluator, enabled: true },
      }));
      if (evaluator.kind === "code") this.codeConfirm.set(evaluator);
      else this.externalConfirm.set(evaluator);
      return;
    }
    await this.applyToggle(evaluator, enabled);
  }

  /**
   * Sends the new enabled state of one evaluator and shows the stored row. Turning a code
   * evaluator on sends `confirmCode: true` and the `baseUpdatedAt` of the row whose code was
   * confirmed; a stale `409` reloads the stored row so the next confirmation shows the other
   * tab's code, and the switch goes back to the stored state.
   */
  private async applyToggle(
    evaluator: PromptStudioEvaluatorView,
    enabled: boolean
  ): Promise<void> {
    this.error.set(null);
    try {
      const body =
        enabled && evaluator.kind === "code"
          ? { enabled: true, confirmCode: true, baseUpdatedAt: evaluator.updatedAt }
          : { enabled };
      const stored = await this.transport.patchEvaluator(evaluator.id, body);
      const next = stored?.id ? stored : { ...evaluator, enabled };
      this.overrides.update((current) => ({ ...current, [evaluator.id]: next }));
      this.changedEvent.emit();
    } catch (failure) {
      this.overrides.update((current) => ({ ...current, [evaluator.id]: evaluator }));
      if (failure instanceof PromptStudioRequestError && failure.status === 409) {
        try {
          const rows = await this.transport.listEvaluators(
            evaluator.promptId || this.promptId()
          );
          const fresh = rows.find((row) => row.id === evaluator.id);
          if (fresh) {
            this.overrides.update((current) => ({ ...current, [fresh.id]: fresh }));
          }
        } catch {
          // the row the caller has is kept when the reload fails
        }
      }
      this.error.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.evaluators.save")
        )
      );
    }
  }

  /** Confirms turning the external evaluator on. */
  protected async confirmExternal(): Promise<void> {
    const target = this.externalConfirm();
    if (!target || this.disabled()) return;
    this.externalConfirm.set(null);
    await this.applyToggle(target, true);
  }

  /** Closes the external evaluator confirmation without sending anything and reverts the switch. */
  protected cancelExternal(): void {
    const target = this.externalConfirm();
    this.externalConfirm.set(null);
    if (target) {
      this.overrides.update((current) => ({
        ...current,
        [target.id]: { ...target, enabled: false },
      }));
    }
  }

  /** Confirms turning the code evaluator on. */
  protected async confirmCode(): Promise<void> {
    const target = this.codeConfirm();
    if (!target || this.disabled()) return;
    this.codeConfirm.set(null);
    await this.applyToggle(target, true);
  }

  /** Closes the code evaluator confirmation without sending anything and reverts the switch. */
  protected cancelCode(): void {
    const target = this.codeConfirm();
    this.codeConfirm.set(null);
    if (target) {
      this.overrides.update((current) => ({
        ...current,
        [target.id]: { ...target, enabled: false },
      }));
    }
  }

  /** Forwards a saved evaluator and closes the form. */
  protected handleSaved(evaluator: PromptStudioEvaluatorView): void {
    this.overrides.update((current) => ({ ...current, [evaluator.id]: evaluator }));
    this.changedEvent.emit();
  }

  /** Forwards a deleted evaluator. */
  protected handleDeleted(id: string): void {
    this.overrides.update((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    this.changedEvent.emit();
  }

  /** Clears the editing target once the form closed. */
  protected handleClosed(): void {
    this.editing.set(null);
  }
}
