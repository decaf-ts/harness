/**
 * @module harness-ui/path-input/harness-path-input/harness-path-input.component
 * @description Harness path input. See the class JSDoc below.
 */
import { CommonModule, DOCUMENT } from "@angular/common";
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
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { WritableSignal } from "@angular/core";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { Observable, Subscription } from "rxjs";
import { harnessErrorMessage } from "../../api/errors";
import {
  fencePath,
  isInsidePath,
  joinPath,
  normalizePath,
  openingPath,
  parentPath,
  pathSegments,
  writtenPath,
} from "./path-input-path";
import type {
  IHarnessPathInputTheme,
  IPathInputEntry,
  IPathInputListing,
  PathInputPickMode,
  PathInputTarget,
} from "./theme";
import { harnessPathInputTheme } from "./theme";

/** One rendered entry: its joined path and the value it would write. */
interface IPathInputRow extends IPathInputEntry {
  readonly path: string;
  readonly written: string;
}

/**
 * @description Harness path input (`ngx-decaf-harness-path-input`).
 * @summary Text input plus an in-flow list to choose a folder or a file. The caller binds
 * `[(value)]` and passes the {@link listEntries} source; {@link createFolder} and {@link pickPath} are
 * optional. A click on a folder always enters it; a folder is chosen with "use this folder" and a
 * file with a click on its row. With {@link startDir} no path outside it is ever listed.
 * Only the answer of the last listing request changes the list. Escape closes the list before the
 * dialog that holds the field. Every visual class comes from {@link harnessPathInputTheme}; the host
 * palette follows {@link NgxMediaService}.
 * @class DcfHarnessPathInputComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-path-input
 *   [(value)]="path"
 *   [label]="'my.folder' | translate"
 *   [listEntries]="listEntries"
 * />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-path-input",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./harness-path-input.component.html",
  styleUrl: "./harness-path-input.component.scss",
})
export class DcfHarnessPathInputComponent implements IDecafComponent {
  /** Theme slots of the path input. */
  readonly theme: IHarnessPathInputTheme = harnessPathInputTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly mediaService = inject(NgxMediaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly listRef = viewChild<ElementRef<HTMLElement>>("list");
  private readonly browseRef = viewChild<
    DcfButtonComponent,
    ElementRef<HTMLElement>
  >("browse", { read: ElementRef });
  /** The listing request in flight; replaced requests are unsubscribed, so late answers are lost. */
  private listing: Subscription | undefined;
  /** Counts openings and closings, so a create answer knows whether its list is still the open one. */
  private session = 0;
  /** Whether the host chooser is waiting for the user. */
  private choosing = false;

  /** Extra classes for the root element. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-path-input-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Path in the field, typed or chosen; two-way bound by the caller. */
  readonly value = model("");
  /** Whether the user picks a folder or a file. */
  readonly target = input<PathInputTarget>("folder");
  /** Whether a chosen path is written absolute or relative to {@link startDir}. */
  readonly pickMode = input<PathInputPickMode>("absolute");
  /** Folder the list never leaves, and the one it opens on without a value. */
  readonly startDir = input<string | undefined>(undefined);
  /** Field label; empty renders none. */
  readonly label = input("");
  /** Placeholder of the text input. */
  readonly placeholder = input("");
  /** Whether the field is marked as required. */
  readonly required = input(false);
  /** Whether the field is shown as invalid; the caller renders the message. */
  readonly error = input(false);
  /** Ids of the elements that describe the text input. */
  readonly ariaDescribedBy = input("");
  /** Whether the field is disabled; an open list closes. */
  readonly disabled = input(false);
  /** Source of the list. Called without an argument when it must choose its own root. */
  readonly listEntries =
    input.required<(path?: string) => Observable<IPathInputListing>>();
  /** Source that creates a folder and answers its absolute path; unset hides the create row. */
  readonly createFolder = input<
    ((path: string, name: string) => Observable<string>) | undefined
  >(undefined);
  /** Chooser of the host; answers an absolute path, or `null` when dismissed. Unset hides it. */
  readonly pickPath = input<(() => Promise<string | null>) | undefined>(
    undefined
  );

  /** Whether the list is open. */
  readonly listOpen = signal(false);
  /** Last good listing of this opening, or `null`. */
  readonly listed = signal<IPathInputListing | null>(null);
  /** Path of the last listing request; empty when the source chooses its root. */
  readonly requestedPath = signal("");
  /** Whether a listing request is in flight. */
  readonly loading = signal(false);
  /** Failure of the last listing request, or `null`. */
  readonly listError = signal<string | null>(null);
  /** Failure of the last create request, or `null`. */
  readonly createError = signal<string | null>(null);
  /** Name typed for a new folder. */
  readonly folderName = signal("");
  /** Whether a create request is in flight. */
  readonly creating = signal(false);
  /** Whether the host chooser failed once; its button stays hidden from then on. */
  readonly pickPathFailed = signal(false);

  /** Uid-derived id of the text input. */
  readonly inputId = computed(() => `${this.uid()}-input`);
  /** Uid-derived id of the list. */
  readonly listId = computed(() => `${this.uid()}-list`);
  /** Uid-derived id of the folder-name input. */
  readonly folderNameId = computed(() => `${this.uid()}-folder-name`);

  /** Path in the list header: the listed one, or the requested one before the first good listing. */
  readonly currentPath = computed(
    () => this.listed()?.path ?? this.requestedPath()
  );
  /** Breadcrumb levels of {@link currentPath}. */
  readonly segments = computed(() =>
    pathSegments(this.currentPath(), this.startDir())
  );
  /** Whether there is no parent to list. */
  readonly upDisabled = computed(() => {
    const path = normalizePath(this.currentPath());
    const startDir = this.startDir()?.trim();
    return (
      !path || path === "/" || (!!startDir && path === normalizePath(startDir))
    );
  });
  /** Whether the listed folder can be used or receive a new folder: its listing is good and current. */
  readonly listedReady = computed(
    () => !!this.listed()?.path && !this.loading() && this.listError() === null
  );
  /** Entries the {@link target} shows: folders first, then files, each in source order. */
  readonly rows = computed<IPathInputRow[]>(() => {
    const listed = this.listed();
    if (!listed) return [];
    const entries = listed.entries ?? [];
    const shown = entries.filter((entry) => entry.type === "directory");
    if (this.target() === "file")
      shown.push(...entries.filter((entry) => entry.type === "file"));
    return shown.map(({ name, type }) => {
      const path = joinPath(listed.path, name);
      return { name, type, path, written: this.toWritten(path) };
    });
  });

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
      if (this.disabled()) untracked(() => this.closeList());
    });
    this.destroyRef.onDestroy(() => this.closeList());
    // In the capture phase: the kit stops the click of its clear button.
    this.host.nativeElement.addEventListener("click", this.handleClear, true);
  }

  /**
   * @description Store the text of the path input.
   * @param {DcfInputFieldComponent} field - the kit input whose value changed.
   * @returns {void}
   * @method
   */
  handleValueChange(field: DcfInputFieldComponent): void {
    this.syncText(field, this.value);
  }

  /**
   * @description Store the text of the folder-name input.
   * @param {DcfInputFieldComponent} field - the kit input whose value changed.
   * @returns {void}
   * @method
   */
  handleFolderNameChange(field: DcfInputFieldComponent): void {
    this.syncText(field, this.folderName);
  }

  /**
   * @description Open the list, or close it when it is open.
   * @summary Opens on the folder {@link openingPath} gives for the current value.
   * @returns {void}
   * @method
   */
  handleToggleList(): void {
    if (this.listOpen()) {
      this.closeList();
      return;
    }
    if (this.disabled()) return;
    this.session++;
    this.listed.set(null);
    this.createError.set(null);
    this.folderName.set("");
    this.listOpen.set(true);
    this.document.addEventListener("keydown", this.handleKeydown, true);
    this.list(openingPath(this.value(), this.target(), this.startDir()));
  }

  /**
   * @description Enter a folder, or choose a file.
   * @param {IPathInputRow} row - the clicked row.
   * @returns {void}
   * @method
   */
  handleRow(row: IPathInputRow): void {
    if (row.type === "directory") this.list(row.path);
    else this.choose(row.path);
  }

  /**
   * @description List the parent of the folder in the header.
   * @returns {void}
   * @method
   */
  handleUp(): void {
    if (!this.upDisabled()) this.list(parentPath(this.currentPath()));
  }

  /**
   * @description List a breadcrumb level.
   * @param {string} path - path of the level.
   * @returns {void}
   * @method
   */
  handleSegment(path: string): void {
    this.list(path);
  }

  /**
   * @description Choose the listed folder.
   * @returns {void}
   * @method
   */
  handleUseFolder(): void {
    const listed = this.listed();
    if (listed && this.listedReady()) this.choose(listed.path);
  }

  /**
   * @description Create a folder in the listed one and list it.
   * @summary The typed name survives a failure. An answer that arrives after the list closed is
   * dropped, and one that arrives after the user asked for another folder does not move the list (it only
   * refreshes the parent when the user is back there); the folder exists all the same.
   * @returns {void}
   * @method
   */
  handleCreateFolder(): void {
    const create = this.createFolder();
    const parent = this.listed()?.path;
    const name = this.folderName().trim();
    if (!create || !parent || !name || !this.listedReady() || this.creating())
      return;
    const session = this.session;
    const listing = this.listing;
    this.keepFocus();
    this.creating.set(true);
    this.createError.set(null);
    create(parent, name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.creating.set(false);
          if (session !== this.session) return;
          if (this.folderName().trim() === name) this.folderName.set("");
          if (listing !== this.listing) {
            // The user moved on; back in the parent, its rows may predate the new folder.
            if (this.requestedPath() === parent) this.list(parent);
            return;
          }
          const startDir = this.startDir()?.trim();
          // A symlinked `startDir` answers its real path, outside the limit: use the joined one.
          const outside =
            !!created && !!startDir && !isInsidePath(created, startDir);
          this.list(outside ? joinPath(parent, name) : created || parent);
        },
        error: (error: unknown) => {
          this.creating.set(false);
          if (session === this.session)
            this.createError.set(harnessErrorMessage(error));
        },
      });
  }

  /**
   * @description Ask the host chooser for a path.
   * @summary Writes the answer and closes the list. A dismissed chooser changes nothing; a failing
   * one hides its button. Ignored while an earlier call is pending.
   * @returns {Promise<void>} settles when the chooser answered; never rejects.
   * @method
   */
  async handlePickPath(): Promise<void> {
    const pick = this.pickPath();
    if (!pick || this.choosing || this.disabled()) return;
    this.choosing = true;
    try {
      const path = await pick();
      if (path && !this.destroyRef.destroyed) this.choose(path);
    } catch {
      if (this.destroyRef.destroyed) return;
      // The button is about to leave the DOM with the focus on it.
      const chooser = this.host.nativeElement.querySelector(
        '[data-testid="path-input-choose"]'
      );
      if (chooser?.contains(this.document.activeElement)) this.focusBrowse();
      this.pickPathFailed.set(true);
    } finally {
      this.choosing = false;
    }
  }

  /**
   * @description Close the list on Escape before anything else reacts to the key.
   * @summary Listens on the document in the capture phase while the list is open, because a modal
   * hears Escape on the document too. Acts only on a key pressed in the same dialog as the field (or
   * outside any dialog, like the field). An event already handled, one of an input method, and one
   * pressed inside another path input whose own list is open are left alone.
   * @param {KeyboardEvent} event - the document keydown event.
   * @returns {void}
   * @method
   */
  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing)
      return;
    const host = this.host.nativeElement;
    // A closed modal keeps its projected fields alive, out of the document.
    if (!host.isConnected) return;
    const target = event.target instanceof Element ? event.target : null;
    const dialog = '[role="dialog"]';
    if ((target?.closest(dialog) ?? null) !== host.closest(dialog)) return;
    const list = target?.closest('[data-testid="path-input-list"]');
    if (list && !host.contains(list)) return;
    event.preventDefault();
    this.closeList(host);
  };

  /**
   * @description Empty the text of the kit input whose clear button was clicked.
   * @summary Runs before the kit drops its own value, so {@link syncText} finds the text empty. The
   * kit then removes the button, so its input takes the focus: with the focus nowhere, Escape would
   * close the dialog instead of the list.
   * @param {Event} event - the click, in the capture phase.
   * @returns {void}
   * @method
   */
  private readonly handleClear = (event: Event): void => {
    const button = (event.target as Element).closest("ngx-decaf-input button");
    if (!button) return;
    const list = this.listRef()?.nativeElement;
    (list?.contains(button) ? this.folderName : this.value).set("");
    button.closest("ngx-decaf-input")?.querySelector("input")?.focus();
  };

  /**
   * @description Copy the text of a kit input to its signal.
   * @summary The kit input drops its value (`undefined`) when its clear button is clicked, when any
   * router navigation starts and when it is destroyed. That is never a text of the user: the kit input
   * gets the text back, which {@link handleClear} has already emptied after a real clear.
   * @param {DcfInputFieldComponent} field - the kit input whose value changed.
   * @param {WritableSignal<string>} text - signal that holds its text.
   * @returns {void}
   * @method
   */
  private syncText(
    field: DcfInputFieldComponent,
    text: WritableSignal<string>
  ): void {
    const value = field.value();
    if (value === undefined) field.value.set(text());
    else text.set((value ?? "").toString());
  }

  /**
   * @description Value a path gives in the current pick mode.
   * @param {string} path - absolute path.
   * @returns {string} the value to write.
   * @method
   */
  private toWritten(path: string): string {
    return writtenPath(path, this.pickMode(), this.startDir());
  }

  /**
   * @description Write a chosen path and close the list.
   * @param {string} path - chosen absolute path.
   * @returns {void}
   * @method
   */
  private choose(path: string): void {
    this.value.set(this.toWritten(path));
    this.closeList();
  }

  /**
   * @description Request a listing; the only place that calls {@link listEntries}.
   * @summary Keeps the path inside {@link startDir} and drops the request in flight. The last good
   * listing stays until the new one arrives. An answer outside `startDir` (a symlink the source
   * resolved) keeps the requested path, or every row would be outside the limit.
   * @param {string} path - folder to list; `""` lets the source choose its root.
   * @returns {void}
   * @method
   */
  private list(path: string): void {
    const startDir = this.startDir()?.trim();
    const requested = fencePath(path, startDir);
    const listEntries = this.listEntries();
    this.listing?.unsubscribe();
    this.keepFocus();
    this.requestedPath.set(requested);
    this.loading.set(true);
    this.listError.set(null);
    this.createError.set(null);
    this.listing = (
      requested ? listEntries(requested) : listEntries()
    ).subscribe({
      next: (listing) => {
        this.keepFocus();
        const outside = !!startDir && !isInsidePath(listing.path, startDir);
        this.listed.set(outside ? { ...listing, path: requested } : listing);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.keepFocus();
        this.listError.set(harnessErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  /**
   * @description Close the list and drop its request. Safe to call when already closed.
   * @param {HTMLElement} [scope] - focus moves to the browse button only when it is inside this
   * element, or nowhere; the list by default.
   * @returns {void}
   * @method
   */
  private closeList(scope = this.listRef()?.nativeElement): void {
    if (!this.listOpen()) return;
    const active = this.document.activeElement;
    const refocus = !this.hasFocusElsewhere(active, scope);
    this.session++;
    this.listing?.unsubscribe();
    this.document.removeEventListener("keydown", this.handleKeydown, true);
    this.loading.set(false);
    this.listOpen.set(false);
    if (refocus && !this.destroyRef.destroyed) this.focusBrowse();
  }

  /**
   * @description Tell whether the user holds the focus outside an element.
   * @param {Element | null} active - focused element.
   * @param {HTMLElement} [scope] - element to look in.
   * @returns {boolean} `false` when the focus is in `scope` or nowhere.
   * @method
   */
  private hasFocusElsewhere(
    active: Element | null,
    scope?: HTMLElement
  ): boolean {
    return (
      !!active && active !== this.document.body && !scope?.contains(active)
    );
  }

  /**
   * @description Focus the browse button.
   * @returns {void}
   * @method
   */
  private focusBrowse(): void {
    this.browseRef()
      ?.nativeElement.querySelector<HTMLElement>("button")
      ?.focus();
  }

  /**
   * @description Keep the focus in the list across the next render.
   * @summary Call it before a change that can remove or disable the focused control. When that
   * happens the list itself takes the focus; a focus the user moved elsewhere stays there.
   * @returns {void}
   * @method
   */
  private keepFocus(): void {
    const list = this.listRef()?.nativeElement;
    if (!list?.contains(this.document.activeElement)) return;
    afterNextRender(
      () => {
        const active = this.document.activeElement;
        const lost =
          !active || active === this.document.body || active.matches(":disabled");
        if (lost && this.listOpen()) list.focus({ preventScroll: true });
      },
      { injector: this.injector }
    );
  }
}
