/**
 * @module harness-projects/ui/components/replan
 * @description Window "Plan again": the subtasks to change and the difference before it is stored.
 * @summary Page one edits the changeable subtasks (title, agent, what has to be done and what it
 * starts after) and lists the ones that already started under "Not changed". "See the difference"
 * asks the server for the difference and stores nothing; with a proposal of the lead open it opens
 * filled with the plan of the lead. Page two lists what is added, changed and cancelled and applies
 * it only when confirmed. A `409` at "Apply" goes back to page one and says the tasks changed
 * meanwhile, keeping what was written; any other refusal shows its reason in the window.
 */
import { CommonModule } from "@angular/common";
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
  untracked,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfMultiSelectComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import {
  DcfHarnessModalComponent,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type { PlanDiff, PlanTask, TaskView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import {
  harnessProjectsReplanTheme,
  type IHarnessProjectsReplanTheme,
  type ReplanAgent,
} from "./theme";

/** One block of page one: the fields of a subtask. */
interface ReplanRow {
  readonly key: number;
  readonly id?: string;
  readonly title: string;
  readonly agentProfileId: string;
  readonly description: string;
  /** Needs of the row; absent when the plan gave none, so the task keeps its own. */
  readonly needs?: (string | number)[];
  /** Fields the window does not edit, kept as the plan or the present task gave them. */
  readonly extras: Omit<PlanTask, "id" | "title" | "agentProfileId" | "description" | "needs">;
}

/** What the block shows of a change, one line for each field that differs. */
interface ReplanChangeLine {
  readonly field: string;
  readonly before: string;
  readonly after: string;
}

const FIELD_KEYS: Readonly<Record<string, string>> = {
  title: "harness.projects.graph.name",
  agentProfileId: "harness.projects.graph.agent",
  description: "harness.projects.graph.description",
  needs: "harness.projects.graph.needs",
};

/**
 * @description Window "Plan again" (`ngx-decaf-harness-projects-replan`)
 * @class DcfHarnessProjectsReplanComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-projects-replan",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfMultiSelectComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./replan.component.html",
  styleUrl: "./replan.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProjectsReplanComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProjectsReplanTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProjectsReplanTheme>(() =>
    mergeTheme<IHarnessProjectsReplanTheme>(harnessProjectsReplanTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-projects-replan-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open. */
  readonly open = model(false);
  /** Main task whose subtasks are planned again. */
  readonly task = input<TaskView | null>(null);
  /** Agents the plan may choose. */
  readonly agents = input<readonly ReplanAgent[]>([]);
  /** Present subtasks that may change, the fill of page one. */
  readonly current = input<readonly PlanTask[]>([]);
  /** Titles of the present subtasks that may not change. */
  readonly kept = input<readonly string[]>([]);
  /** Emitted when the window closes without applying. */
  readonly closeEvent = output<void>();
  /** Emitted when the plan was applied. */
  readonly appliedEvent = output<void>();

  private readonly api = inject(HarnessUiApi);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private nextKey = 0;

  protected readonly page = signal<"edit" | "diff">("edit");
  protected readonly rows = signal<readonly ReplanRow[]>([]);
  protected readonly diff = signal<PlanDiff | null>(null);
  protected readonly proposalOpen = signal(false);
  protected readonly stale = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  /** The task list sent for the preview, applied on page two. */
  private submitted: PlanTask[] = [];

  protected readonly agentOptions = computed(() =>
    this.agents().map((agent) => ({ value: agent.id, text: agent.name }))
  );

  protected readonly nothing = computed(() => {
    const diff = this.diff();
    return !!diff && !diff.add.length && !diff.change.length && !diff.cancel.length;
  });

  /** Apply shows when something changes, or to close an open proposal of the lead. */
  protected readonly canApply = computed(() => !!this.diff() && (!this.nothing() || this.proposalOpen()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.initialize());
    });
  }

  protected readonly textOf = textOf;

  /** Field id of a row, derived from the instance uid. */
  protected fieldId(row: ReplanRow, name: string): string {
    return `${this.uid()}-${row.key}-${name}`;
  }

  /** Agent name of an id, or the id itself. */
  protected agentName(id: string | undefined): string {
    if (!id) return "";
    return this.agents().find((agent) => agent.id === id)?.name ?? id;
  }

  /** Accessible name of the Remove button of a row: it names the row. */
  protected removeLabel(row: ReplanRow, index: number): string {
    const name = row.title.trim() || String(index + 1);
    return `${this.translate.instant("harness.projects.graph.remove")} ${name}`;
  }

  /** Needs offered to a row: the other titles of the list and the kept ones. */
  protected needsOptions(row: ReplanRow): { value: string; text: string }[] {
    const titles = this.rows()
      .filter((other) => other.key !== row.key)
      .map((other) => other.title.trim())
      .filter(Boolean);
    return [...new Set([...titles, ...this.kept()])].map((title) => ({ value: title, text: title }));
  }

  protected setTitle(row: ReplanRow, event: unknown): void {
    this.patchRow(row.key, { title: textOf(event) });
  }

  protected setAgent(row: ReplanRow, event: unknown): void {
    this.patchRow(row.key, { agentProfileId: textOf(event) });
  }

  protected setDescription(row: ReplanRow, event: unknown): void {
    this.patchRow(row.key, { description: textOf(event) });
  }

  protected setNeeds(row: ReplanRow, values: unknown): void {
    const needs = Array.isArray(values) ? values.map((value) => String(value)) : [];
    this.patchRow(row.key, { needs });
  }

  /** Needs shown as chosen in the row: none when the plan gave none. */
  protected selectedNeeds(row: ReplanRow): (string | number)[] {
    return row.needs ?? [];
  }

  protected handleAdd(): void {
    this.rows.update((rows) => [
      ...rows,
      { key: this.nextKey++, title: "", agentProfileId: "", description: "", needs: [], extras: {} },
    ]);
  }

  protected handleRemove(row: ReplanRow): void {
    this.rows.update((rows) => rows.filter((other) => other.key !== row.key));
  }

  protected handleCancel(): void {
    this.handleClose();
  }

  protected handleClose(): void {
    if (this.busy()) return;
    this.open.set(false);
    this.closeEvent.emit();
  }

  protected handleBack(): void {
    this.page.set("edit");
    this.stale.set(false);
    this.error.set(null);
  }

  /** Asks the server for the difference; nothing is stored. */
  protected handleDifference(): void {
    const task = this.task();
    if (!task || this.busy()) return;
    const tasks = this.rows().map((row) => planTaskOfRow(row));
    this.busy.set(true);
    this.error.set(null);
    this.stale.set(false);
    this.api
      .previewTaskPlan(task.id, tasks)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (diff) => {
          this.busy.set(false);
          this.submitted = tasks;
          this.diff.set(diff);
          this.page.set("diff");
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  /** Applies the difference that was shown; a 409 asks to look again. */
  protected handleApply(): void {
    const task = this.task();
    const diff = this.diff();
    if (!task || !diff || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api
      .applyTaskPlan(task.id, this.submitted, diff.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.open.set(false);
          this.appliedEvent.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          if (statusOf(error) === 409) {
            this.page.set("edit");
            this.stale.set(true);
            return;
          }
          this.error.set(harnessErrorMessage(error));
        },
      });
  }

  /** Text of one line of a change: the field label and its before and after values. */
  protected changeLines(
    entry: PlanDiff["change"][number]
  ): readonly (ReplanChangeLine & { label: string })[] {
    return changeLineOf(entry.before, entry.after, (id) => this.agentName(id)).map((line) => ({
      ...line,
      label: this.translate.instant(FIELD_KEYS[line.field] ?? line.field),
    }));
  }

  /** Text of the agent, needs or other values of a task of the difference. */
  protected taskAgent(task: PlanTask): string {
    return this.agentName(task.agentProfileId);
  }

  protected taskNeeds(task: PlanTask): string {
    return (task.needs ?? []).join(", ");
  }

  private patchRow(key: number, patch: Partial<Omit<ReplanRow, "key" | "id">>): void {
    this.rows.update((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  private initialize(): void {
    this.page.set("edit");
    this.diff.set(null);
    this.stale.set(false);
    this.error.set(null);
    this.busy.set(false);
    this.submitted = [];
    this.nextKey = 0;
    const kept = this.kept();
    const fillFromPlan = (proposal: readonly PlanTask[]): void => {
      this.rows.set(
        proposal
          .filter((task) => !kept.includes(task.title))
          .map((task) => rowOfTask(task, this.nextKey++))
      );
    };
    const fillFromCurrent = (): void => {
      this.proposalOpen.set(false);
      this.rows.set(this.current().map((task) => rowOfTask(task, this.nextKey++)));
    };
    const task = this.task();
    if (!task) {
      fillFromCurrent();
      return;
    }
    this.api
      .taskThread(task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          const proposal = openProposalOf(page?.rows ?? []);
          if (proposal) {
            this.proposalOpen.set(true);
            fillFromPlan(proposal);
          } else {
            fillFromCurrent();
          }
        },
        error: () => fillFromCurrent(),
      });
  }
}

function textOf(event: unknown): string {
  const value =
    event && typeof event === "object" && "value" in event
      ? (event as { value?: unknown }).value
      : event;
  return value === null || value === undefined ? "" : String(value);
}

function statusOf(error: unknown): number | undefined {
  const candidate = error as { status?: unknown; code?: unknown } | null;
  const value = typeof candidate?.status === "number" ? candidate.status : candidate?.code;
  return typeof value === "number" ? value : undefined;
}

function rowOfTask(task: PlanTask, key: number): ReplanRow {
  const { id, title, agentProfileId, description, needs, ...extras } = task;
  return {
    key,
    ...(id ? { id } : {}),
    title: title ?? "",
    agentProfileId: agentProfileId ?? "",
    description: description ?? "",
    ...(needs === undefined ? {} : { needs: [...needs] }),
    extras,
  };
}

function planTaskOfRow(row: ReplanRow): PlanTask {
  const description = row.description.trim();
  return {
    ...row.extras,
    ...(row.id ? { id: row.id } : {}),
    title: row.title.trim(),
    ...(row.agentProfileId ? { agentProfileId: row.agentProfileId } : {}),
    ...(description ? { description } : {}),
    ...(row.needs === undefined
      ? {}
      : { needs: row.needs.map((need) => String(need).trim()).filter(Boolean) }),
  };
}

/** The plan of the last proposal row when no `step: "plan"` row came after it. */
function openProposalOf(
  rows: readonly { facts?: Record<string, string | number | boolean | string[]> }[]
): PlanTask[] | null {
  let proposal = -1;
  let applied = -1;
  rows.forEach((row, index) => {
    if (typeof row.facts?.["plan"] === "string") proposal = index;
    if (row.facts?.["step"] === "plan") applied = index;
  });
  if (proposal < 0 || proposal < applied) return null;
  const raw = rows[proposal].facts?.["plan"];
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PlanTask[]) : null;
  } catch {
    return null;
  }
}

/** Lines of the fields that differ between before and after. */
function changeLineOf(
  before: Partial<PlanTask>,
  after: Partial<PlanTask>,
  agentName: (id: string | undefined) => string
): ReplanChangeLine[] {
  const format = (field: string, value: unknown): string => {
    if (value === undefined || value === null) return "";
    if (Array.isArray(value)) return value.map((item) => String(item)).join(", ");
    if (field === "agentProfileId") return agentName(String(value));
    return String(value);
  };
  const lines: ReplanChangeLine[] = [];
  for (const key of Object.keys(after) as (keyof PlanTask)[]) {
    const field = String(key);
    const left = format(field, before[key]);
    const right = format(field, after[key]);
    if (left !== right) lines.push({ field, before: left, after: right });
  }
  return lines;
}
