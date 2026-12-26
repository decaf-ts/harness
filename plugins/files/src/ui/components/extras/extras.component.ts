/**
 * @module harness-files/ui/components/extras/extras.component
 * @description List of the optional extras of the files panel, shown under the Files settings form.
 * @summary Every extra of the fixed list is drawn with what it opens, its size, host,
 * licence and state. Nothing is downloaded before the user asks: Install starts one job
 * and follows it through the updates entry, with progress and Cancel; an installed
 * extra offers Remove; a damaged extra offers to be installed again. A 404 of the list
 * route means the files plugin is off, and the list says so.
 * @class DcfHarnessFilesExtrasComponent
 * @category Harness Files
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import {
  FILES_EXTRAS,
  FILES_EXTRA_LABEL_KEYS,
  type FilesExtraId,
  type FilesExtraJob,
  type FilesExtraSummary,
} from "../../../shared/extras";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/extras.transport";
import { dcfHarnessFilesExtrasTheme } from "./theme";
import type { IDcfHarnessFilesExtrasTheme, IFilesExtraRow } from "./theme";

/** Job states that mean an install is running. */
const ACTIVE: readonly FilesExtraJob["state"][] = [
  "downloading",
  "verifying",
  "installing",
];

/** Why a failed job failed, as a translation key suffix. */
const FAILURE_KEYS: Readonly<Record<NonNullable<FilesExtraJob["code"]>, string>> = {
  integrity: "harness.files.extras.failure.integrity",
  network: "harness.files.extras.failure.network",
  "too-large": "harness.files.extras.failure.toolarge",
  timeout: "harness.files.extras.failure.timeout",
  failed: "harness.files.extras.failure.failed",
};

const STEP_KEYS: Readonly<Partial<Record<FilesExtraJob["state"], string>>> = {
  downloading: "harness.files.extras.step.downloading",
  verifying: "harness.files.extras.step.verifying",
  installing: "harness.files.extras.step.installing",
};

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-files-extras",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsItemComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./extras.component.html",
  styleUrl: "./extras.component.scss",
})
export class DcfHarnessFilesExtrasComponent implements IDecafComponent {
  /** Theme of one settings item used as a list row, and of the list around the rows. */
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  /** Tailwind class slots of the component. */
  readonly theme: IDcfHarnessFilesExtrasTheme = dcfHarnessFilesExtrasTheme;
  private readonly transport = inject(WORKSPACE_FILES_EXTRAS);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly media = inject(NgxMediaService);
  private readonly controller = new AbortController();

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-files-extras-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** State of each extra as the last list read answered it. */
  private readonly summaries = signal<Readonly<Record<string, FilesExtraSummary>>>({});
  /** Present install job, from the updates entry. */
  protected readonly job = signal<FilesExtraJob>({ id: null, state: "idle" });
  /** Whether the list route answered 404 (the files plugin is off). */
  protected readonly offline = signal(false);
  /** Why the list could not be read, or the action that failed. */
  protected readonly loadError = signal<string | null>(null);
  private readonly errors = signal<Readonly<Record<string, string>>>({});

