/**
 * @module harness-usage/ui/components/screens
 * @description The usage: what the calls cost and, under it, the calls.
 * @summary Reads the sums of the calls and the first page of the calls together — again on Retry — and gives them
 * to the two screens: the groups to the attribution and the page of calls to the summary, which asks the next page
 * on Show more. The export reads every call only when its button is pressed. The layout of the usage
 * section of the settings and of the page `/usage` draws this same component and the title line whose export buttons
 * call `exportRows`; it has no title of its own.
 * As the view Usage of the orchestration page (`workspaceId` given) it reads only what one orchestration spent, once
 * and again at each board update, and draws the attribution with its three tables; with no orchestration open it
 * reads nothing.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, model, signal, untracked } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Dynamic, generateRandomValue, getNgxToast, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { HARNESS_PAGE_UPDATES, HarnessUiApi, harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import type { HarnessCostRow, OrchestrationUsage } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { catchError, forkJoin, of } from "rxjs";
import { downloadUsage } from "../../helpers/export";
import { lastDays } from "../../helpers/period";
import { followTheme } from "../../helpers/theme";
import { UsageHeadingHandler } from "../../handlers/heading.handler";
import { USAGE_COST_CLIENT } from "../../transport/cost.client";
import { DcfHarnessUsageAttributionComponent } from "../attribution/attribution.component";
import { DcfHarnessUsageSummaryComponent } from "../summary/summary.component";
import { harnessUsageScreensTheme, type IHarnessUsageScreensTheme } from "./theme";

/** Days on screen, today included. The text `harness.ai.usage.subtitle` names the number. */
const DAYS = 92;

/** Calls read by each page of the table, and again on each Show more. */
const CALLS_PAGE = 50;

