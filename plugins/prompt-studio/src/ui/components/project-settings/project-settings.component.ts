/**
 * @module harness-prompt-studio/ui/components/project-settings
 * @description Project panel of Prompt Studio: project name, id, creation date and variables
 * with add, edit and delete.
 * @summary Saving the name sends `PATCH /projects/:id`; saving the variables reads the current
 * server list and sends `PUT /prompt-studio/projects/:id/variables` with only the intended change
 * (variables added, edited or removed against the list shown) applied on top of it, so a variable
 * another tab added meanwhile is kept. A name outside the variable syntax, a duplicate or a blank
 * name is refused on the screen and nothing is sent.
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
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  DcfDialogComponent,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioImportNotice,
  PromptStudioVariablePair,
} from "../../../shared/contracts";
import { isTemplateVarName } from "../../../shared/template";
import { promptStudioDownloadFile } from "../../helpers/download";
import { promptStudioErrorMessage } from "../../helpers/error";
import { promptStudioDate } from "../../helpers/format";
import { promptStudioLanguage } from "../../helpers/language";
import {
  openPromptStudioProjectPicker,
  promptStudioImportNoticeText,
  promptStudioImportProjectFile,
  type IPromptStudioImportOutcome,
} from "../../helpers/project-import";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioProjectSettingsTheme,
  type IHarnessPromptStudioProjectSettingsTheme,
} from "./theme";

/**
 * @description Project panel (`ngx-decaf-harness-prompt-studio-project-settings`)
 * @class DcfHarnessPromptStudioProjectSettingsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-project-settings",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfDialogComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./project-settings.component.html",
  styleUrl: "./project-settings.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioProjectSettingsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioProjectSettingsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioProjectSettingsTheme>(() =>
    mergeTheme<IHarnessPromptStudioProjectSettingsTheme>(
      harnessPromptStudioProjectSettingsTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-project-settings-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The project shown. */
  readonly project = input<ProjectView | null>(null);
  /** Stored variables of the project. */
  readonly variables = input<Record<string, string>>({});
  /** Whether the controls are disabled (another project is loading). */
  readonly disabled = input(false);

  /** Emitted after the name or the variables were stored. */
  readonly savedEvent = output<{
    project?: ProjectView;
    variables?: PromptStudioVariablePair[];
  }>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);

  /** Name typed in the name field. */
  protected readonly nameDraft = signal("");
  /** Variables being edited, in stored order. */
  protected readonly variableDrafts = signal<PromptStudioVariablePair[]>([]);
  /** Names whose value is being edited. */
  protected readonly editing = signal<Set<string>>(new Set());
  /** New variable name typed in the add row. */
  protected readonly newName = signal("");
  /** New variable value typed in the add row. */
  protected readonly newValue = signal("");
  /** Refusal of the name or of the variables. */
  protected readonly error = signal<string | null>(null);
  /** Whether a request is in flight. */
  protected readonly busy = signal(false);
  /** Whether the export project confirmation is open. */
  protected readonly exportOpen = signal(false);
  /** Whether a project export or import is in flight. */
  protected readonly fileBusy = signal(false);
  /** Refusal or result of the last project file operation. */
  protected readonly importError = signal<string | null>(null);
  /** Result of the last import, shown with its counts and kept variables. */
  protected readonly importOutcome = signal<IPromptStudioImportOutcome | null>(null);

  /** Creation date of the project, written in the active language. */
  protected readonly createdOn = computed(() => {
    const project = this.project();
    if (!project) return "";
    return promptStudioDate(project.createdAt, this.language());
  });

  constructor() {
    effect(() => {
      const project = this.project();
      const variables = this.variables() ?? {};
      untracked(() => {
        this.nameDraft.set(project?.name ?? "");
        this.variableDrafts.set(
          Object.entries(variables).map(([name, value]) => ({ name, value }))
        );
        this.editing.set(new Set());
      });
    });
  }

  /** Keeps the project name typed. */
  protected handleNameInput(event: unknown): void {
    this.nameDraft.set(readInput(event));
  }

  /** Stores the project name through `PATCH /projects/:id`. */
  protected async saveName(): Promise<void> {
    const project = this.project();
    if (!project || this.disabled() || this.busy()) return;
    const name = this.nameDraft().trim();
    this.error.set(null);
    if (!name.length) {
      this.error.set(this.translate.instant("harness.promptStudio.nameRequired"));
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.transport.updateProject(project.id, { name });
      this.savedEvent.emit({ project: updated ?? { ...project, name } });
    } catch (failure) {
      this.error.set(
        promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Opens the confirmation asking whether completions go into the project file. */
  protected requestExportProject(): void {
    const project = this.project();
    if (!project || this.disabled() || this.fileBusy()) return;
    this.importError.set(null);
    this.exportOpen.set(true);
  }

  /** Exports the project, with or without completions, and downloads the answered file. */
  protected async exportProject(withCompletions: boolean): Promise<void> {
    const project = this.project();
    if (!project || this.disabled() || this.fileBusy()) return;
    this.importError.set(null);
    this.fileBusy.set(true);
    try {
      const file = await this.transport.exportProject(project.id, {
        completions: withCompletions,
      });
      promptStudioDownloadFile(file);
      this.exportOpen.set(false);
    } catch (failure) {
      this.error.set(
        promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
      );
      this.exportOpen.set(false);
    } finally {
      this.fileBusy.set(false);
    }
  }

  /** Opens the browser file picker for a project file. */
  protected openImport(): void {
    const project = this.project();
    if (!project || this.disabled() || this.fileBusy()) return;
    openPromptStudioProjectPicker((file) => void this.importFile(file));
  }

  /** Translated line of one import notice. */
  protected noticeText(notice: PromptStudioImportNotice): string {
    return promptStudioImportNoticeText(this.translate, notice);
  }

  /** Imports one picked project file, shows its counts and refreshes the stored variables. */
  protected async importFile(file: File): Promise<void> {
    const project = this.project();
    if (!project || this.disabled() || this.fileBusy()) return;
    this.error.set(null);
    this.importError.set(null);
    this.fileBusy.set(true);
    try {
      const outcome = await promptStudioImportProjectFile(
        this.transport,
        project.id,
        file,
        this.translate.instant("harness.promptStudio.importProject.invalidJson")
      );
      this.importOutcome.set(outcome);
      const variables = await this.transport.getProjectVariables(project.id).catch(() => []);
      const pairs = Array.isArray(variables) ? variables : [];
      this.variableDrafts.set(pairs.map((row) => ({ ...row })));
      this.editing.set(new Set());
      this.savedEvent.emit({ variables: pairs });
    } catch (failure) {
      this.importError.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.importProject.error")
        )
      );
    } finally {
      this.fileBusy.set(false);
    }
  }

  /** Keeps the value typed in a variable row. */
  protected handleVariableInput(name: string, event: unknown): void {
    const value = readInput(event);
    this.variableDrafts.update((rows) =>
      rows.map((row) => (row.name === name ? { ...row, value } : row))
    );
  }

  /** Keeps the name of the new variable. */
  protected handleNewName(event: unknown): void {
    this.newName.set(readInput(event));
  }

  /** Keeps the value of the new variable. */
  protected handleNewValue(event: unknown): void {
    this.newValue.set(readInput(event));
  }

  /** Opens the value of a variable row for editing. */
  protected edit(name: string): void {
    if (this.disabled()) return;
    const next = new Set(this.editing());
    next.add(name);
    this.editing.set(next);
  }

  /** Removes a variable from the draft list. */
  protected remove(name: string): void {
    if (this.disabled()) return;
    this.error.set(null);
    this.variableDrafts.update((rows) => rows.filter((row) => row.name !== name));
    const next = new Set(this.editing());
    next.delete(name);
    this.editing.set(next);
  }

  /** Adds the typed variable to the draft list after checking its name. */
  protected addVariable(): void {
    if (this.disabled()) return;
    const name = this.newName().trim();
    this.error.set(null);
    if (!isTemplateVarName(name)) {
      this.error.set(this.translate.instant("harness.promptStudio.projectSettings.badName"));
      return;
    }
    if (this.variableDrafts().some((row) => row.name === name)) {
      this.error.set(this.translate.instant("harness.promptStudio.projectSettings.duplicateName"));
      return;
    }
    this.variableDrafts.update((rows) => [...rows, { name, value: this.newValue() }]);
    this.newName.set("");
    this.newValue.set("");
  }

  /**
   * Stores the variable changes through `PUT /prompt-studio/projects/:id/variables`. The PUT
   * replaces the whole list, so only the intended change (variables added, edited or removed
   * against the list shown) is applied on top of the current server list, and a variable another
   * tab added meanwhile is kept.
   */
  protected async saveVariables(): Promise<void> {
    const project = this.project();
    if (!project || this.disabled() || this.busy()) return;
    this.error.set(null);
    for (const row of this.variableDrafts()) {
      if (!isTemplateVarName(row.name)) {
        this.error.set(this.translate.instant("harness.promptStudio.projectSettings.badName"));
        return;
      }
    }
    this.busy.set(true);
    try {
      const original = this.variables() ?? {};
      const drafts = this.variableDrafts().map((row) => ({ name: row.name, value: row.value }));
      const draftNames = new Set(drafts.map((row) => row.name));
      const removed = Object.keys(original).filter((name) => !draftNames.has(name));
      const changed = drafts.filter(
        (row) =>
          !Object.prototype.hasOwnProperty.call(original, row.name) ||
          original[row.name] !== row.value
      );
      const current = await this.transport.getProjectVariables(project.id);
      const merged = new Map<string, string>();
      for (const pair of Array.isArray(current) ? current : []) {
        merged.set(pair.name, pair.value);
      }
      for (const name of removed) merged.delete(name);
      for (const row of changed) merged.set(row.name, row.value);
      const pairs = [...merged.entries()].map(([name, value]) => ({ name, value }));
      const saved = await this.transport.putProjectVariables(project.id, pairs);
      const variables = Array.isArray(saved) ? saved : pairs;
      this.variableDrafts.set(variables.map((row) => ({ ...row })));
      this.editing.set(new Set());
      this.savedEvent.emit({ variables });
    } catch (failure) {
      this.error.set(
        promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }
}

/** Value of an input event, as a string. */
function readInput(event: unknown): string {
  const value =
    event && typeof event === "object" && "value" in event
      ? (event as { value?: unknown }).value
      : event;
  return value === null || value === undefined ? "" : String(value);
}