  /** Rows of the six extras with their present state. */
  protected readonly rows = computed<readonly IFilesExtraRow[]>(() => {
    const summaries = this.summaries();
    const job = this.job();
    return FILES_EXTRAS.map((extra) => {
      const summary = summaries[extra.id];
      const mine = job.id === extra.id;
      const installing = mine && ACTIVE.includes(job.state);
      const failed = mine && job.state === "failed";
      const state = installing
        ? "installing"
        : (summary?.state ?? "absent");
      const progress =
        installing && job.state === "downloading" && typeof job.progress === "number"
          ? Math.round(job.progress * 100)
          : undefined;
      return {
        id: extra.id,
        nameKey: FILES_EXTRA_LABEL_KEYS[extra.id].name,
        descriptionKey: FILES_EXTRA_LABEL_KEYS[extra.id].description,
        bytes: summary?.bytes ?? extra.bytes,
        host: summary?.host ?? extra.host,
        licence: summary?.licence ?? extra.licence,
        state: failed ? (summary?.state ?? "absent") : state,
        installing,
        progress,
        step: installing ? STEP_KEYS[job.state] : undefined,
        failureKey: failed ? (FAILURE_KEYS[job.code ?? "failed"] ?? FAILURE_KEYS.failed) : undefined,
      };
    });
  });
  /** Whether any install is running, so another one waits. */
  protected readonly anyJob = computed(() => ACTIVE.includes(this.job().state));

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.media.isDarkModeSignal();
      untracked(() =>
        this.media.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark)
      );
    });
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    void this.refresh();
    void this.follow();
  }

  /** Root class joining the theme root and the caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** Translation key of the state a row shows. */
  protected stateKey(row: IFilesExtraRow): string {
    if (row.installing) return "harness.files.extras.state.installing";
    if (row.state === "installed") return "harness.files.extras.state.installed";
    if (row.state === "damaged") return "harness.files.extras.state.damaged";
    return "harness.files.extras.state.absent";
  }

  /** Error of the last action on one extra, or `null`. */
  protected rowError(id: FilesExtraId): string | null {
    return this.errors()[id] ?? null;
  }

  /** Human-readable byte size. */
  protected formatSize(bytes: number): string {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Starts installing one extra, or retries it after a failure. */
  protected handleInstall(id: FilesExtraId): void {
    this.clearError(id);
    this.transport
      .install(id, this.controller.signal)
      .then((job) => this.job.set(job))
      .catch((error: unknown) => this.fail(id, error));
  }

  /** Cancels the running install of one extra. */
  protected handleCancel(id: FilesExtraId): void {
    this.clearError(id);
    this.transport
      .cancel(id, this.controller.signal)
      .then((job) => {
        this.job.set(job);
        return this.refresh();
      })
      .catch((error: unknown) => this.fail(id, error));
  }

  /** Removes an installed extra. */
  protected handleRemove(id: FilesExtraId): void {
    this.clearError(id);
    this.transport
      .remove(id, this.controller.signal)
      .then(() => this.refresh())
      .catch((error: unknown) => this.fail(id, error));
  }

  /** Reads the extras and their state; a 404 means the plugin is off. */
  private async refresh(): Promise<void> {
    try {
      const list = await this.transport.list(this.controller.signal);
      if (this.controller.signal.aborted) return;
      const byId: Record<string, FilesExtraSummary> = {};
      for (const extra of list) byId[extra.id] = extra;
      this.summaries.set(byId);
      this.offline.set(false);
      this.loadError.set(null);
    } catch (error: unknown) {
      if (this.controller.signal.aborted) return;
      if (this.status(error) === 404) {
        this.offline.set(true);
        return;
      }
      this.loadError.set(this.reason(error));
    }
  }

  /** Follows the single install job through the updates entry. */
  private async follow(): Promise<void> {
    let previous: FilesExtraJob["state"] = "idle";
    try {
      await this.transport.events((job) => {
        if (this.controller.signal.aborted) return;
        this.job.set(job);
        const ended =
          job.state === "ready" ||
          (job.state === "idle" && ACTIVE.includes(previous));
        previous = job.state;
        if (ended) void this.refresh();
      }, this.controller.signal);
    } catch {
      // Without the updates entry the list still shows its last read; the actions still answer.
    }
  }

  private clearError(id: FilesExtraId): void {
    this.errors.update((all) => {
      if (!(id in all)) return all;
      const next = { ...all };
      delete next[id];
      return next;
    });
  }

  private fail(id: FilesExtraId, error: unknown): void {
    if (this.controller.signal.aborted) return;
    this.errors.update((all) => ({ ...all, [id]: this.reason(error) }));
  }

  private reason(error: unknown): string {
    return error instanceof Error && error.message ? error.message : String(error);
  }

  private status(error: unknown): number | undefined {
    if (!error || typeof error !== "object") return undefined;
    const record = error as Record<string, unknown>;
    if (typeof record["status"] === "number") return record["status"] as number;
    if (typeof record["statusCode"] === "number") return record["statusCode"] as number;
    return undefined;
  }
}
