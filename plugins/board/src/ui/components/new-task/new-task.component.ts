/**
 * @module harness-board/ui/components/new-task
 * @description Window that creates a task on the board: title, description, acceptance criteria, agent and labels.
 * @summary The window asks for the title, what has to be done, how to know that it is done (one in
 * each line), when the board has them an agent, and labels separated by commas. An empty title is
 * refused beside the field and nothing is sent; a failure of the server keeps what was typed and
 * shows the reason in the window. The criteria travel as the `acceptance` list of the request, one
 * item per line, and the labels as `labels`, trimmed and each once. With a parent the window adds a
 * subtask of it: the request carries `parentId`, the fields are cleared after a creation, the window
 * stays and says that the subtask was added.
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
  /** Parent task whose subtask is being created; `null` creates a main task. */
  parent = input<TaskView | null>(null);
  /** The task created by the server. */
  createdEvent = output<TaskView>();

  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly title = signal("");
  protected readonly description = signal("");
  protected readonly acceptance = signal("");
  protected readonly agentProfileId = signal("");
  protected readonly labels = signal("");
  protected readonly titleError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly added = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly titleId = computed(() => this.fieldId("title"));
  protected readonly descriptionId = computed(() => this.fieldId("description"));
  protected readonly acceptanceId = computed(() => this.fieldId("acceptance"));
  protected readonly agentId = computed(() => this.fieldId("agent"));
  protected readonly labelsId = computed(() => this.fieldId("labels"));
  protected readonly modalTitle = computed(() => {
    const parent = this.parent();
    return parent
      ? this.translate.instant("harness.board.form.subtaskTitle", {
          title: parent.title,
        })
      : this.translate.instant("harness.board.form.title");
  });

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
    this.clearFields();
    this.titleError.set(null);
    this.error.set(null);
    this.added.set(null);
  }

  private clearFields(): void {
    this.title.set("");
    this.description.set("");
    this.acceptance.set("");
    this.agentProfileId.set("");
    this.labels.set("");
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

  /** The criteria typed, one item for each non-empty line. */
  private acceptanceLines(): string[] {
    return this.acceptance()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  /** The labels typed, separated by commas, trimmed and each once. */
  private labelList(): string[] {
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const part of this.labels().split(",")) {
      const label = part.trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      labels.push(label);
    }
    return labels;
  }

  protected submit(): void {
    if (this.busy()) return;
    const title = this.title().trim();
    this.titleError.set(null);
    this.error.set(null);
    this.added.set(null);
    if (!title) {
      this.titleError.set(this.translate.instant("harness.board.form.titleRequired"));
      return;
    }
    const description = this.description().trim();
    const acceptance = this.acceptanceLines();
    const labels = this.labelList();
    const workspaceId = this.workspaceId();
    const agentProfileId = this.agentProfileId();
    const parent = this.parent();
    const body: CreateTaskRequest = {
      title,
      ...(description ? { description } : {}),
      ...(acceptance.length ? { acceptance } : {}),
      ...(workspaceId ? { workspaceId } : {}),
      ...(agentProfileId ? { agentProfileId } : {}),
      ...(labels.length ? { labels } : {}),
      ...(parent ? { parentId: parent.id } : {}),
    };
    this.busy.set(true);
    this.api
      .createTask(body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (task) => {
          this.busy.set(false);
          if (this.parent()) {
            this.clearFields();
            this.titleError.set(null);
            this.error.set(null);
            this.added.set(
              this.translate.instant("harness.board.form.subtaskAdded", {
                title: task.title,
              })
            );
          } else {
            this.open.set(false);
          }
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
