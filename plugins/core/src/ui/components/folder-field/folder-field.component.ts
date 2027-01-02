/**
 * @module harness-core/ui/components/folder-field
 * @description Field that holds the path of a folder or a file of the server: typed, chosen in the folder tree or through the computer's chooser.
 * @summary Wraps the library `ngx-decaf-folder-input`: a value goes in and out, alone or through a `formControl`. It
 * does not know what the folder is for: the caller gives the texts and decides what the path means. The folder
 * listing and creation go through the host directory routes; the computer's folder or file chooser is offered only
 * when the server reports it available to the person at this computer. `kind` `file` keeps only the chooser button
 * (no tree); `rootPath` bounds the tree to a folder.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { firstValueFrom } from "rxjs";
import {
  DcfFolderInputComponent,
  DcfFormFieldDirective,
  Dynamic,
  FOLDER_INPUT_CREATE_FOLDER_HANDLER,
  FOLDER_INPUT_LIST_FOLDERS_HANDLER,
  FOLDER_INPUT_PICK_FOLDER_HANDLER,
  childFolder,
  isInsideFolder,
  mergeTheme,
  parentFolder,
} from "@decaf-ts/for-angular";
import type {
  CallbackRegistry,
  IFolderInputEntry,
  IFolderInputFolder,
  IFolderInputListing,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HarnessUiApi } from "../../api/harness-api.service";
import { harnessErrorMessage } from "../../api/errors";
import type { WorkspacePickerListing } from "../../api/types/workspaces";
import { folderFieldTheme } from "./theme";
import type { IFolderFieldTheme } from "./theme";

/** Absolute path shapes accepted as the start folder of the computer's chooser. */
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/;

/** What the field holds: a folder (default) or a file. */
export type FolderFieldKind = "folder" | "file";

