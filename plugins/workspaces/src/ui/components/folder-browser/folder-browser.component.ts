/**
 * @module harness-workspaces/ui/components/folder-browser/folder-browser.component
 * @description Server-side folder browser of the workspaces plugin. See the class JSDoc below.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { HarnessUiApi, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { folderBrowserTheme } from "./theme";
import type { FolderBrowserEntry, FolderBrowserListing, IFolderBrowserTheme } from "./theme";

/** One clickable part of the breadcrumb path. */
interface FolderCrumb {
  readonly label: string;
  readonly path: string;
  readonly last: boolean;
  readonly ellipsis?: boolean;
}

/** Width estimates, in CSS pixels, used to cut a long breadcrumb in the middle. */
const CRUMB_CHAR_WIDTH = 7.2;
const CRUMB_PAD = 6;
const CRUMB_GAP = 4;
const CRUMB_SEPARATOR = 8;
const CRUMB_ELLIPSIS_WIDTH = 16;
/** Rows shown as skeleton while the first listing is in flight. */
const SKELETON_ROWS = [0, 1, 2, 3];

/** Whether the path is a filesystem root (`/` or `C:\`). */
function isRootPath(path: string): boolean {
  return !path || path === "/" || /^[A-Za-z]:[\\/]?$/.test(path);
}

/** Join one child segment onto a parent path using the parent's separator. */
function childPath(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return parent.endsWith(separator) ? `${parent}${name}` : `${parent}${separator}${name}`;
}

/** Parent of an absolute path, or `null` at a filesystem root. */
function parentPath(path: string): string | null {
  const trimmed = path.replace(/[\\/]+$/, "");
  if (isRootPath(trimmed)) return null;
  const separator = trimmed.includes("\\") ? "\\" : "/";
  const index = trimmed.lastIndexOf(separator);
  if (index < 0) return null;
  if (separator === "\\" && /^[A-Za-z]:$/.test(trimmed.slice(0, index))) {
    return `${trimmed.slice(0, index)}\\`;
  }
  return index <= 0 ? "/" : trimmed.slice(0, index);
}

/** Breadcrumb parts of `path`, showing `~` for the server home prefix. */
function buildCrumbs(path: string, home: string | null): FolderCrumb[] {
  if (!path) return [];
  const trimmed = path.length > 1 ? path.replace(/[\\/]+$/, "") : path;
  const separator = trimmed.includes("\\") ? "\\" : "/";
  const crumbs: FolderCrumb[] = [];
  const underHome =
    !!home &&
    (trimmed === home || trimmed.startsWith(`${home.replace(/[\\/]+$/, "")}${separator}`));
  if (underHome && home) {
    crumbs.push({ label: "~", path: home, last: false });
    const rest = trimmed === home ? "" : trimmed.slice(home.replace(/[\\/]+$/, "").length + 1);
    for (const part of rest.split(/[\\/]/).filter(Boolean)) {
      const parent = crumbs[crumbs.length - 1].path;
      crumbs.push({ label: part, path: childPath(parent, part), last: false });
    }
  } else if (separator === "\\") {
    const drive = trimmed.match(/^([A-Za-z]:)([\\/])?(.*)$/);
    const root = drive ? `${drive[1]}${drive[2] ?? "\\"}` : `${separator}`;
    crumbs.push({ label: root, path: root, last: false });
    const rest = drive ? drive[3] : trimmed.replace(/^[\\/]+/, "");
    for (const part of rest.split(/[\\/]/).filter(Boolean)) {
      const parent = crumbs[crumbs.length - 1].path;
      crumbs.push({ label: part, path: childPath(parent, part), last: false });
    }
  } else {
    crumbs.push({ label: "/", path: "/", last: false });
    for (const part of trimmed.split("/").filter(Boolean)) {
      const parent = crumbs[crumbs.length - 1].path;
      crumbs.push({ label: part, path: childPath(parent, part), last: false });
    }
  }
  if (crumbs.length) {
    const last = crumbs[crumbs.length - 1];
    crumbs[crumbs.length - 1] = { ...last, last: true };
  }
  return crumbs;
}

