/**
 * @module harness-agents/ui/components/notes
 * @description The window "Notes and handoff": the two long texts of an agent.
 * @summary Notes go to the system text under `Memory:`; handoff says what the agent must give back.
 * Save stores both in one PATCH; Cancel closes without saving; Escape, the mask and the close
 * button ask when something changed.
 */
import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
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
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { confirmDiscard } from "../../helpers/confirm";
import { textOf } from "../../helpers/values";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsNotesTheme, type IHarnessAgentsNotesTheme } from "./theme";

/**
 * @description Notes and handoff window (`ngx-decaf-harness-agents-notes`)
 * @class DcfHarnessAgentsNotesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-notes",
  standalone: true,
  imports: [DcfButtonComponent, DcfLabelComponent, DcfHarnessModalComponent, DcfTextAreaComponent, DcfTranslatePipe],
  templateUrl: "./notes.component.html",
  styleUrl: "./notes.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsNotesComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsNotesTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsNotesTheme>(() => ({
    ...harnessAgentsNotesTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-notes-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** The window closed: saved, cancelled or discarded. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);

  protected readonly shown = linkedSignal(() => this.open());
  protected readonly textOf = textOf;
  protected readonly memory = signal("");
  protected readonly handoff = signal("");
  protected readonly saving = signal(false);

  protected readonly memoryId = computed(() => `${this.uid()}-memory`);
  protected readonly handoffId = computed(() => `${this.uid()}-handoff`);

  /** Whether what the window holds differs from what the agent has. */
  protected readonly dirty = computed(() => {
    const agent = this.state.current();
    if (!agent) return false;
    return this.memory() !== (agent.memory ?? "") || this.handoff() !== (agent.handoff ?? "");
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const agent = this.state.current();
        this.memory.set(agent?.memory ?? "");
        this.handoff.set(agent?.handoff ?? "");
        this.saving.set(false);
        this.shown.set(true);
      });
    });
  }

  /** Saves the two texts in one PATCH. */
  protected async save(): Promise<void> {
    const agent = this.state.current();
    if (!agent || this.saving()) return;
    this.saving.set(true);
    await this.state.save(agent.id, { memory: this.memory(), handoff: this.handoff() });
    this.saving.set(false);
    this.close();
  }

  /** Cancel: closes without saving and without a question. */
  protected cancel(): void {
    this.close();
  }

  /** Escape, the mask or the close button: asks when something changed. */
  protected async requestClose(): Promise<void> {
    if (this.saving()) return;
    if (!this.dirty()) return this.close();
    const accepted = await confirmDiscard(this.translate, this.injector);
    if (accepted) this.close();
    else this.shown.set(true);
  }

  private close(): void {
    this.shown.set(false);
    this.closed.emit();
  }
}
