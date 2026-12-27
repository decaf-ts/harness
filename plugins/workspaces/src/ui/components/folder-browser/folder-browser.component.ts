/**
 * @module harness-workspaces/ui/components/folder-browser/folder-browser.component
 * @description Server-side folder browser of the workspaces plugin. See the class JSDoc below.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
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
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HarnessUiApi, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type { WorkspacePickerEntry } from "@decaf-ts/harness-core/ui/common";
import { folderBrowserTheme } from "./theme";
import type { IFolderBrowserTheme } from "./theme";

/**
 * @description Server-side folder browser (`ngx-decaf-harness-workspaces-folder-browser`).
 * @summary Lists folders only, starting at {@link path} or at the root the server chooses; a folder
 * can be entered, created and chosen. The new-workspace dialog and the onboarding workspace step
 * both draw this one component. "Use this folder" emits {@link useEvent} with the listed path and
 * Escape emits {@link closeEvent} without closing a host dialog or window. The parent owns whether
 * the browser is on screen and what the chosen folder fills.
 * @class DcfHarnessWorkspacesFolderBrowserComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-folder-browser",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, DcfButtonComponent, DcfInputFieldComponent, DcfLabelComponent, DcfTranslatePipe],
  templateUrl: "./folder-browser.component.html",
  styleUrl: "./folder-browser.component.scss",
})
export class DcfHarnessWorkspacesFolderBrowserComponent implements OnInit {
  /** Theme slots of the folder browser. */
  readonly theme: IFolderBrowserTheme = folderBrowserTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Folder path to list first; empty lets the server choose its root. */
  readonly path = input("");
  /** New folder name typed in the create row; cleared after the folder is created. */
  readonly newFolderName = model("");
  /**
   * Emitted with the listed folder path when "Use this folder" is pressed.
   * @event useEvent
   */
  readonly useEvent = output<string>();
  /**
   * Emitted when Escape closes the browser.
   * @event closeEvent
   */
  readonly closeEvent = output<void>();

  /** Absolute path currently listed. */
  readonly browsePath = signal("");
  /** Directory entries shown. */
  readonly browseEntries = signal<WorkspacePickerEntry[]>([]);
  /** `true` while the listing request is in flight. */
  readonly browseLoading = signal(false);
  /** `true` while folder creation is in flight. */
  readonly browseBusy = signal(false);
  /** Last listing or creation failure, or `null`. */
  readonly browseError = signal<string | null>(null);

  /** Uid-derived id of the new-folder input. */
  readonly folderNameInputId = `dcf-harness-workspaces-folder-browser-${generateRandomValue()}`;

  /**
   * @description List the starting directory once the inputs are bound.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    this.loadBrowser(this.path().trim() || undefined);
  }

  /**
   * @description Close the browser alone on Escape.
   * @summary An Escape already handled by a host (the new-workspace dialog) leaves the host to close
   * it, so the event is not answered twice.
   * @param {KeyboardEvent} event - the document keydown event.
   * @returns {void}
   * @method
   */
  @HostListener("document:keydown", ["$event"])
  handleDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    this.closeEvent.emit();
  }

  /**
   * @description List one directory.
   * @summary Keeps only directory entries so the browser only navigates folders; failures are
   * stored in {@link browseError}.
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
          this.browseEntries.set((listing.entries ?? []).filter((entry) => entry.type === "directory"));
          this.browseLoading.set(false);
        },
        error: (error: unknown) => {
          this.browseError.set(harnessErrorMessage(error));
          this.browseLoading.set(false);
        },
      });
  }

  /**
   * @description Navigate into a directory entry.
   * @param {WorkspacePickerEntry} entry - the entry to open; non-directory entries are ignored.
   * @returns {void}
   * @method
   */
  handleBrowseInto(entry: WorkspacePickerEntry): void {
    if (entry.type !== "directory") return;
    const base = this.browsePath().replace(/\/+$/, "");
    this.loadBrowser(`${base}/${entry.name}`);
  }

  /**
   * @description Move the browser to the parent directory.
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
   * @description Choose the listed directory.
   * @param {string} path - absolute directory path to emit with {@link useEvent}.
   * @returns {void}
   * @method
   */
  handleUseFolder(path: string): void {
    if (!path) return;
    this.useEvent.emit(path);
  }

  /**
   * @description Create a new folder under the listed directory.
   * @summary Calls the picker create endpoint with {@link newFolderName}, then reloads the listing
   * at the returned path and clears the name input.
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
