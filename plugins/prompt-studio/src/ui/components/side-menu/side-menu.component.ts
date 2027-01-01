/**
 * @module harness-prompt-studio/ui/components/side-menu
 * @description Side menu of Prompt Studio: project, search, prompts and datasets.
 * @summary Composes the library list, searchbar and core menu. Lists the prompts and datasets
 * of the chosen project with their counts, keeps only the names matching the search ignoring
 * case, creates prompts, and runs rename, duplicate and delete (with a confirmation window)
 * through the plugin transport. Only the confirmed delete sends `DELETE`.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfListComponent,
  DcfSearchbarComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import type {
  PromptStudioDatasetSummary,
  PromptStudioPromptSummary,
  PromptStudioVariablePair,
} from "../../../shared/contracts";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioSideMenuTheme,
  type IHarnessPromptStudioSideMenuTheme,
} from "./theme";
import type { IPromptStudioSideRow } from "../row/theme";
import { DcfHarnessPromptStudioProjectSettingsComponent } from "../project-settings/project-settings.component";

/** Rows asked of the library list at once: a side menu holds far fewer. */
const PAGE_LIMIT = 1000;

/** One open menu of a prompt row. */
interface IRowMenu {
  readonly id: string;
  readonly title: string;
  readonly anchor: HTMLElement | null;
}

