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
 * list is open closes only that one. Every visual class comes from
 * {@link harnessNewWorkspaceDialogTheme}; the host palette follows {@link NgxMediaService}.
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
        next: (projects) =>
          this.projectsCatalog.set(Array.isArray(projects) ? projects : []),
        error: () => this.projectsCatalog.set([]),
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
   * @summary Calls `POST /workspaces`, optionally assigns the new workspace to
   * {@link newProjectId}, then closes the dialog and emits {@link createdEvent}.
   * Validation or request failures stay in the dialog through {@link createError}.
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
    const projectId = this.newProjectId();
    this.api
      .createWorkspace({ path, ...(title ? { title } : {}) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          const workspace = result.workspace;
          if (projectId) {
            this.api
              .assignProjectWorkspace(projectId, workspace.workspaceId)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({
                next: () => this.finishCreate(workspace),
                error: (error: unknown) => {
                  this.finishCreate(workspace);
                  this.createError.set(harnessErrorMessage(error));
                },
              });
            return;
          }
          this.finishCreate(workspace);
        },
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
}
