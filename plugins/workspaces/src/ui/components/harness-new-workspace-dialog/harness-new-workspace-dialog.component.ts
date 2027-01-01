/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/harness-new-workspace-dialog.component
 * @description Harness new-workspace dialog. See the class JSDoc below.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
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
  AngularEngineKeys,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfHarnessModalComponent,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type { ProjectView, WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessFolderFieldComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessNewWorkspaceDialogTheme } from "./theme";
import { harnessNewWorkspaceDialogTheme } from "./theme";

/**
 * @description Harness new-workspace dialog (`ngx-decaf-harness-new-workspace-dialog`).
 * @summary Modal form, drawn in `ngx-decaf-harness-modal`, that registers a real folder on disk as a
 * workspace (`POST /workspaces`), optionally assigns it to a project, and offers the shared folder
 * field of the core (`ngx-decaf-harness-folder-field`) with its server-side folder tree and
 * creation. The host binds `[(open)]`; opening resets the form and loads the project catalog; the
 * modal owns the overlay, focus, Escape, Tab order, backdrop and focus return. A successful
 * creation closes the dialog and emits {@link createdEvent} with the created workspace; a submit
 * without a path keeps the dialog open and shows an inline error tied to the path input; Cancel,
 * Escape and a backdrop click close it and emit {@link closeEvent}. Escape while the project select
 * list is open closes only that one. Opening preselects the Default project (`id: "default"`) when
 * the catalog has it not archived; an archived Default or an unreadable catalog leaves "No project".
 * When the path is committed (typed and left, or chosen from the folder tree or chooser) the dialog
 * asks the server for the project it suggests, fills the project select unless the person already
 * chose one by hand, and shows why under the select (a `default` suggestion shows Default with no
 * reason line). Create names `projectId` only when the person chose a project by hand (`null` for
 * "No project") or a `folder` or `repository` suggestion is shown; otherwise it omits it and the
 * server applies the rule. Every visual class comes from {@link harnessNewWorkspaceDialogTheme};
 * the host palette follows {@link NgxMediaService}.
 * @class DcfHarnessNewWorkspaceDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-new-workspace-dialog",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessFolderFieldComponent,
  ],
  templateUrl: "./harness-new-workspace-dialog.component.html",
  styleUrl: "./harness-new-workspace-dialog.component.scss",
})
export class DcfHarnessNewWorkspaceDialogComponent implements IDecafComponent {
  /** Theme slots of the new-workspace dialog. */
  readonly theme: IHarnessNewWorkspaceDialogTheme =
    harnessNewWorkspaceDialogTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  /** Whether the current Escape started while the project select list was open. */
  private escapeClosesInnerList = false;

  /** Caller-provided classes (kept for the `IDecafComponent` surface). */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(
    `dcf-harness-new-workspace-dialog-${generateRandomValue()}`
  );
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open; two-way bound by the host. */
  readonly open = model(false);

  /**
   * Emitted with the created workspace after a successful creation.
   * @event createdEvent
   */
  readonly createdEvent = output<WorkspaceView>();
  /**
   * Emitted when the dialog closes without creating (Cancel, Escape, backdrop).
   * @event closeEvent
   */
  readonly closeEvent = output<void>();

  /** Project options shown in the project selector. */
  readonly projectsCatalog = signal<ProjectView[]>([]);
  /** Optional title typed in the dialog. */
  readonly newTitle = signal("");
  /** Folder path typed or selected for the new workspace. */
  readonly newPath = signal("");
  /** Project id selected for the new workspace, or `""` for none. */
  readonly newProjectId = signal("");
  /** `true` while a workspace creation request is in flight. */
  readonly creating = signal(false);
  /** Last creation failure, or `null`. */
  readonly createError = signal<string | null>(null);
  /** Why the suggested project was filled in the select (`folder` or `repository`), or `null` when no reason line is shown. */
  readonly projectSuggestionReason = signal<"folder" | "repository" | null>(null);

  /** Whether the person picked the project by hand; a suggestion never changes it then. */
  private projectChosenByHand = false;
  /** Latest suggestion request; an answer for an older path is dropped. */
  private suggestSeq = 0;

  /** Whether a submit was attempted without a folder path. */
  readonly pathMissing = signal(false);

  /** Uid-derived id of the title input. */
  readonly titleInputId = computed(
    () => `${this.uid()}-new-workspace-title-input`
  );
  /** Uid-derived id of the project select combobox. */
  readonly projectSelectId = computed(
    () => `${this.uid()}-new-workspace-project`
  );

  /** Select options of the project picker: the "no project" entry plus the loaded catalog. */
  readonly projectOptions = computed<{ value: string; text: string }[]>(() => [
    {
      value: "",
      text: this.translate.instant("harness.workspaces.field.noProject"),
    },
    ...this.projectsCatalog().map((project) => ({
      value: project.id,
      text: `${project.name} (${project.key})`,
    })),
  ]);

  /** Short line under the project select saying why the project was suggested, or `""`. */
  readonly projectSuggestionNote = computed(() => {
    const reason = this.projectSuggestionReason();
    if (!reason) return "";
    const project = this.projectsCatalog().find(
      (entry) => entry.id === this.newProjectId()
    );
    if (!project) return "";
    const key =
      reason === "folder"
        ? "harness.workspaces.field.projectInsideFolder"
        : "harness.workspaces.field.projectSameOwner";
    return this.translate.instant(key, { name: project.name });
  });

  /** Id of the Default project when the catalog has it not archived, else `""`. */
  private defaultProjectId(): string {
    const row = this.projectsCatalog().find((entry) => entry.id === "default");
    return row && row.archivedAt === undefined ? row.id : "";
  }

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.resetForm());
    });
    // ponytail: ngx-decaf-select closes its list on Escape without preventDefault, so the
    // capture phase records whether a list was open before the select handles the key.
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const capture = (event: Event): void => {
          const key = (event as KeyboardEvent).key;
          if (key !== "Escape") return;
          this.escapeClosesInnerList = !!host.querySelector('[role="listbox"]');
        };
        const bubble = (event: Event): void => {
          const keyboard = event as KeyboardEvent;
          if (keyboard.key !== "Escape") return;
          const inner = this.escapeClosesInnerList;
          this.escapeClosesInnerList = false;
          if (inner && !keyboard.defaultPrevented) keyboard.preventDefault();
        };
        host.addEventListener("keydown", capture, true);
        host.addEventListener("keydown", bubble);
        this.destroyRef.onDestroy(() => {
          host.removeEventListener("keydown", capture, true);
          host.removeEventListener("keydown", bubble);
        });
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Reset the form and load the project catalog
   * @summary Runs each time {@link open} becomes `true`.
   * @returns {void}
   * @method
   */
  private resetForm(): void {
    this.createError.set(null);
    this.pathMissing.set(false);
    this.newTitle.set("");
    this.newPath.set("");
    this.newProjectId.set("");
    this.projectSuggestionReason.set(null);
    this.projectChosenByHand = false;
    this.suggestSeq += 1;
    this.escapeClosesInnerList = false;
    this.loadProjectCatalog();
  }

  /**
   * @description Load projects for the selector.
   * @summary A failure clears the catalog so the dialog still allows a
   * workspace without a project.
   * @returns {void}
   * @method
   */
  private loadProjectCatalog(): void {
    this.api
      .projects()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (projects) => {
          this.projectsCatalog.set(Array.isArray(projects) ? projects : []);
          if (!this.projectChosenByHand && !this.newProjectId()) {
            this.newProjectId.set(this.defaultProjectId());
          }
        },
        error: () => {
          this.projectsCatalog.set([]);
          if (!this.projectChosenByHand) this.dropProjectSuggestion();
        },
      });
  }

  /**
   * @description Close the dialog without creating anything.
   * @summary No-op while a creation request is in flight; emits {@link closeEvent}.
   * @returns {void}
   * @method
   */
  handleCancel(): void {
    if (this.creating()) return;
    this.open.set(false);
    this.createError.set(null);
    this.closeEvent.emit();
  }

  /**
   * @description Create a workspace from the dialog's folder path.
   * @summary Calls `POST /workspaces` with `projectId` only when the person
   * chose a project by hand (`null` for "No project") or a `folder` or
   * `repository` suggestion is shown; otherwise `projectId` is omitted and the
   * server applies the rule. Then closes the dialog and emits
   * {@link createdEvent}. Validation or request failures stay in the dialog
   * through {@link createError}. Create waits for no suggestion.
   * @returns {void}
   * @method
   */
  handleSubmit(): void {
    const path = this.newPath().trim();
    if (this.creating()) return;
    if (!path) {
      this.pathMissing.set(true);
      return;
    }
    this.creating.set(true);
    this.createError.set(null);
    const title = this.newTitle().trim();
    const projectId = this.projectIdForCreate();
    this.api
      .createWorkspace({
        path,
        ...(title ? { title } : {}),
        ...(projectId !== undefined ? { projectId } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.finishCreate(result.workspace),
        error: (error: unknown) => {
          this.creating.set(false);
          this.createError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Complete a successful workspace creation.
   * @param {WorkspaceView} workspace - the created workspace descriptor.
   * @returns {void}
   * @method
   */
  private finishCreate(workspace: WorkspaceView): void {
    this.creating.set(false);
    this.open.set(false);
    this.createdEvent.emit(workspace);
  }

  /**
   * @description Store the typed folder path and clear the missing-path error.
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @returns {void}
   * @method
   */
  handlePathInput(value: unknown): void {
    this.newPath.set((value ?? "").toString());
    if (this.newPath().trim()) this.pathMissing.set(false);
  }

  /**
   * @description Take the committed folder path and ask for its project suggestion.
   * @summary Runs when the person leaves the typed path and when a folder is chosen from the tree or
   * the chooser. Nothing changes when the person already chose a project by hand.
   * @param {unknown} value - path from the folder field `changeEvent`.
   * @returns {void}
   * @method
   */
  handlePathCommit(value: unknown): void {
    const path = (value ?? "").toString();
    this.newPath.set(path);
    if (path.trim()) this.pathMissing.set(false);
    this.askProjectSuggestion(path.trim());
  }

  /**
   * @description Take the project chosen by hand.
   * @summary From here on a suggestion never changes the select, and the suggestion line goes away.
   * @param {unknown} value - selected project id, or `""` for "No project".
   * @returns {void}
   * @method
   */
  handleProjectChange(value: unknown): void {
    this.projectChosenByHand = true;
    this.suggestSeq += 1;
    this.projectSuggestionReason.set(null);
    this.newProjectId.set((value ?? "").toString());
  }

  /**
   * @description Ask the server for the project suggested for a path and apply the answer.
   * @summary A `default` suggestion selects Default with no reason line; another suggestion is
   * shown with its reason line. No suggestion or a failed request returns to Default.
   * @param {string} path - trimmed folder path.
   * @returns {void}
   * @private
   */
  private askProjectSuggestion(path: string): void {
    const seq = ++this.suggestSeq;
    if (this.projectChosenByHand) return;
    if (!path) {
      this.dropProjectSuggestion();
      return;
    }
    this.api
      .projectSuggestion(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (suggestion) => {
          if (seq !== this.suggestSeq || this.projectChosenByHand) return;
          if (suggestion?.projectId) {
            if (suggestion.reason === "default") {
              this.projectSuggestionReason.set(null);
              const known =
                this.projectsCatalog().some(
                  (entry) =>
                    entry.id === suggestion.projectId &&
                    entry.archivedAt === undefined
                ) || this.defaultProjectId() === suggestion.projectId;
              this.newProjectId.set(
                known ? suggestion.projectId : this.defaultProjectId()
              );
            } else {
              this.newProjectId.set(suggestion.projectId);
              this.projectSuggestionReason.set(suggestion.reason);
            }
          } else {
            this.dropProjectSuggestion();
          }
        },
        error: () => {
          if (seq !== this.suggestSeq || this.projectChosenByHand) return;
          this.dropProjectSuggestion();
        },
      });
  }

  /** Clears the suggestion line and returns the select to Default unless a project was chosen by hand. */
  private dropProjectSuggestion(): void {
    this.projectSuggestionReason.set(null);
    if (!this.projectChosenByHand) {
      this.newProjectId.set(this.defaultProjectId());
    }
  }

  /**
   * `projectId` of the create request: chosen by hand (`null` for "No project"), or a shown
   * `folder` or `repository` suggestion; `undefined` to omit it and let the server apply the rule.
   * @returns {string | null | undefined} the request's project choice.
   * @private
   */
  private projectIdForCreate(): string | null | undefined {
    if (this.projectChosenByHand) return this.newProjectId() || null;
    if (this.projectSuggestionReason() && this.newProjectId()) {
      return this.newProjectId();
    }
    return undefined;
  }
}
