/**
 * @module harness-agents/ui/components/bench
 * @description The window "Test": sends one message to the draft of the agent on the screen.
 * @summary A save on its way of the draft ends first, then one test runs with the draft (no tools).
 * The warning of the cost is there before sending. The answer shows its output, the provider and
 * the model that answered, the tokens and the cost; a reserve that answered is said. A failure
 * keeps the message and says why; the button is off while it runs.
 */
import {
  ChangeDetectionStrategy,
  Component,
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
  DcfSpinnerComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type { AgentTestBenchResult } from "@decaf-ts/harness/shared";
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
  protected readonly shown = linkedSignal(() => this.open());
  protected readonly textOf = textOf;
  protected readonly prompt = signal("");
  protected readonly busy = signal(false);
  protected readonly error = signal("");
  protected readonly result = signal<AgentTestBenchResult | null>(null);

  protected readonly promptId = computed(() => `${this.uid()}-prompt`);

  /** Whether the answer came from a reserve, when the agent has a pair of its own. */
  protected readonly reserve = computed(() => {
    const agent = this.state.current();
    const answer = this.result();
    if (!agent || !answer || !agent.provider || !agent.model) return null;
    return answer.provider === agent.provider && answer.model === agent.model
      ? null
      : { provider: answer.provider, model: answer.model };
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.error.set("");
        this.result.set(null);
        this.busy.set(false);
        this.shown.set(true);
        void this.state.ensureLoaded();
      });
    });
  }

  /** Runs one test of the draft; the button is off while it runs. */
  protected async run(): Promise<void> {
    const agent = this.state.current();
    const message = this.prompt().trim();
    if (!agent || !message || this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    this.result.set(null);
    try {
      this.result.set(await this.state.testDraft(agent.id, message));
    } catch (failure: unknown) {
      this.error.set(reasonOf(failure));
    } finally {
      this.busy.set(false);
    }
  }

  /** Close: leaves without a question. */
  protected close(): void {
    this.shown.set(false);
    this.closed.emit();
  }
}
