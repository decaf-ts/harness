/**
 * @module harness-core/ui/components/approval-question
 * @description The one question shown when a wide action is refused with `401`: the confirmation PIN or the configured credential.
 * @summary A screen draws it with the prompt of `DcfHarnessApprovalService`; the component only collects what is
 * typed and emits `submitEvent` or `cancelEvent`. The PIN field is `ngx-decaf-harness-pin`; the credential field is
 * `ngx-decaf-input` with a password type.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessPinComponent } from "../pin/pin.component";
import type { HarnessApprovalPrompt } from "../../approval/approval.types";
import { harnessApprovalQuestionTheme, type IHarnessApprovalQuestionTheme } from "./theme";
import { viewChild } from "@angular/core";

/** Read the value of a library field event or a bare value, as text. */
function textOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? (event as { value?: unknown }).value : event;
  return value === null || value === undefined ? "" : String(value);
}

/**
 * @description Approval question (`ngx-decaf-harness-approval-question`)
 * @class DcfHarnessApprovalQuestionComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-approval-question",
  standalone: true,
  imports: [DcfButtonComponent, DcfHarnessPinComponent, DcfInputFieldComponent, DcfLabelComponent, DcfTranslatePipe],
  templateUrl: "./approval-question.component.html",
  styleUrl: "./approval-question.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessApprovalQuestionComponent implements IDecafComponent {
  /** Theme override. */
  readonly theme = input<Partial<IHarnessApprovalQuestionTheme>>();
  protected readonly resolvedTheme = computed<IHarnessApprovalQuestionTheme>(() =>
    mergeTheme<IHarnessApprovalQuestionTheme>(harnessApprovalQuestionTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-approval-question-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** What the server asks the person to type. */
  readonly prompt = input.required<HarnessApprovalPrompt>();
  /** Text key of the PIN field label; defaults to the confirmation PIN text. */
  readonly pinLabel = input("harness.approval.pin");
  /** Prefix of the data-testid hooks of the question. */
  readonly testId = input("approval-question");

  /** What was typed for the credential field (the library input carries a signal). */
  protected readonly typed = signal("");
  private readonly pinInput = viewChild<DcfHarnessPinComponent>("pinInput");
  /** Id of the token field. */
  protected readonly tokenId = computed(() => `${this.uid()}-approval-token`);

  /** What was typed, trimmed. */
  readonly submitEvent = output<string>();
  /** The person closed the question. */
  readonly cancelEvent = output<void>();

  constructor() {
    effect(() => {
      this.prompt();
      this.typed.set("");
    });
  }

  protected readonly textOf = textOf;

  /** Sends what was typed, when not empty. */
  protected submit(): void {
    const value = (this.prompt().secret === "pin" ? (this.pinInput()?.value() ?? "") : this.typed()).trim();
    if (!value) return;
    this.submitEvent.emit(value);
  }

  /** Closes the question. */
  protected cancel(): void {
    this.cancelEvent.emit();
  }
}