/**
 * @description Folder or file field (`ngx-decaf-harness-folder-field`)
 * @summary Draws the library `ngx-decaf-folder-input` with the handlers of the host directory routes
 * (`listFolders`, `createFolder` and, when available, `pickFolder`; for `kind` `file` only
 * `pickFolder`). `value`, `label`, `placeholder`, `helperText`, `required`, `disabled`, `readonly`,
 * `error` and `formControl` are the ones of every field of the library. `testId` is written to the
 * folder input host; errors render in the field's alert line wired in `aria-describedby` before the
 * helper. `browse` off leaves a typed path only. The computer chooser button is hidden when the
 * server reports it unavailable, so the library never falls back to the browser chooser (which
 * gives a name, not a path). `startPath` and `rootPath` bound the tree; a value that is not an
 * absolute folder opens the tree and the chooser at `rootPath` or the server's default root.
 * @class DcfHarnessFolderFieldComponent
 * @extends DcfFormFieldDirective
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-folder-field",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfFolderInputComponent],
  templateUrl: "./folder-field.component.html",
  styleUrl: "./folder-field.component.scss",
})
export class DcfHarnessFolderFieldComponent extends DcfFormFieldDirective {
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translator = inject(TranslateService, { optional: true });
  private readonly folderInput = viewChild(DcfFolderInputComponent);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IFolderFieldTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IFolderFieldTheme>(() =>
    mergeTheme<IFolderFieldTheme>(folderFieldTheme, this.theme())
  );
  /** Test id of the folder input host. */
  readonly testId = input("folder-field");
  /** Whether the tree and the computer chooser are offered; off leaves a typed path only. */
  readonly browse = input(true);
  /** What the field holds: a folder (default) or a file; a file field has the chooser button and no tree. */
  readonly kind = input<FolderFieldKind>("folder");
  /** Folder the tree shows first; the value of the field when it is an absolute folder, else `rootPath`. */
  readonly startPath = input<string>();
  /** Folder the tree starts at and cannot go above; a choice outside it is left for the server to refuse. */
  readonly rootPath = input<string>();
  /** Error under the field, already translated; it also marks the input. */
  readonly errorText = input("");

  /** Whether the computer's folder chooser can be opened on the server's machine. */
  protected readonly pickAvailable = signal(false);
  private askedAvailability = false;
  private appliedError: string | null = null;

  /** Path shown in the input. */
  protected readonly text = computed(() => (this.value() ?? "").toString());
  /** Whether the field holds a file path (`kind` `file`). */
  protected readonly isFile = computed(() => this.kind() === "file");
  /** Whether the input is marked as wrong. */
  protected readonly invalid = computed(() => !!this.errorText() || this.error());

  /**
   * Theme override of the library folder input: hides the chooser button, and the space it would
   * reserve, while the computer has no chooser the server may open for this caller.
   */
  protected readonly libraryTheme = computed(() =>
    this.pickAvailable()
      ? undefined
      : { pickHost: "hidden", pickButton: "hidden", controlPick: "" }
  );

  /**
   * Folder the library tree starts at: the explicit `startPath`, else the typed value when it is
   * an absolute folder inside `rootPath`, else `rootPath`. Without a value the library falls back
   * to the typed text, which `listFolders` turns into the root or the server's default folder.
   */
  protected readonly treeStartPath = computed(() => {
    const explicit = this.startPath()?.trim();
    if (explicit) return explicit;
    const value = this.text().trim();
    if (ABSOLUTE_PATH.test(value) && this.insideRoot(value)) return value;
    return this.rootPath()?.trim() || undefined;
  });

  /** Handlers of the library folder input: host directory routes and the computer chooser. */
  protected readonly folderHandlers = computed<CallbackRegistry>(() => {
    const pick: CallbackRegistry = this.pickAvailable()
      ? {
          [FOLDER_INPUT_PICK_FOLDER_HANDLER]: (value: string) =>
            this.pickFolder(value),
        }
      : {};
    if (this.isFile()) return pick;
    return {
      [FOLDER_INPUT_LIST_FOLDERS_HANDLER]: (path?: string) =>
        this.listFolders(path),
      [FOLDER_INPUT_CREATE_FOLDER_HANDLER]: (parent: string, name: string) =>
        this.createFolder(parent, name),
      ...pick,
    };
  });

  constructor() {
    super();
    effect((onCleanup) => {
      const control = this.formControl();
      if (!control) return;
      untracked(() => this.value.set(control.value ?? ""));
      const changes = control.valueChanges.subscribe((value) =>
        this.value.set(value ?? "")
      );
      onCleanup(() => changes.unsubscribe());
    });
    effect(() => {
      if (!this.browse() || this.askedAvailability) return;
      this.askedAvailability = true;
      this.api
        .hostDirectoryPickAvailable(this.kind())
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (answer) => this.pickAvailable.set(!!answer?.available),
          error: () => this.pickAvailable.set(false),
        });
    });
    effect(() => {
      const child = this.folderInput();
      if (!child) return;
      const message = this.message() || null;
      const current = child.handlerError();
      untracked(() => {
        if (message !== null) {
          if (current !== message) child.handlerError.set(message);
          this.appliedError = message;
        } else if (
          this.appliedError !== null &&
          current === this.appliedError
        ) {
          child.handlerError.set(null);
          this.appliedError = null;
        }
      });
    });
  }

  /**
   * @description Text of the error under the field: the one of the caller, or the one of the form control
   * @return {string} the message, or `""`.
   * @method
   */
  protected message(): string {
    if (this.errorText()) return this.errorText();
    return this.error() ? (untracked(() => this.getErrors()) ?? "") : "";
  }

  /**
   * @description Take the path typed in the folder input
   * @param {{ value?: unknown }} detail - detail of the folder input `inputEvent`.
   * @return {void}
   * @method
   */
  handleInput(detail: { value?: unknown }): void {
    const path = detail?.value == null ? "" : String(detail.value);
    this.store(path);
    this.inputEvent.emit({ value: path });
  }

  /**
   * @description Take the path committed in the folder input
   * @param {{ value?: unknown }} detail - detail of the folder input `changeEvent`.
   * @return {void}
   * @method
   */
  handleChange(detail: { value?: unknown }): void {
    const path = detail?.value == null ? "" : String(detail.value);
    this.store(path);
    this.changeEvent.emit({ value: path });
  }

  /**
   * @description Announce a folder chosen in the tree or through the chooser as typed input
   * @summary The folder input already emits `changeEvent` for a chosen folder; the wrapper adds the
   * `inputEvent` its callers use to follow picked paths.
   * @param {IFolderInputFolder} folder - chosen folder.
   * @return {void}
   * @method
   */
  handleFolderChosen(folder: IFolderInputFolder): void {
    const path = folder?.path ?? folder?.name ?? "";
    if (!path) return;
    this.store(path);
    this.inputEvent.emit({ value: path });
  }

  /**
   * @description Mark the bound form control touched when the input loses focus
   * @return {void}
   * @method
   */
  handleBlur(): void {
    this.formControl()?.markAsTouched();
  }

  /** Keeps the path in the field and in its form control. */
  private store(path: string): void {
    this.formControl()?.markAsDirty();
    this.setValue(path);
  }

  /** Whether the path is inside `rootPath` (always when no root is set). */
  private insideRoot(path: string): boolean {
    const root = this.rootPath()?.trim();
    return !root || isInsideFolder(path, root);
  }

  /**
   * Folder the listing starts at: an absolute folder inside `rootPath`, else `rootPath`, else
   * nothing so the server opens its default folder (workspace or home).
   */
  private listRoot(path?: string): string | undefined {
    const requested = path?.trim() || undefined;
    const root = this.rootPath()?.trim() || undefined;
    if (!requested || !ABSOLUTE_PATH.test(requested)) return root;
    return this.insideRoot(requested) ? requested : root;
  }

  /** Lists one folder for the folder tree, falling back to its nearest existing ancestor. */
  private async listFolders(
    path?: string
  ): Promise<IFolderInputListing> {
    const requested = this.listRoot(path);
    try {
      return this.toListing(
        await firstValueFrom(this.api.hostDirectoryList(requested))
      );
    } catch (error) {
      if (!requested) throw new Error(harnessErrorMessage(error), { cause: error });
      const nearest = await this.nearestListing(requested);
      if (nearest && this.insideRoot(nearest.path)) return nearest;
      throw new Error(harnessErrorMessage(error), { cause: error });
    }
  }

  /** Lists the nearest ancestor of a folder that does not exist yet. */
  private async nearestListing(
    missing: string
  ): Promise<IFolderInputListing | null> {
    let current = missing;
    for (let depth = 0; depth < 64; depth += 1) {
      const parent = parentFolder(current);
      if (!parent || parent === current) return null;
      try {
        return this.toListing(
          await firstValueFrom(this.api.hostDirectoryList(parent))
        );
      } catch {
        current = parent;
      }
    }
    return null;
  }

  /** Converts a host directory listing to the folder input shape. */
  private toListing(listing: WorkspacePickerListing): IFolderInputListing {
    const folders: IFolderInputEntry[] = (listing.entries ?? [])
      .filter(
        (entry) =>
          entry.type === "directory" && !entry.name.startsWith(".")
      )
      .map((entry) => ({
        name: entry.name,
        path: childFolder(listing.path, entry.name),
        ...(entry.git
          ? { badge: this.gitLabel(), icon: "folder-code" }
          : {}),
      }));
    return {
      path: listing.path,
      folders,
      truncated: !!listing.truncated,
    };
  }

  /** Creates a folder under the listed folder and answers its entry. */
  private async createFolder(
    parent: string,
    name: string
  ): Promise<IFolderInputEntry> {
    try {
      const created = await firstValueFrom(
        this.api.hostDirectoryCreate(parent, name)
      );
      const path = (created ?? "").toString().trim() || childFolder(parent, name);
      return { name, path };
    } catch (error) {
      throw new Error(harnessErrorMessage(error), { cause: error });
    }
  }

  /**
   * Opens the computer's folder or file chooser through the server and answers the chosen path.
   * An absolute typed value is the start path; otherwise `rootPath` is, when absolute.
   */
  private async pickFolder(value: string): Promise<string | null> {
    const start = (value ?? "").trim();
    const root = this.rootPath()?.trim() || "";
    const startPath = ABSOLUTE_PATH.test(start)
      ? start
      : ABSOLUTE_PATH.test(root)
        ? root
        : undefined;
    const kind = this.kind();
    try {
      const answer = await firstValueFrom(
        this.api.hostDirectoryPick(startPath, kind)
      );
      return answer?.path ?? null;
    } catch (error) {
      if (startPath && (error as { status?: unknown } | null)?.status === 400) {
        try {
          const retry = await firstValueFrom(
            this.api.hostDirectoryPick(undefined, kind)
          );
          return retry?.path ?? null;
        } catch (retryError) {
          throw new Error(harnessErrorMessage(retryError), { cause: retryError });
        }
      }
      throw new Error(harnessErrorMessage(error), { cause: error });
    }
  }

  private gitLabel(): string {
    return this.translator?.instant("component.folder_input.git") ?? "Git";
  }
}