/** Cut a long breadcrumb in the middle: keep the first and last parts, folding the rest into `…`. */
function fitCrumbs(crumbs: FolderCrumb[], available: number): FolderCrumb[] {
  if (available <= 0 || crumbs.length <= 2) return crumbs;
  const width = (crumb: FolderCrumb): number =>
    crumb.label.length * CRUMB_CHAR_WIDTH + CRUMB_PAD + CRUMB_SEPARATOR + CRUMB_GAP;
  const total = crumbs.reduce((sum, crumb) => sum + width(crumb), 0);
  if (total <= available) return crumbs;
  const first = crumbs[0];
  const last = crumbs[crumbs.length - 1];
  const keptEnd: FolderCrumb[] = [last];
  let used = width(first) + CRUMB_ELLIPSIS_WIDTH + CRUMB_GAP + width(last);
  for (let index = crumbs.length - 2; index >= 1; index -= 1) {
    const candidate = crumbs[index];
    const next = used + width(candidate) + CRUMB_GAP;
    if (next > available) break;
    keptEnd.unshift(candidate);
    used = next;
  }
  return [
    first,
    { label: "…", path: "", last: false, ellipsis: true },
    ...keptEnd,
  ];
}

/**
 * @description Server-side folder browser (`ngx-decaf-harness-workspaces-folder-browser`).
 * @summary Draws one bordered box inside the form, in three parts: a top line with the up button,
 * a clickable breadcrumb path (`~` for the server home, cut in the middle when long) and "Use this
 * folder"; a fixed-height scrolling list of folders with a folder icon, a Git badge when the server
 * reports a `.git` entry and a chevron; and a bottom line whose "New folder" turns into an inline
 * name, create and cancel row. The onboarding workspace step and the new-workspace dialog both draw
 * this one component. "Use this folder" emits {@link useEvent} with the listed path; Escape emits
 * {@link closeEvent} without closing a host dialog or window. Typing an existing folder in the host
 * field moves the list; a path that does not exist leaves the current listing alone.
 * @class DcfHarnessWorkspacesFolderBrowserComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-folder-browser",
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
  templateUrl: "./folder-browser.component.html",
  styleUrl: "./folder-browser.component.scss",
})
export class DcfHarnessWorkspacesFolderBrowserComponent implements OnInit {
  /** Theme slots of the folder browser. */
  readonly theme: IFolderBrowserTheme = folderBrowserTheme;
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly crumbsRef = viewChild<ElementRef<HTMLElement>>("crumbs");

  /** Folder path to list first; empty lets the server choose its root. Later changes probe the list. */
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
  /** Canonical home directory reported by the server, used to draw `~`. */
  readonly browseHome = signal<string | null>(null);
  /** Visible directory entries, hidden folders excluded. */
  readonly browseEntries = signal<FolderBrowserEntry[]>([]);
  /** `true` while the directory listing is in flight. */
  readonly browseLoading = signal(false);
  /** `true` while folder creation is in flight. */
  readonly browseBusy = signal(false);
  /** Last listing or creation failure, or `null`. */
  readonly browseError = signal<string | null>(null);
  /** `true` when the listing hit the server cap. */
  readonly browseTruncated = signal(false);
  /** `true` while the bottom line shows the inline create row. */
  readonly creatingFolder = signal(false);
  /** Width of the breadcrumb container, in CSS pixels. */
  readonly crumbsWidth = signal(0);

  /** Skeleton row indexes shown while loading. */
  readonly skeletonRows = SKELETON_ROWS;
  /** Whether the up button is off at the filesystem root. */
  readonly atRoot = computed(() => isRootPath(this.browsePath()));
  /** Whether "Use this folder" can emit the listed folder. */
  readonly canUse = computed(
    () => !!this.browsePath() && !this.browseLoading() && !this.browseError()
  );
  /** Breadcrumb parts of the listed path. */
  readonly crumbs = computed(() => buildCrumbs(this.browsePath(), this.browseHome()));
  /** Breadcrumb rows after cutting the middle of a long path. */
  readonly displayCrumbs = computed(() => fitCrumbs(this.crumbs(), this.crumbsWidth()));

  /** Uid-derived id of the new-folder input. */
  readonly folderNameInputId = `dcf-harness-workspaces-folder-browser-${generateRandomValue()}`;

  private requestId = 0;
  private lastRequested = "";
  private reactToPath = false;
  private probeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const next = this.path().trim();
      if (!this.reactToPath) return;
      if (next === this.lastRequested) return;
      this.lastRequested = next;
      this.scheduleProbe(next);
    });
    afterNextRender(
      () => {
        const element = this.crumbsRef()?.nativeElement;
        if (!element) return;
        const update = (width: number): void => this.crumbsWidth.set(width);
        update(element.getBoundingClientRect().width);
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver((entries) => {
          update(entries[0]?.contentRect.width ?? 0);
        });
        observer.observe(element);
        this.destroyRef.onDestroy(() => observer.disconnect());
      },
      { injector: this.injector }
    );
    this.destroyRef.onDestroy(() => {
      if (this.probeTimer) clearTimeout(this.probeTimer);
    });
  }

  /**
   * @description List the starting directory once the inputs are bound.
   * @returns {void}
   * @method
   */
  ngOnInit(): void {
    const initial = this.path().trim();
    this.lastRequested = initial;
    this.reactToPath = true;
    this.loadBrowser(initial || undefined, { focus: true });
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
   * @summary Keeps only visible directory entries so the browser only navigates folders; failures are
   * stored in {@link browseError}.
   * @param {string} [path] - absolute directory to list.
   * @param {Object} [options] - listing options.
   * @param {boolean} [options.focus] - move focus to the first row after the listing.
   * @returns {void}
   * @method
   */
  loadBrowser(path?: string, options: { focus?: boolean } = {}): void {
    const requestId = ++this.requestId;
    this.browseLoading.set(true);
    this.browseError.set(null);
    this.api
      .workspacePickerList(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (listing) => {
          if (requestId !== this.requestId) return;
          this.applyListing(listing, options.focus === true);
        },
        error: (error: unknown) => {
          if (requestId !== this.requestId) return;
          const message = harnessErrorMessage(error);
          if (!path) {
            this.browseLoading.set(false);
            this.browseError.set(message);
            if (options.focus) this.focusList();
            return;
          }
          // The folder does not exist yet: show the nearest folder that does, keeping the message,
          // so New folder can create it there.
          this.loadNearest(path, requestId, message, options.focus === true);
        },
      });
  }

  /** Lists the nearest ancestor of a missing folder; keeps the message of the refused path. */
  private loadNearest(
    missing: string,
    requestId: number,
    message: string,
    focus: boolean,
    depth = 0
  ): void {
    const parent = parentPath(missing);
    if (!parent || parent === missing || depth > 64) {
      if (requestId !== this.requestId) return;
      this.browseLoading.set(false);
      this.browseError.set(message);
      if (focus) this.focusList();
      return;
    }
    this.api
      .workspacePickerList(parent)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (listing) => {
          if (requestId !== this.requestId) return;
          this.applyListing(listing, focus);
          this.browseError.set(message);
        },
        error: () => {
          if (requestId !== this.requestId) return;
          this.loadNearest(parent, requestId, message, focus, depth + 1);
        },
      });
  }

  /** Apply a successful listing to the component signals. */
  private applyListing(listing: FolderBrowserListing, focus: boolean): void {
    this.browsePath.set(listing.path);
    this.browseHome.set(listing.home ?? null);
    this.browseEntries.set(
      (listing.entries ?? []).filter(
        (entry) => entry.type === "directory" && !entry.name.startsWith(".")
      )
    );
    this.browseTruncated.set(!!listing.truncated);
    this.browseLoading.set(false);
    this.browseError.set(null);
    if (focus) this.focusList();
  }

  /** Move the list when the host field names an existing folder; a missing path keeps the listing. */
  private scheduleProbe(target: string): void {
    if (this.probeTimer) clearTimeout(this.probeTimer);
    if (!target) {
      this.probeTimer = null;
      return;
    }
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null;
      if (!target || target === this.browsePath()) return;
      const requestId = ++this.requestId;
      this.api
        .workspacePickerList(target)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (listing) => {
            if (requestId !== this.requestId) return;
            this.applyListing(listing, false);
          },
          error: () => undefined,
        });
    }, 250);
  }

  /** Focus the first folder row, or the list surface when it has no row. */
  private focusList(): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const row = root.querySelector<HTMLElement>(
          '[data-testid^="new-workspace-browser-entry-"] button'
        );
        (row ?? root.querySelector<HTMLElement>('[data-testid="new-workspace-browser-list"]'))?.focus();
      },
      { injector: this.injector }
    );
  }

  /** Focus the inline new-folder input after opening the create row. */
  private focusCreateInput(): void {
    afterNextRender(
      () => {
        this.host.nativeElement
          .querySelector<HTMLElement>('[data-testid="new-workspace-browser-folder-name"] input')
          ?.focus();
      },
      { injector: this.injector }
    );
  }

  /**
   * @description Navigate into a directory entry.
   * @param {FolderBrowserEntry} entry - the entry to open; non-directory entries are ignored.
   * @returns {void}
   * @method
   */
  handleBrowseInto(entry: FolderBrowserEntry): void {
    if (entry.type !== "directory") return;
    this.loadBrowser(childPath(this.browsePath(), entry.name), { focus: true });
  }

  /**
   * @description Move the browser to the parent directory.
   * @summary No-op at the filesystem root.
   * @returns {void}
   * @method
   */
  handleBrowseUp(): void {
    const parent = parentPath(this.browsePath());
    if (!parent) return;
    this.loadBrowser(parent, { focus: true });
  }

  /**
   * @description List a breadcrumb part.
   * @param {string} path - absolute path of the clicked breadcrumb.
   * @returns {void}
   * @method
   */
  handleCrumbClick(path: string): void {
    if (!path || path === this.browsePath()) return;
    this.loadBrowser(path, { focus: true });
  }

  /**
   * @description Choose the listed directory.
   * @param {string} path - absolute directory path to emit with {@link useEvent}.
   * @returns {void}
   * @method
   */
  handleUseFolder(path: string): void {
    if (!path || !this.canUse()) return;
    this.useEvent.emit(path);
  }

  /**
   * @description Keyboard model of the list.
   * @summary Arrows move between folder rows, Home/End jump to the ends, Backspace goes up; Enter
   * enters through the focused row button itself.
   * @param {KeyboardEvent} event - the keydown event bubbling from a row.
   * @returns {void}
   * @method
   */
  handleListKeydown(event: KeyboardEvent): void {
    if (event.key === "Backspace") {
      event.preventDefault();
      this.handleBrowseUp();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const rows = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>(
        '[data-testid^="new-workspace-browser-entry-"] button'
      )
    );
    if (!rows.length) return;
    event.preventDefault();
    const active = this.host.nativeElement.ownerDocument.activeElement;
    const current = rows.findIndex((row) => row === active);
    let next: number;
    if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % rows.length;
    else if (event.key === "ArrowUp") next = current <= 0 ? rows.length - 1 : current - 1;
    else if (event.key === "Home") next = 0;
    else next = rows.length - 1;
    rows[next]?.focus();
  }

  /**
   * @description Open the inline new-folder row and focus its name field.
   * @returns {void}
   * @method
   */
  handleStartCreate(): void {
    this.newFolderName.set("");
    this.creatingFolder.set(true);
    this.focusCreateInput();
  }

  /**
   * @description Close the inline new-folder row without creating anything.
   * @returns {void}
   * @method
   */
  handleCancelCreate(): void {
    this.creatingFolder.set(false);
    this.newFolderName.set("");
  }

  /**
   * @description Create a folder from the inline name field on Enter.
   * @param {KeyboardEvent} event - keydown event of the name input.
   * @returns {void}
   * @method
   */
  handleCreateInputKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    this.handleCreateFolder();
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
    this.api
      .workspacePickerCreate(this.browsePath(), name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.browseBusy.set(false);
          this.creatingFolder.set(false);
          this.newFolderName.set("");
          this.loadBrowser(created || this.browsePath(), { focus: true });
        },
        error: (error: unknown) => {
          this.browseBusy.set(false);
          this.browseError.set(harnessErrorMessage(error));
        },
      });
  }
}
