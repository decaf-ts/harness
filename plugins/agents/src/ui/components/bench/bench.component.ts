/**
 * @module harness-agents/ui/components/bench
 * @description The window "Test": sends one message to the draft of the agent on the screen.
 * @summary A save on its way of the draft ends first, then one test runs with the draft (no tools).
 * The warning of the cost is there before sending. The answer shows its output, the provider and
 * the model that answered, the tokens and the cost; a reserve that answered is said. A failure
 * keeps the message and says why; the button is off while it runs. An answer that arrives after
 * the window closed, reopened or changed agent is ignored, and the button stays off until that
 * call settles.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfLabelComponent,
  DcfSpinnerComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type { AgentTestBenchResult } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { reasonOf, textOf } from "../../helpers/values";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsBenchTheme, type IHarnessAgentsBenchTheme } from "./theme";

/**
 * @description Test window (`ngx-decaf-harness-agents-bench`)
 * @class DcfHarnessAgentsBenchComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-bench",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfLabelComponent,
    DcfSpinnerComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./bench.component.html",
  styleUrl: "./bench.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsBenchComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsBenchTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsBenchTheme>(() => ({
    ...harnessAgentsBenchTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-bench-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** The window closed. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly shown = linkedSignal(() => this.open());
  protected readonly textOf = textOf;
  protected readonly prompt = signal("");
  protected readonly busy = signal(false);
  protected readonly error = signal("");
  protected readonly result = signal<AgentTestBenchResult | null>(null);

  protected readonly promptId = computed(() => `${this.uid()}-prompt`);
  /** Name of the agent tested, for the title. */
  protected readonly agentName = computed(() => this.state.current()?.name ?? "");

  /** Whether the answer came from a reserve, when the agent has a pair of its own. */
  protected readonly reserve = computed(() => {
    const agent = this.state.current();
    const answer = this.result();
    if (!agent || !answer || !agent.provider || !agent.model) return null;
    return answer.provider === agent.provider && answer.model === agent.model
      ? null
      : { provider: answer.provider, model: answer.model };
  });

  /** Id of the run the window accepts an answer for; a close, a reopen or another agent changes it. */
  private turn = 0;
  /** Agent of the open window; another one clears the message and the old answer. */
  private agentId = "";

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.turn += 1;
        this.error.set("");
        this.result.set(null);
        this.prompt.set("");
        this.shown.set(true);
        setTimeout(() =>
          this.host?.nativeElement.querySelector<HTMLElement>('[data-testid="agents-bench-input"] textarea')?.focus()
        );
        void this.state.ensureLoaded();
      });
    });
    effect(() => {
      const id = this.state.current()?.id ?? "";
      untracked(() => {
        if (id === this.agentId) return;
        this.agentId = id;
        this.turn += 1;
        this.error.set("");
        this.result.set(null);
        this.prompt.set("");
      });
    });
  }

  /** Runs one test of the draft; the button is off while it runs and a late answer of another turn is ignored. */
  protected async run(): Promise<void> {
    const agent = this.state.current();
    const message = this.prompt().trim();
    if (!agent || !message || this.busy()) return;
    const turn = ++this.turn;
    this.busy.set(true);
    this.error.set("");
    this.result.set(null);
    try {
      const answer = await this.state.testDraft(agent.id, message);
      if (turn === this.turn) this.result.set(answer);
    } catch (failure: unknown) {
      if (turn === this.turn) this.error.set(reasonOf(failure, this.translate ?? undefined));
    } finally {
      this.busy.set(false);
    }
  }

  /** Close: leaves without a question; the run in flight settles first and its answer is ignored. */
  protected close(): void {
    this.turn += 1;
    this.shown.set(false);
    this.closed.emit();
  }
}