/**
 * @description Side menu of Prompt Studio (`ngx-decaf-harness-prompt-studio-side-menu`)
 * @class DcfHarnessPromptStudioSideMenuComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-side-menu",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfInputFieldComponent,
    DcfListComponent,
    DcfSearchbarComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessPromptStudioProjectSettingsComponent,
  ],
  templateUrl: "./side-menu.component.html",
  styleUrl: "./side-menu.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioSideMenuComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioSideMenuTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioSideMenuTheme>(() =>
    mergeTheme<IHarnessPromptStudioSideMenuTheme>(harnessPromptStudioSideMenuTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-side-menu-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Projects the person may pick from. */
  readonly projects = input<readonly ProjectView[]>([]);
  /** The project whose prompts and datasets are shown. */
  readonly projectId = input<string | null>(null);
  /** Prompts of the chosen project. */
  readonly prompts = input<readonly PromptStudioPromptSummary[]>([]);
  /** Datasets of the chosen project. */
  readonly datasets = input<readonly PromptStudioDatasetSummary[]>([]);
  /** The prompt open in the editor. */
  readonly selectedPromptId = input<string | null>(null);
  /** Whether the lists are being read. */
  readonly loading = input(false);
  /** Read or action failure. */
  readonly error = input<string | null>(null);
  /** Stored variables of the chosen project, shown in the project panel. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Whether the project panel is open; the owner may also open it from the Variables tab. */
  readonly projectPanelOpen = model(false);

  /** Emitted when another project is chosen. */
  readonly projectChange = output<string>();
  /** Emitted when New Prompt is pressed. */
  readonly newPromptEvent = output<void>();
  /** Emitted when a prompt row is opened. */
  readonly openPromptEvent = output<string>();
  /** Emitted after a prompt was created, renamed, duplicated or deleted. */
  readonly changedEvent = output<void>();
  /** Emitted with the prompt deleted. */
  readonly deletedEvent = output<string>();
  /** Emitted after the project name or its variables were stored in the project panel. */
  readonly projectSavedEvent = output<{
    project?: ProjectView;
    variables?: PromptStudioVariablePair[];
  }>();

  protected readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Text of the search field. */
  protected readonly search = signal("");
  /** Prompt whose row menu is open. */
  protected readonly menu = signal<IRowMenu | null>(null);
  /** Prompt of the menu opened last: the menu emits its close before its select. */
  private readonly lastMenu = signal<{ id: string; title: string } | null>(null);
  /** Whether the rename window is open. */
  protected readonly renameOpen = signal(false);
  /** Name typed in the rename window. */
  protected readonly renameValue = signal("");
  /** Name refusals shown in the rename window. */
  protected readonly renameError = signal<string | null>(null);
  /** Prompt being renamed. */
  protected readonly renameTarget = signal<{ id: string } | null>(null);
  /** Prompt whose delete window is open. */
  protected readonly deleteTarget = signal<{ id: string; title: string } | null>(null);
  /** Whether the delete window is open. */
  protected readonly deleteOpen = signal(false);
  /** Refusals shown in the delete window. */
  protected readonly deleteError = signal<string | null>(null);
  /** A duplicate or other action failure. */
  protected readonly actionError = signal<string | null>(null);
  /** Whether a request is in flight. */
  protected readonly busy = signal(false);

  /** Item configuration of the library list: one row of this plugin. */
  readonly rowItem = { tag: "ngx-decaf-harness-prompt-studio-row" };
  /** Largest list read at once. */
  readonly pageLimit = PAGE_LIMIT;

  /** The project whose panel is shown: the one chosen in the select. */
  protected readonly currentProject = computed<ProjectView | null>(
    () => this.projects().find((project) => project.id === this.projectId()) ?? null
  );

  /** Opens the project panel. */
  protected openProjectPanel(): void {
    if (!this.currentProject()) return;
    this.projectPanelOpen.set(true);
  }

  /** Routes a stored project or variable change to the owner. */
  protected handleProjectSaved(payload: {
    project?: ProjectView;
    variables?: PromptStudioVariablePair[];
  }): void {
    this.projectSavedEvent.emit(payload);
    this.changedEvent.emit();
  }

  /** Options of the project select. */
  protected readonly projectOptions = computed(() =>
    this.projects().map((project) => ({ value: project.id, text: project.name }))
  );

  /** Prompt rows after the search. */
  protected readonly promptRecords = computed<IPromptStudioSideRow[][]>(() => [
    this.filtered(this.prompts()).map((prompt) => ({
      id: prompt.id,
      kind: "prompt" as const,
      name: prompt.name,
      count: prompt.completionCount,
      countKey: "completionsCount" as const,
    })),
  ]);

  /** Dataset rows after the search. */
  protected readonly datasetRecords = computed<IPromptStudioSideRow[][]>(() => [
    this.filtered(this.datasets()).map((dataset) => ({
      id: dataset.id,
      kind: "dataset" as const,
      name: dataset.name,
      count: dataset.itemCount,
      countKey: "itemsCount" as const,
    })),
  ]);

  /** Whether the search leaves no prompt. */
  protected readonly noPrompts = computed(() => this.promptRecords()[0].length === 0);
  /** Whether the search leaves no dataset. */
  protected readonly noDatasets = computed(() => this.datasetRecords()[0].length === 0);

  /** Rows of the open row menu. */
  protected readonly menuItems = computed<IHarnessMenuItem[]>(() => [
    { id: "rename", icon: "pencil", label: "harness.promptStudio.rename" },
    { id: "duplicate", icon: "copy", label: "harness.promptStudio.duplicate" },
    { id: "delete", icon: "trash", label: "harness.promptStudio.delete", danger: true, separatorBefore: true },
  ]);

  private filtered<T extends { name: string }>(rows: readonly T[]): T[] {
    const term = this.search().trim().toLocaleLowerCase();
    if (!term) return [...rows];
    return rows.filter((row) => row.name.toLocaleLowerCase().includes(term));
  }

  /** Emits the project chosen in the select. */
  protected handleProject(event: unknown): void {
    const value =
      typeof event === "string"
        ? event
        : (event as { value?: unknown; detail?: { value?: unknown } } | null)?.value ??
          (event as { detail?: { value?: unknown } } | null)?.detail?.value;
    if (typeof value === "string" && value.length) this.projectChange.emit(value);
  }

  /** Routes the row outputs the library list bubbles up. */
  protected handleRowEvent(event: unknown): void {
    const payload = event as
      | { name?: string; id?: string; kind?: "prompt" | "dataset"; title?: string; anchor?: HTMLElement | null }
      | null;
    if (!payload?.id) return;
    if (payload.name === "openEvent") {
      if (payload.kind === "prompt") this.openPromptEvent.emit(payload.id);
      return;
    }
    if (payload.name === "menuEvent" && payload.kind === "prompt") {
      const title = payload.title ?? "";
      this.lastMenu.set({ id: payload.id, title });
      this.menu.set({ id: payload.id, title, anchor: payload.anchor ?? null });
    }
  }

  /** Runs the row action chosen in the menu. */
  protected handleMenuSelect(item: IHarnessMenuItem): void {
    const open = this.menu() ?? this.lastMenu();
    this.menu.set(null);
    this.lastMenu.set(null);
    if (!open) return;
    if (item.id === "rename") {
      const summary = this.prompts().find((row) => row.id === open.id);
      this.renameValue.set(summary?.name ?? open.title);
      this.renameError.set(null);
      this.renameTarget.set({ id: open.id });
      this.renameOpen.set(true);
      return;
    }
    if (item.id === "duplicate") {
      void this.duplicate(open.id);
      return;
    }
    if (item.id === "delete") {
      this.deleteTarget.set({ id: open.id, title: open.title });
      this.deleteError.set(null);
      this.deleteOpen.set(true);
    }
  }

  /** Keeps the name typed in the rename window. */
  protected handleRenameInput(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.renameValue.set(value === null || value === undefined ? "" : String(value));
  }

  /** Confirms the rename of the chosen prompt. */
  protected async saveRename(): Promise<void> {
    const target = this.renameTarget();
    if (!target) return;
    const name = this.renameValue().trim();
    if (!name.length) {
      this.renameError.set(this.translate.instant("harness.promptStudio.nameRequired"));
      return;
    }
    this.busy.set(true);
    try {
      const current = await this.transport.getPrompt(target.id);
      await this.transport.patchPrompt(target.id, { name, revision: current.revision });
      this.renameOpen.set(false);
      this.renameTarget.set(null);
      this.changedEvent.emit();
    } catch (error) {
      this.renameError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Discards the rename. */
  protected cancelRename(): void {
    this.renameOpen.set(false);
    this.renameTarget.set(null);
    this.renameError.set(null);
  }

  /** Copies the chosen prompt. */
  protected async duplicate(id: string): Promise<void> {
    this.actionError.set(null);
    this.busy.set(true);
    try {
      await this.transport.duplicatePrompt(id);
      this.changedEvent.emit();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Confirms the delete of the chosen prompt. */
  protected async confirmDelete(): Promise<void> {
    const target = this.deleteTarget();
    if (!target) return;
    this.deleteError.set(null);
    this.busy.set(true);
    try {
      await this.transport.deletePrompt(target.id);
      this.deleteOpen.set(false);
      this.deleteTarget.set(null);
      this.deletedEvent.emit(target.id);
      this.changedEvent.emit();
    } catch (error) {
      this.deleteError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Discards the delete: nothing is sent. */
  protected cancelDelete(): void {
    this.deleteOpen.set(false);
    this.deleteTarget.set(null);
    this.deleteError.set(null);
  }
}
