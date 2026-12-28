/**
 * @module harness-board/ui/components/new-task
 * @description Window that creates a task on the board: title, description, acceptance criteria and agent.
 * @summary The window asks for the title, what has to be done, how to know that it is done (one in
 * each line) and, when the board has them, an agent. An empty title is refused beside the field and
 * nothing is sent; a failure of the server keeps what was typed and shows the reason in the window.
 * The criteria travel in the description under the line `Acceptance criteria:` in this slice.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessModalComponent,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type { CreateTaskRequest, TaskView } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { harnessBoardNewTaskTheme, type IHarnessBoardNewTaskTheme } from "./theme";

/**
 * @description Window that creates a task on the board (`ngx-decaf-harness-board-new-task`)
 * @class DcfHarnessBoardNewTaskComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-board-new-task",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./new-task.component.html",
  styleUrl: "./new-task.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessBoardNewTaskComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessBoardNewTaskTheme>>();
  protected readonly resolvedTheme = computed<IHarnessBoardNewTaskTheme>(() => ({
    ...harnessBoardNewTaskTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-board-new-task-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open. */
  open = model(false);
  /** Workspace the created task belongs to. */
  workspaceId = input<string | null>(null);
  /** Agent profiles offered by the agent select. */
  agents = input<readonly AgentProfileView[]>([]);
  /** The task created by the server. */
  createdEvent = output<TaskView>();

  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly title = signal("");
  protected readonly description = signal("");
  protected readonly acceptance = signal("");
  protected readonly agentProfileId = signal("");
  protected readonly titleError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly titleId = computed(() => this.fieldId("title"));
  protected readonly descriptionId = computed(() => this.fieldId("description"));
  protected readonly acceptanceId = computed(() => this.fieldId("acceptance"));
  protected readonly agentId = computed(() => this.fieldId("agent"));

  /** Agent select options: the empty entry plus one agent per profile. */
  protected readonly agentOptions = computed<{ value: string; text: string }[]>(
    () => [
      { value: "", text: "harness.board.drawer.chooseAgent" },
      ...this.agents().map((agent) => ({ value: agent.id, text: agent.name })),
    ]
  );

  constructor() {
    effect(() => {
      if (this.open()) return;
      this.reset();
    });
  }

  private fieldId(key: string): string {
    return `${this.uid()}-${key}`;
  }

  private reset(): void {
    this.title.set("");
    this.description.set("");
    this.acceptance.set("");
    this.agentProfileId.set("");
    this.titleError.set(null);
    this.error.set(null);
  }

  /**
   * @description Read a string value from a library field event detail or bare value.
   * @param {unknown} value - the event detail (`{ value }`) or bare value.
   * @return {string} the normalized string value.
   */
  protected textOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  protected onTitle(value: unknown): void {
    this.title.set(this.textOf(value));
    if (this.titleError()) this.titleError.set(null);
  }

  protected onAgent(value: unknown): void {
    this.agentProfileId.set(this.textOf(value));
  }

  /** The body description: what was typed and, under its line, how to know that it is done. */
  private composedDescription(): string {
    const description = this.description().trim();
    const acceptance = this.acceptance().trim();
    const parts: string[] = [];
    if (description) parts.push(description);
    if (acceptance) parts.push(`Acceptance criteria:\n${acceptance}`);
    return parts.join("\n\n");
  }

  protected submit(): void {
    if (this.busy()) return;
    const title = this.title().trim();
    this.titleError.set(null);
    this.error.set(null);
    if (!title) {
      this.titleError.set(this.translate.instant("harness.board.form.titleRequired"));
      return;
    }
    const description = this.composedDescription();
    const workspaceId = this.workspaceId();
    const agentProfileId = this.agentProfileId();
    const body: CreateTaskRequest = {
      title,
      ...(description ? { description } : {}),
      ...(workspaceId ? { workspaceId } : {}),
      ...(agentProfileId ? { agentProfileId } : {}),
    };
    this.busy.set(true);
    this.api
      .createTask(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (task) => {
          this.busy.set(false);
          this.open.set(false);
          this.createdEvent.emit(task);
        },
        error: (failure: unknown) => {
          this.busy.set(false);
          this.error.set(
            this.translate.instant("harness.board.form.failed", {
              reason: harnessErrorMessage(failure),
            })
          );
        },
      });
  }

  protected close(): void {
    this.open.set(false);
  }

  protected requestClose(): void {
    if (this.busy()) this.open.set(true);
  }
}
