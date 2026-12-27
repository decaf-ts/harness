/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/harness-new-workspace-dialog.component
 * @description Harness new-workspace dialog. See the class JSDoc below.
 */
import { CommonModule } from "@angular/common";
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
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type { ProjectView, WorkspacePickerEntry, WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import type { IHarnessNewWorkspaceDialogTheme } from "./theme";
import { harnessNewWorkspaceDialogTheme } from "./theme";

/**
 * @description Harness new-workspace dialog (`ngx-decaf-harness-new-workspace-dialog`).
 * @summary Modal form that registers a real folder on disk as a workspace
 * (`POST /workspaces`), optionally assigns it to a project, and offers a
 * server-side folder browser that can create directories. Extracted from
 * `HarnessWorkspacesPage` so the home list and the page share one dialog.
 * The host binds `[(open)]`; opening resets the form, loads the project
 * catalog and moves focus into the dialog; closing returns focus to the
 * element that had it. A successful creation closes the dialog and emits
 * {@link createdEvent} with the created workspace; a submit without a path
 * keeps the dialog open and shows an inline error tied to the path input; Cancel, Escape and a
 * backdrop click close it and emit {@link closeEvent}. Every visual class
 * comes from {@link harnessNewWorkspaceDialogTheme}; the host palette follows
 * {@link NgxMediaService}.
 * @class DcfHarnessNewWorkspaceDialogComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-new-workspace-dialog",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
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
  /** Whether the current Escape started while an inner select list was open. */
  private escapeClosesInnerList = false;
  /** Element focused before the dialog opened; focus returns to it on close. */
  private returnFocus: HTMLElement | null = null;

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
  /** Whether the server-side folder picker is open inside the dialog. */
  readonly browseOpen = signal(false);
  /** Absolute path currently listed by the folder picker. */
  readonly browsePath = signal("");
  /** Directory entries shown by the folder picker. */
  readonly browseEntries = signal<WorkspacePickerEntry[]>([]);
  /** `true` while the picker listing request is in flight. */
  readonly browseLoading = signal(false);
  /** `true` while picker folder creation is in flight. */
  readonly browseBusy = signal(false);
  /** Last folder-picker failure, or `null`. */
  readonly browseError = signal<string | null>(null);
  /** New folder name typed in the picker create row. */
  readonly newFolderName = signal("");

  /** Uid-derived id of the dialog title. */
  readonly dialogTitleId = computed(() => `${this.uid()}-new-workspace-title`);
  /** Whether a submit was attempted without a folder path. */
  readonly pathMissing = signal(false);

  /** Uid-derived id of the missing-path error line. */
  readonly pathErrorId = computed(() => `${this.uid()}-new-workspace-path-error`);
  /** Uid-derived id of the path input. */
  readonly pathInputId = computed(() => `${this.uid()}-new-workspace-path`);
  /** Uid-derived id of the title input. */
  readonly titleInputId = computed(
    () => `${this.uid()}-new-workspace-title-input`
  );
  /** Uid-derived id of the project select combobox. */
  readonly projectSelectId = computed(
    () => `${this.uid()}-new-workspace-project`
  );
  /** Uid-derived id of the browser new-folder input. */
  readonly folderNameInputId = computed(
    () => `${this.uid()}-new-workspace-folder-name`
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
      const isOpen = this.open();
      untracked(() => (isOpen ? this.handleOpened() : this.handleClosed()));
    });
  }

  /**
   * @description Reset the form, load the project catalog and focus the dialog.
   * @summary Runs each time {@link open} becomes `true`.
   * @returns {void}
   * @method
   */
  private handleOpened(): void {
    this.createError.set(null);
    this.pathMissing.set(false);
    this.newTitle.set("");
    this.newPath.set("");
    this.newProjectId.set("");
    this.browseOpen.set(false);
    this.browseEntries.set([]);
    this.browseError.set(null);
    this.newFolderName.set("");
    this.loadProjectCatalog();
    const active = this.host.nativeElement.ownerDocument?.activeElement;
    this.returnFocus = active instanceof HTMLElement ? active : null;
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        // Top layer: an ancestor transform or the Ionic page cannot clip the scrim.
        const overlay = root.querySelector<HTMLElement>("[popover]");
        if (typeof overlay?.showPopover === "function" && !overlay.matches(":popover-open")) {
          overlay.showPopover();
        }
        const dialog = root.querySelector<HTMLElement>('[role="dialog"]');
        // ponytail: ngx-decaf-select closes its list on Escape without preventDefault, so the
        // capture phase records whether a list was open before the select handles the key.
        dialog?.addEventListener(
          "keydown",
          (event) => {
            if (event.key === "Escape") {
              this.escapeClosesInnerList = !!dialog.querySelector('[role="listbox"]');
            }
          },
          true
        );
        dialog?.focus();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Return focus to the element that opened the dialog.
   * @returns {void}
   * @method
   */
  private handleClosed(): void {
    const target = this.returnFocus;
    this.returnFocus = null;
    if (target?.isConnected) target.focus();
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
    this.browseOpen.set(false);
    this.createError.set(null);
    this.closeEvent.emit();
  }

  /**
   * @description Close the dialog when its backdrop itself is clicked.
   * @param {MouseEvent} event - the backdrop click event.
   * @returns {void}
   * @method
   */
  handleOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.handleCancel();
  }

  /**
   * @description Handle dialog keyboard shortcuts.
   * @summary Escape closes the folder picker first when it is open and
   * otherwise cancels the dialog; an Escape already handled by an inner
   * control (an open select list) is left alone. Tab and Shift+Tab wrap
   * inside the dialog so focus never reaches the page behind the scrim.
   * @param {KeyboardEvent} event - the keydown event from the dialog.
   * @returns {void}
   * @method
   */
  handleDialogKeydown(event: KeyboardEvent): void {
    if (event.key === "Tab") {
      this.wrapFocus(event);
      return;
    }
    if (event.key === "Escape") {
      const innerList = this.escapeClosesInnerList || event.defaultPrevented;
      this.escapeClosesInnerList = false;
      if (innerList) return;
      event.preventDefault();
      if (this.browseOpen()) this.browseOpen.set(false);
      else this.handleCancel();
    }
  }

  /**
   * @description Keep Tab focus inside the dialog.
   * @param {KeyboardEvent} event - the Tab keydown event.
   * @returns {void}
   * @method
   */
  private wrapFocus(event: KeyboardEvent): void {
    const dialog = event.currentTarget as HTMLElement | null;
    const focusable = Array.from(
      dialog?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
      ) ?? []
    ).filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = dialog?.ownerDocument.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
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
    this.browseOpen.set(false);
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
   * @description Open the folder picker inside the dialog.
   * @summary Lists the currently typed path when present, otherwise lets the
   * server choose its configured root.
   * @returns {void}
   * @method
   */
  handleOpenBrowser(): void {
    this.browseOpen.set(true);
    this.browseError.set(null);
    this.loadBrowser(this.newPath().trim() || undefined);
  }

  /**
   * @description List one directory in the folder picker.
   * @summary Keeps only directory entries so the picker only navigates folders;
   * failures are stored in {@link browseError}.
   * @param {string} [path] - absolute directory to list.
   * @returns {void}
   * @method
   */
  loadBrowser(path?: string): void {
    this.browseLoading.set(true);
    this.browseError.set(null);
    this.api
      .workspacePickerList(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (listing) => {
          this.browsePath.set(listing.path);
          this.browseEntries.set(
            (listing.entries ?? []).filter(
              (entry) => entry.type === "directory"
            )
          );
          this.browseLoading.set(false);
        },
        error: (error: unknown) => {
          this.browseError.set(harnessErrorMessage(error));
          this.browseLoading.set(false);
        },
      });
  }

  /**
   * @description Navigate into a directory entry in the folder picker.
   * @param {WorkspacePickerEntry} entry - the picker entry to open; non-directory
   * entries are ignored.
   * @returns {void}
   * @method
   */
  handleBrowseInto(entry: WorkspacePickerEntry): void {
    if (entry.type !== "directory") return;
    const base = this.browsePath().replace(/\/+$/, "");
    this.loadBrowser(`${base}/${entry.name}`);
  }

  /**
   * @description Move the folder picker to the parent directory.
   * @summary No-op at the filesystem root.
   * @returns {void}
   * @method
   */
  handleBrowseUp(): void {
    const current = this.browsePath().replace(/\/+$/, "");
    if (!current || current === "/") return;
    const index = current.lastIndexOf("/");
    this.loadBrowser(index <= 0 ? "/" : current.slice(0, index));
  }

  /**
   * @description Choose the picker's current directory as the workspace path.
   * @param {string} path - absolute directory path to copy into {@link newPath}.
   * @returns {void}
   * @method
   */
  handleUseFolder(path: string): void {
    if (!path) return;
    this.newPath.set(path);
    this.pathMissing.set(false);
    this.browseOpen.set(false);
  }

  /**
   * @description Create a new folder under the picker's current directory.
   * @summary Calls the picker create endpoint with {@link newFolderName}, then
   * reloads the listing at the returned path and clears the name input.
   * @returns {void}
   * @method
   */
  handleCreateFolder(): void {
    const name = this.newFolderName().trim();
    if (!name || !this.browsePath() || this.browseBusy()) return;
    this.browseBusy.set(true);
    this.browseError.set(null);
    this.api
      .workspacePickerCreate(this.browsePath(), name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.browseBusy.set(false);
          this.newFolderName.set("");
          this.loadBrowser(created || this.browsePath());
        },
        error: (error: unknown) => {
          this.browseBusy.set(false);
          this.browseError.set(harnessErrorMessage(error));
        },
      });
  }
}
