/**
 * @module harness-core/ui/components/folder-field
 * @description Field that holds the path of a folder of the server: typed, chosen in the folder tree or through the computer's chooser.
 * @summary Wraps the library `ngx-decaf-folder-input`: a value goes in and out, alone or through a `formControl`. It
 * does not know what the folder is for: the caller gives the texts and decides what the path means. The folder
 * listing and creation go through the host directory routes; the computer's folder chooser is offered only when the
 * server reports it available to the person at this computer.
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
  mergeTheme,
  parentFolder,
} from "@decaf-ts/for-angular";
import type {
  IFolderInputEntry,
  IFolderInputFolder,
  IFolderInputListing,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HarnessUiApi } from "../../api/harness-api.service";
import { harnessErrorMessage } from "../../api/errors";
import type { WorkspacePickerListing } from "../../api/types";
import { folderFieldTheme } from "./theme";
import type { IFolderFieldTheme } from "./theme";

/** Absolute path shapes accepted as the start folder of the computer's chooser. */
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/;

/**
 * @description Folder field (`ngx-decaf-harness-folder-field`)
 * @summary Draws the library `ngx-decaf-folder-input` with the handlers of the host directory routes
 * (`listFolders`, `createFolder` and, when available, `pickFolder`). `value`, `label`, `placeholder`,
 * `helperText`, `required`, `disabled`, `readonly`, `error` and `formControl` are the ones of every
 * field of the library. `testId` is written to the folder input host; errors render in the field's
 * alert line wired in `aria-describedby` before the helper. `browse` off leaves a typed path only.
 * The computer chooser button is hidden when the server reports it unavailable, so the library
 * never falls back to the browser chooser (which gives a name, not a path).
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
  /** Folder the tree shows first; the value of the field when it is not given. */
  readonly startPath = input<string>();
  /** Error under the field, already translated; it also marks the input. */
  readonly errorText = input("");

  /** Whether the computer's folder chooser can be opened on the server's machine. */
  protected readonly pickAvailable = signal(false);
  private askedAvailability = false;
  private appliedError: string | null = null;

  /** Path shown in the input. */
  protected readonly text = computed(() => (this.value() ?? "").toString());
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

  /** Handlers of the library folder input: host directory routes and the computer chooser. */
  protected readonly folderHandlers = computed(() => {
    const folder = {
      [FOLDER_INPUT_LIST_FOLDERS_HANDLER]: (path?: string) =>
        this.listFolders(path),
      [FOLDER_INPUT_CREATE_FOLDER_HANDLER]: (parent: string, name: string) =>
        this.createFolder(parent, name),
    };
    return this.pickAvailable()
      ? {
          ...folder,
          [FOLDER_INPUT_PICK_FOLDER_HANDLER]: (value: string) =>
            this.pickFolder(value),
        }
      : folder;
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
        .hostDirectoryPickAvailable()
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

  /** Lists one folder for the folder tree, falling back to its nearest existing ancestor. */
  private async listFolders(
    path?: string
  ): Promise<IFolderInputListing> {
    const requested = path?.trim() || undefined;
    try {
      return this.toListing(
        await firstValueFrom(this.api.hostDirectoryList(requested))
      );
    } catch (error) {
      if (!requested) throw new Error(harnessErrorMessage(error), { cause: error });
      const nearest = await this.nearestListing(requested);
      if (nearest) return nearest;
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

  /** Opens the computer's folder chooser through the server and answers the chosen path. */
  private async pickFolder(value: string): Promise<string | null> {
    const start = (value ?? "").trim();
    const startPath = ABSOLUTE_PATH.test(start) ? start : undefined;
    try {
      const answer = await firstValueFrom(
        startPath
          ? this.api.hostDirectoryPick(startPath)
          : this.api.hostDirectoryPick()
      );
      return answer?.path ?? null;
    } catch (error) {
      if (startPath && (error as { status?: unknown } | null)?.status === 400) {
        try {
          const retry = await firstValueFrom(this.api.hostDirectoryPick());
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