/**
 * @description The two usage screens (`ngx-decaf-harness-usage-screens`)
 * @class DcfHarnessUsageScreensComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-screens",
  standalone: true,
  imports: [
    DcfHarnessUsageAttributionComponent,
    DcfHarnessUsageSummaryComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
  ],
  templateUrl: "./screens.component.html",
  styleUrl: "./screens.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageScreensComponent implements IDecafComponent, OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessUsageScreensTheme>>();
  protected readonly resolvedTheme = computed<IHarnessUsageScreensTheme>(() =>
    mergeTheme<IHarnessUsageScreensTheme>(harnessUsageScreensTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-usage-screens-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);
  /** Workspace of the orchestration page; given, the screens are the view Usage. */
  readonly workspaceId = input<string | null | undefined>(undefined);
  /** Conversation of the orchestration; none is no orchestration open. */
  readonly sessionId = input<string | null | undefined>(undefined);

  private readonly client = inject(USAGE_COST_CLIENT);
  private readonly api = inject(HarnessUiApi);
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  /** Whether the screen is the view Usage of the orchestration page. */
  protected readonly asView = computed(() => this.workspaceId() !== undefined);
  /** The calls equal where the screens group them, as the server added them up. */
  protected readonly groups = signal<readonly HarnessCostRow[]>([]);
  /** The calls read so far: the first page, and each next one after Show more. */
  protected readonly calls = signal<readonly HarnessCostRow[]>([]);
  /** How many calls the range has. */
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly moreError = signal<string | null>(null);
  protected readonly moreLoading = signal(false);
  protected readonly exporting = signal(false);
  /** What the orchestration spent, read as a view. */
  protected readonly viewUsage = signal<OrchestrationUsage | null>(null);
  /** Why the reading of the view failed, as text for the alert. */
  protected readonly viewError = signal<string | null>(null);
  /** Name of each agent by its id, for the table by agent. */
  protected readonly agentNames = signal<Readonly<Record<string, string>>>({});
  /** Page to read on the next Show more. */
  private nextPage = 2;
  private joined = false;
  private observing = false;
  private stopUpdates: (() => void) | null = null;
  private request = 0;

  constructor() {
    followTheme(this.enableDarkMode);
    this.destroyRef.onDestroy(() => {
      this.leaveHeading();
      this.stopObserving();
    });
    effect(() => {
      const off = !this.groups().length || this.exporting();
      for (const button of UsageHeadingHandler.buttons()) button.disabled.set(off);
    });
    effect(() => {
      if (!this.asView()) return;
      this.workspaceId();
      const sessionId = this.sessionId();
      untracked(() => this.loadView(sessionId));
    });
    effect(() => {
      if (!this.asView()) {
        untracked(() => this.stopObserving());
        return;
      }
      untracked(() => this.observe());
    });
  }

  /** Joins the heading of the usage page and reads the sums and the first page of calls. */
  ngOnInit(): void {
    if (this.asView()) return;
    this.joinHeading();
    this.load();
  }

  /** Reads the sums and the first page of calls, or what the orchestration spent when it is the view. */
  load(): void {
    if (this.asView()) {
      this.loadView(this.sessionId());
      return;
    }
    this.loading.set(true);
    this.failed.set(false);
    this.moreError.set(null);
    this.nextPage = 2;
    const range = lastDays(DAYS);
    Promise.all([this.client.groups(range), this.client.page(range, 1, CALLS_PAGE)])
      .then(
        ([groups, page]) => {
          this.groups.set(groups);
          this.calls.set(page.rows);
          this.total.set(page.total);
        },
        () => this.failed.set(true)
      )
      .finally(() => this.loading.set(false));
  }

  /**
   * Reads the next page of calls and adds the rows not already on screen, by their `id`.
   * A short page is the last one: `total` becomes the rows read, so Show more goes away even
   * when a call recorded meanwhile kept the server total above them. A failed page keeps the
   * rows and says why; nothing is asked again by itself.
   */
  more(): void {
    if (this.moreLoading() || this.calls().length >= this.total()) return;
    const range = lastDays(DAYS);
    const page = this.nextPage;
    this.moreLoading.set(true);
    this.moreError.set(null);
    this.client
      .page(range, page, CALLS_PAGE)
      .then(
        (answer) => {
          this.nextPage = page + 1;
          const seen = new Set(this.calls().map((row) => row.id).filter(Boolean));
          const fresh = answer.rows.filter((row) => !row.id || !seen.has(row.id));
          this.calls.update((rows) => [...rows, ...fresh]);
          // A page with fewer rows than one holds is the last one: nothing is left to read.
          this.total.set(answer.rows.length < CALLS_PAGE ? this.calls().length : answer.total);
        },
        () => this.moreError.set("harness.ai.usage.moreError")
      )
      .finally(() => this.moreLoading.set(false));
  }

  /**
   * @description Downloads every call of the range, in the asked format
   * @summary Reads all the calls only when called; the heading buttons are off while it reads. A failure is a toast.
   * @param {"csv"|"json"} format - format of the file.
   * @return {void}
   */
  exportRows(format: "csv" | "json"): void {
    if (!this.groups().length || this.exporting()) return;
    this.exporting.set(true);
    this.client
      .list(lastDays(DAYS))
      .then(
        (rows) => downloadUsage(rows, format),
        () => void getNgxToast().error(this.translate.instant("harness.ai.usage.exportError"))
      )
      .finally(() => this.exporting.set(false));
  }

  private joinHeading(): void {
    if (this.joined) return;
    this.joined = true;
    UsageHeadingHandler.screens.update((all) => [...all, this]);
  }

  private leaveHeading(): void {
    if (!this.joined) return;
    this.joined = false;
    UsageHeadingHandler.screens.update((all) => all.filter((entry) => entry !== this));
    // No place is left to export: the buttons of the closed headings go with the last screen.
    if (!UsageHeadingHandler.screens().length) UsageHeadingHandler.buttons.set([]);
  }

  private observe(): void {
    if (this.observing) return;
    this.observing = true;
    this.stopUpdates = this.updates?.observe(BOARD_UPDATES, "all", () => this.loadView(this.sessionId())) ?? null;
  }

  private stopObserving(): void {
    this.stopUpdates?.();
    this.stopUpdates = null;
    this.observing = false;
  }

  /** Reads what the orchestration of the conversation spent, with the names of the agents; an old answer is dropped. */
  private loadView(sessionId: string | null | undefined): void {
    if (!this.asView()) return;
    const request = ++this.request;
    if (!sessionId) {
      this.viewUsage.set(null);
      this.viewError.set(null);
      this.failed.set(false);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.failed.set(false);
    forkJoin({
      usage: this.api.boardUsage(sessionId),
      agents: this.api.agents().pipe(catchError(() => of([] as AgentProfileView[]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ usage, agents }) => {
          if (request !== this.request) return;
          const names: Record<string, string> = {};
          for (const agent of agents ?? []) names[agent.id] = agent.name;
          this.viewUsage.set(usage);
          this.agentNames.set(names);
          this.viewError.set(null);
          this.loading.set(false);
        },
        error: (failure: unknown) => {
          if (request !== this.request) return;
          this.viewError.set(harnessErrorMessage(failure));
          this.loading.set(false);
        },
      });
  }
}
