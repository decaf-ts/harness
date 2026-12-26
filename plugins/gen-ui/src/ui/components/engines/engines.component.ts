/**
 * @module harness-genui/ui/components/engines/engines.component
 * @description List of the lazily installed rendering engines of the Gen UI settings.
 * @summary Every engine of the fixed list is drawn with what it draws, its size, host, licence
 * and state. Drawings start the download of an engine on first use; the settings screen can
 * still start, cancel and remove engines, and follows a running job through the updates entry,
 * with progress, Cancel and the failure reason. An installed engine offers Remove; a
 * damaged one offers to be installed again.
 * @class DcfHarnessGenUiEnginesComponent
 * @category Harness GenUI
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
  GENUI_ENGINES,
  GENUI_ENGINE_LABEL_KEYS,
  type GenuiEngineId,
  type GenuiEngineJob,
  type GenuiEngineSummary,
} from "../../../shared/engines";
import { GENUI_ENGINES_TRANSPORT } from "../../transport/engines.transport";
import { dcfHarnessGenuiEnginesTheme } from "./theme";
import type { IDcfHarnessGenUiEnginesTheme, IGenuiEngineRow } from "./theme";

/** Job states that mean an install is running. */
const ACTIVE: readonly GenuiEngineJob["state"][] = ["downloading", "verifying", "installing"];

/** Why a failed job failed, as a translation key suffix. */
const FAILURE_KEYS: Readonly<Record<NonNullable<GenuiEngineJob["code"]>, string>> = {
  integrity: "settings.genui.engines.failure.integrity",
  network: "settings.genui.engines.failure.network",
  "too-large": "settings.genui.engines.failure.toolarge",
  timeout: "settings.genui.engines.failure.timeout",
  failed: "settings.genui.engines.failure.failed",
};

const STEP_KEYS: Readonly<Partial<Record<GenuiEngineJob["state"], string>>> = {
  downloading: "settings.genui.engines.step.downloading",
  verifying: "settings.genui.engines.step.verifying",
  installing: "settings.genui.engines.step.installing",
};

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-genui-engines",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsItemComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./engines.component.html",
  styleUrl: "./engines.component.scss",
})
export class DcfHarnessGenuiEnginesComponent implements IDecafComponent {
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  readonly theme: IDcfHarnessGenUiEnginesTheme = dcfHarnessGenuiEnginesTheme;
  private readonly transport = inject(GENUI_ENGINES_TRANSPORT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly media = inject(NgxMediaService);
  private readonly controller = new AbortController();
  private followRun?: AbortController;

  readonly className = input("");
  readonly uid = input(`dcf-harness-genui-engines-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  private readonly summaries = signal<Readonly<Record<string, GenuiEngineSummary>>>({});
  protected readonly job = signal<GenuiEngineJob>({ id: null, state: "idle" });
  protected readonly offline = signal(false);
  protected readonly loadError = signal<string | null>(null);
  private readonly errors = signal<Readonly<Record<string, string>>>({});

  protected readonly rows = computed<readonly IGenuiEngineRow[]>(() => {
    const summaries = this.summaries();
    const job = this.job();
    return GENUI_ENGINES.map((engine) => {
      const summary = summaries[engine.id];
      const mine = job.id === engine.id;
      const installing = mine && ACTIVE.includes(job.state);
      const failed = mine && job.state === "failed";
      const state = installing ? "installing" : (summary?.state ?? "absent");
      const progress =
        installing && job.state === "downloading" && typeof job.progress === "number"
          ? Math.round(job.progress * 100)
          : undefined;
      return {
        id: engine.id,
        nameKey: GENUI_ENGINE_LABEL_KEYS[engine.id].name,
        descriptionKey: GENUI_ENGINE_LABEL_KEYS[engine.id].description,
        bytes: summary?.bytes ?? engine.bytes,
        host: summary?.host ?? engine.host,
        licence: summary?.licence ?? engine.licence,
        state: failed ? (summary?.state ?? "absent") : state,
        installing,
        progress,
        step: installing ? STEP_KEYS[job.state] : undefined,
        failureKey: failed ? (FAILURE_KEYS[job.code ?? "failed"] ?? FAILURE_KEYS.failed) : undefined,
      };
    });
  });
  protected readonly anyJob = computed(() => ACTIVE.includes(this.job().state));

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.media.isDarkModeSignal();
      untracked(() => this.media.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    inject(DestroyRef).onDestroy(() => {
      this.controller.abort();
      this.followRun?.abort();
    });
    void this.refresh();
    void this.follow();
  }

  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  protected stateKey(row: IGenuiEngineRow): string {
    if (row.installing) return "settings.genui.engines.state.installing";
    if (row.state === "installed") return "settings.genui.engines.state.installed";
    if (row.state === "damaged") return "settings.genui.engines.state.damaged";
    return "settings.genui.engines.state.absent";
  }

  protected rowError(id: GenuiEngineId): string | null {
    return this.errors()[id] ?? null;
  }

  protected formatSize(bytes: number): string {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected handleInstall(id: GenuiEngineId): void {
    this.clearError(id);
    this.transport
      .install(id, this.controller.signal)
      .then((job) => {
        this.job.set(job);
        this.followRun?.abort();
        this.followRun = undefined;
        void this.follow();
      })
      .catch((error: unknown) => this.fail(id, error));
  }

  protected handleCancel(id: GenuiEngineId): void {
    this.clearError(id);
    this.transport
      .cancel(id, this.controller.signal)
      .then((job) => {
        this.job.set(job);
        this.followRun?.abort();
        this.followRun = undefined;
        return this.refresh();
      })
      .catch((error: unknown) => this.fail(id, error));
  }

  protected handleRemove(id: GenuiEngineId): void {
    this.clearError(id);
    this.transport
      .remove(id, this.controller.signal)
      .then(() => this.refresh())
      .catch((error: unknown) => this.fail(id, error));
  }

  private async refresh(): Promise<void> {
    try {
      const list = await this.transport.list(this.controller.signal);
      if (this.controller.signal.aborted) return;
      const byId: Record<string, GenuiEngineSummary> = {};
      for (const engine of list) byId[engine.id] = engine;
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

  private async follow(): Promise<void> {
    if (this.followRun) return;
    const run = new AbortController();
    this.followRun = run;
    let previous: GenuiEngineJob["state"] = "idle";
    try {
      await this.transport.events((job) => {
        if (run.signal.aborted) return;
        this.job.set(job);
        const ended =
          job.state === "ready" || (job.state === "idle" && ACTIVE.includes(previous));
        previous = job.state;
        if (ended) void this.refresh();
      }, run.signal);
    } catch {
      // Without the updates entry the list still shows its last read; the actions still answer.
    } finally {
      if (this.followRun === run) this.followRun = undefined;
    }
  }

  private clearError(id: GenuiEngineId): void {
    this.errors.update((all) => {
      if (!(id in all)) return all;
      const next = { ...all };
      delete next[id];
      return next;
    });
  }

  private fail(id: GenuiEngineId, error: unknown): void {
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
