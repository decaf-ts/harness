/**
 * @module harness-usage/ui/components/screens
 * @description The usage screen: the overview with what the calls cost and the calls, the conversations with what
 * each cost, the agents with their finished tasks and tries, the budgets with every limit, the statement of a
 * month, and the window that changes a limit.
 * @summary Reads the sums, the first page of calls, the names, the budgets and the provider accounts together —
 * again on Retry or when the period or the provider changes — and gives the overview to the attribution and the
 * summary. Conversations and Agents read when their tab opens the first time, once by key (period and project
 * for conversations, period for agents). The statement reads one month when its tab opens and again when the
 * month changes. The budgets tab draws every limit of the chosen scope and the changes kept of them, and the window sends
 * one update with only the fields that changed. The tabs live in the address of `/usage` and in memory in the
 * settings. As the view Usage of the orchestration page (`workspaceId` given) it keeps what the teams slice gave it.
 */
import { NgClass, SlicePipe } from "@angular/common";
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, model, signal, untracked } from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, NavigationEnd, Router } from "@angular/router";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfProgressComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  getNgxToast,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_PAGE_UPDATES,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type {
  BudgetAlertView,
  BudgetUpdateRequest,
  BudgetView,
  BudgetsView,
  ChangeRecordView,
  HarnessCostRow,
  OrchestrationUsage,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessModalComponent,
  DcfHarnessModalSectionComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  DcfHarnessSettingsTabsComponent,
  harnessSettingsRowTheme,
} from "@decaf-ts/harness-core/ui";
import { BOARD_UPDATES, BUDGET_UPDATES } from "@decaf-ts/harness/shared";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { catchError, filter, firstValueFrom, forkJoin, map, of, startWith } from "rxjs";
import { usageAddress, type UsageView } from "../../helpers/address";
import { downloadStatement, downloadUsage } from "../../helpers/export";
import { formatCount, formatMoney, formatTimestamp } from "../../helpers/format";
import { dayOf, lastDays, monthLabel, monthOf, recentMonths } from "../../helpers/period";
import { followTheme } from "../../helpers/theme";
import { UsageHeadingHandler } from "../../handlers/heading.handler";
import type { HarnessCostNames, HarnessCostStatement } from "../../transport/cost-client";
import { USAGE_COST_CLIENT } from "../../transport/cost.client";
import { USAGE_ACCOUNT_TRANSPORT } from "../../transport/account.client";
import type { UsageAccount } from "../../../shared/accounts";
import {
  DcfHarnessUsageAttributionComponent,
  type HarnessBudgetGuardrails,
  type HarnessProviderBalance,
  type HarnessProviderLimit,
  type HarnessUsageBudget,
} from "../attribution/attribution.component";
import { DcfHarnessUsageSummaryComponent, type HarnessAgentLimit } from "../summary/summary.component";
import type { HarnessCostAgentLine, HarnessCostSessionLine } from "../../transport/cost-client";
import { harnessUsageScreensTheme, type IHarnessUsageScreensTheme } from "./theme";

/** Periods offered, in days. */
const PERIODS = [7, 14, 30, 92] as const;
/** Days on screen when no period was chosen. */
const DEFAULT_PERIOD = 92;
/** Calls read by each page of the table, and again on each Show more. */
const CALLS_PAGE = 50;
/** Conversations read by each page of the conversations table. */
const SESSIONS_PAGE = 50;
/** Views in the order of the tabs. */
const TABS = ["overview", "sessions", "agents", "budgets", "statement"] as const;
/** Months offered by the statement: the present one and the eleven before. */
const STATEMENT_MONTHS = 12;
/** Changes read by each page of the card Changes. */
const CHANGES_PAGE = 10;
/** Decimal marks accepted in a field of an amount. */
const NUMBER = /^[+-]?\d+(?:[.,]\d+)?$/;
/** Values read when the window of the limits opened, to send only what changed. */
interface BudgetBaseline {
  readonly limit: number | null;
  readonly daily: number | null;
  readonly perTask: number | null;
  readonly perRun: number | null;
  readonly askAbove: number | null;
  readonly currency: string;
  readonly alert: number;
  readonly onCap: "stop" | "ask";
  readonly cheaper: boolean;
  readonly providerCaps: Record<string, number>;
  readonly agentCaps: Record<string, number>;
}

/** One limit of a provider or an agent as typed in the window. */
interface CapDraft {
  readonly key: string;
  readonly value: string;
}

/** What is typed in the window of the limits. */
interface BudgetDraft {
  readonly limit: string;
  readonly daily: string;
  readonly perTask: string;
  readonly perRun: string;
  readonly askAbove: string;
  readonly currency: string;
  readonly alert: string;
  readonly onCap: "stop" | "ask";
  readonly cheaper: boolean;
  readonly providerCaps: readonly CapDraft[];
  readonly agentCaps: readonly CapDraft[];
}

/** Scope whose limits the window opens with. */
interface BudgetTarget {
  readonly scope: "company" | "project";
  readonly projectId: string | null;
}

/** Result of validating the window before Save. */
interface BudgetSave {
  readonly body: BudgetUpdateRequest;
  readonly errors: Readonly<Record<string, string>>;
  readonly changed: boolean;
}

const NOT_NUMBER = "harness.ai.usage.budget.notNumber";

/** Reads the raw text of a control event. */
function textOf(event: unknown): string {
  if (event && typeof event === "object" && "value" in event) {
    const value = (event as { value?: unknown }).value;
    return value === undefined || value === null ? "" : String(value);
  }
  return event === undefined || event === null ? "" : String(event);
}

/** Rounds a ratio of the budget to whole percent. */
function percentOf(ratio: number): number {
  return Math.round(ratio * 100);
}

/** Sorted keys of a cap map, for a stable comparison. */
function capsText(map: Readonly<Record<string, number>>): string {
  return JSON.stringify(Object.keys(map).sort().map((key) => [key, map[key]]));
}

/**
 * @description The usage screen (`ngx-decaf-harness-usage-screens`)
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
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfHarnessSettingsTabsComponent,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfProgressComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    NgClass,
    SlicePipe,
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
  /** Whether the address of the page `/usage` keeps the open tab and project. */
  readonly routed = input(false);

  private readonly client = inject(USAGE_COST_CLIENT);
  private readonly accountTransport = inject(USAGE_ACCOUNT_TRANSPORT);
  private readonly api = inject(HarnessUiApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** The address of the router as it changed last. */
  private readonly pageUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url)
    ),
    { initialValue: this.router.url }
  );
  private readonly language = toSignal(this.translate.onLangChange);

  /** Whether the address has the path `/usage`. */
  private readonly pagePath = computed(() => {
    try {
      return new URL(this.pageUrl() || "/", "http://harness.local").pathname === "/usage";
    } catch {
      return false;
    }
  });
  /** The address is the one read and written. */
  private readonly addressIsPage = computed(() => this.routed() && this.pagePath());
  private readonly address = computed(() => usageAddress(this.pageUrl()));
  private readonly memoryView = signal<UsageView>("overview");
  private readonly memoryProject = signal<string | null>(null);
  /** The view asked by the address or memory, including those with no tab yet. */
  protected readonly askedView = computed<UsageView>(() =>
    this.addressIsPage() ? this.address().view : this.memoryView()
  );
  /** The open tab: a view with no tab yet is the overview. */
  protected readonly view = computed<"overview" | "sessions" | "agents" | "budgets" | "statement">(() => {
    const asked = this.askedView();
    return asked === "budgets" || asked === "sessions" || asked === "agents" || asked === "statement"
      ? asked
      : "overview";
  });
  /** Index of the open tab. */
  protected readonly tabIndex = computed(() => Math.max(0, TABS.indexOf(this.view())));
  /** Project whose limits are shown, or `null` for all projects. */
  protected readonly project = computed<string | null>(() =>
    this.addressIsPage() ? this.address().project : this.memoryProject()
  );
  protected readonly tabs = [
    { key: "overview", title: "harness.ai.usage.view.overview" },
    { key: "sessions", title: "harness.ai.usage.view.sessions" },
    { key: "agents", title: "harness.ai.usage.view.agents" },
    { key: "budgets", title: "harness.ai.usage.view.budgets" },
    { key: "statement", title: "harness.ai.usage.view.statement" },
  ] as const;

  /** Whether the screen is the view Usage of the orchestration page. */
  protected readonly asView = computed(() => this.workspaceId() !== undefined);
  /** The calls equal where the screens group them, as the server added them up. */
  protected readonly groups = signal<readonly HarnessCostRow[]>([]);
  /** The calls read so far: the first page, and each next one after Show more. */
  protected readonly calls = signal<readonly HarnessCostRow[]>([]);
  /** How many calls the range has. */
  protected readonly total = signal(0);
  /** Names of the projects, tasks and agents; absent when the names could not be read. */
  protected readonly names = signal<HarnessCostNames | null>(null);
  /** Calls of the month when the period is shorter than the days gone; today and month to date read them. */
  protected readonly monthRows = signal<readonly HarnessCostRow[] | null>(null);
  /** Budgets and alerts of the installation. */
  protected readonly budgets = signal<BudgetsView | null>(null);
  protected readonly budgetsLoading = signal(true);
  protected readonly budgetsFailed = signal(false);
  /** Accounts of the providers. */
  protected readonly accounts = signal<readonly UsageAccount[]>([]);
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

  /** Chosen period in days. */
  protected readonly period = signal<number>(DEFAULT_PERIOD);
  protected readonly periods = PERIODS;
  /** Chosen provider, or empty for all. */
  protected readonly provider = signal("");
  /** Providers that have calls in the range. */
  protected readonly providers = computed(() => {
    const seen = new Set<string>();
    for (const row of this.groups()) if (row.provider) seen.add(row.provider);
    const list = [...seen].sort((left, right) => left.localeCompare(right));
    const chosen = this.provider();
    return chosen && !seen.has(chosen) ? [...list, chosen] : list;
  });
  /** Groups of the chosen provider. */
  protected readonly visibleGroups = computed(() =>
    this.provider() ? this.groups().filter((row) => row.provider === this.provider()) : this.groups()
  );
  /** Rows of the month for Today and month to date: always of every provider. */
  protected readonly monthDayRows = computed<readonly HarnessCostRow[] | null>(
    () => this.monthRows() ?? (this.provider() ? this.groups() : null)
  );
  /** Calls of the chosen provider. */
  protected readonly visibleCalls = computed(() =>
    this.provider() ? this.calls().filter((row) => row.provider === this.provider()) : this.calls()
  );
  /** Total the summary shows: the filtered rows while a provider is chosen. */
  protected readonly visibleTotal = computed(() =>
    this.provider() ? this.visibleCalls().length : this.total()
  );

  /** Options of the period select, in the language of the page. */
  protected readonly periodOptions = computed(() => {
    this.language();
    return PERIODS.map((days) => ({
      value: String(days),
      text: this.translate.instant("harness.ai.usage.period.days", { days }),
    }));
  });
  /** Options of the provider select, all providers first. */
  protected readonly providerOptions = computed(() => {
    this.language();
    return [
      { value: "", text: this.translate.instant("harness.ai.usage.allProviders") },
      ...this.providers().map((provider) => ({ value: provider, text: provider })),
    ];
  });

  /** Budget of the month of the overview, from the company layer. */
  protected readonly budget = computed<HarnessUsageBudget | null>(() => {
    const view = this.budgets()?.company;
    if (!view || !(view.limit > 0)) return null;
    return { currency: view.currency, limit: view.limit, spent: view.spent };
  });
  /** Guardrails of the company layer of the overview; without a limit only the rules of their own show. */
  protected readonly guardrails = computed<HarnessBudgetGuardrails | null>(() => {
    const view = this.budgets()?.company;
    if (!view) return null;
    const limited = view.limit > 0;
    if (!limited && view.perRun == null && view.askAbove == null) return null;
    return {
      perRunCap: view.perRun ?? undefined,
      hardStop: limited ? view.onCap === "stop" : undefined,
      askFirst: view.askAbove != null ? true : undefined,
      askAbove: view.askAbove ?? undefined,
      alertAt: limited ? percentOf(view.warningThreshold) : undefined,
      fallback: limited ? view.cheaperAtAlert : undefined,
    };
  });
  /** Limits of the provider accounts that answered. */
  protected readonly providerLimits = computed<readonly HarnessProviderLimit[]>(() => {
    this.language();
    const limits: HarnessProviderLimit[] = [];
    for (const account of this.accounts()) {
      if (account.status !== "ok") continue;
      if (this.provider() && account.id !== this.provider()) continue;
      const label = account.label || account.id;
      for (const window of account.windows ?? []) {
        limits.push({
          id: `${account.id}-${window.kind}${window.model ? `-${window.model}` : ""}`,
          label: `${label} · ${this.windowLabel(window.kind)}`,
          used: window.usedPercent,
          limit: 100,
          usedPercent: window.usedPercent,
        });
      }
    }
    return limits;
  });
  /** Balances left at the provider accounts, written as text. */
  protected readonly providerBalances = computed<readonly HarnessProviderBalance[]>(() => {
    const balances: HarnessProviderBalance[] = [];
    for (const account of this.accounts()) {
      if (account.status !== "ok" || !account.balance) continue;
      if (this.provider() && account.id !== this.provider()) continue;
      balances.push({
        id: account.id,
        label: account.label || account.id,
        amount: account.balance.remaining,
        currency: account.balance.currency,
      });
    }
    return balances;
  });
  /** Limit of each project by its id, for the tree and the card of projects. */
  protected readonly projectBudgets = computed<Readonly<Record<string, number>>>(() => {
    const limits: Record<string, number> = {};
    for (const project of this.budgets()?.projects ?? []) {
      if (project.view.limit > 0) limits[project.projectId] = project.view.limit;
    }
    return limits;
  });

  /** Worst alert over the tabs, or `null` when none is at alert. */
  protected readonly worstAlert = computed<BudgetAlertView | null>(() => {
    const alerts = this.budgets()?.alerts ?? [];
    return alerts.find((alert) => alert.state === "hard-stop") ?? alerts[0] ?? null;
  });
  protected readonly alertText = computed(() => {
    this.language();
    const alert = this.worstAlert();
    if (!alert) return "";
    const name = alert.label || alert.name || this.translate.instant("harness.ai.usage.budget.company");
    const main =
      alert.state === "hard-stop"
        ? this.translate.instant("harness.ai.usage.alert.full", { name })
        : this.translate.instant("harness.ai.usage.alert.near", {
            name,
            percent: alert.cap > 0 ? Math.round((alert.spent / alert.cap) * 100) : 100,
          });
    const others = (this.budgets()?.alerts?.length ?? 1) - 1;
    return others > 0
      ? `${main} ${this.translate.instant("harness.ai.usage.alert.more", { count: others })}`
      : main;
  });

  /** Scope options of the budgets tab. */
  protected readonly scopeOptions = computed(() => {
    this.language();
    const options = [{ value: "", text: this.translate.instant("harness.ai.usage.budget.company") }];
    const projects = new Map<string, string>();
    for (const project of this.budgets()?.projects ?? []) projects.set(project.projectId, project.name);
    const named = this.names()?.projects ?? {};
    for (const [id, entry] of Object.entries(named)) {
      if (!projects.has(id)) projects.set(id, typeof entry === "string" ? entry : entry.name);
    }
    for (const [id, name] of [...projects.entries()].sort((left, right) => left[1].localeCompare(right[1]))) {
      options.push({ value: id, text: name || id });
    }
    const chosen = this.project();
    if (chosen && !projects.has(chosen)) options.push({ value: chosen, text: chosen });
    return options;
  });
  /** Scope of the budgets tab: `null` is the company. */
  protected readonly budgetScope = computed<string | null>(() => this.project());
  /** Layer shown by the budgets tab. */
  protected readonly layer = computed<BudgetView | null>(() => {
    const budgets = this.budgets();
    if (!budgets) return null;
    const project = this.project();
    if (!project) return budgets.company ?? null;
    return budgets.projects?.find((entry) => entry.projectId === project)?.view ?? null;
  });
  /** Name of the scope whose limits are shown. */
  protected readonly scopeName = computed(() => {
    this.language();
    const project = this.project();
    if (!project) return this.translate.instant("harness.ai.usage.budget.company");
    const found = this.budgets()?.projects?.find((entry) => entry.projectId === project);
    return found?.name || this.projectName(project);
  });
  /** Providers with a cap in the shown layer. */
  protected readonly budgetProviders = computed(() =>
    (this.layer()?.providerUsage ?? []).filter((entry) => entry.cap !== null)
  );
  /** Agents with a cap in the shown layer. */
  protected readonly budgetAgents = computed(() =>
    (this.layer()?.agentUsage ?? []).filter((entry) => entry.cap !== null)
  );
  /** Projects with a limit, the ones at alert first. */
  protected readonly budgetProjects = computed(() => {
    const order: Record<string, number> = { "hard-stop": 0, warning: 1, ok: 2, unset: 3 };
    return [...(this.budgets()?.projects ?? [])].sort((left, right) => {
      const state = (order[left.view.state] ?? 3) - (order[right.view.state] ?? 3);
      if (state !== 0) return state;
      const ratio = right.view.usageRatio - left.view.usageRatio;
      if (ratio !== 0 && !Number.isNaN(ratio)) return ratio;
      return left.name.localeCompare(right.name);
    });
  });

  /** Changes read for the budgets tab. */
  protected readonly changesRows = signal<readonly ChangeRecordView[]>([]);
  protected readonly changesTotal = signal(0);
  protected readonly changesLoading = signal(false);
  protected readonly changesError = signal<string | null>(null);
  protected readonly changesMoreError = signal<string | null>(null);
  private readonly changesScope = signal<string | null>(null);
  private readonly changesPage = signal(0);
  /** Subject of the changes shown: the company or the project. */
  protected readonly changesSubject = computed(() => this.project() || "company");

  /** Conversations of the chosen period and project. */
  protected readonly sessionLines = signal<readonly HarnessCostSessionLine[]>([]);
  protected readonly sessionsTotal = signal(0);
  protected readonly sessionsLoading = signal(false);
  protected readonly sessionsFailed = signal(false);
  protected readonly sessionsMoreLoading = signal(false);
  protected readonly sessionsMoreError = signal<string | null>(null);
  private readonly sessionsKey = signal<string | null>(null);
  private sessionsNextPage = 2;
  private sessionsRequest = 0;
  /** Agents of the chosen period. */
  protected readonly agentLines = signal<readonly HarnessCostAgentLine[]>([]);
  protected readonly agentsLoading = signal(false);
  protected readonly agentsFailed = signal(false);
  private readonly agentsKey = signal<string | null>(null);
  private agentsRequest = 0;
  /** Chosen month of the statement: the present one first. */
  protected readonly statementMonth = signal(monthOf(new Date()));
  /** Statement of the chosen month. */
  protected readonly statement = signal<HarnessCostStatement | null>(null);
  protected readonly statementLoading = signal(false);
  protected readonly statementFailed = signal(false);
  private readonly statementKey = signal<string | null>(null);
  private statementRequest = 0;
  /** Options of the month select of the statement: the present month and the eleven before. */
  protected readonly statementMonthOptions = computed(() => {
    this.language();
    const locale = this.translate.currentLang || undefined;
    return recentMonths(STATEMENT_MONTHS).map((month) => ({ value: month, text: monthLabel(month, locale) }));
  });
  /** Conversation opened into its calls, and the calls read for it. */
  protected readonly openSessionId = signal<string | null>(null);
  protected readonly sessionCalls = signal<readonly HarnessCostRow[]>([]);
  protected readonly sessionCallsTotal = signal(0);
  protected readonly sessionCallsLoading = signal(false);
  protected readonly sessionCallsFailed = signal(false);
  protected readonly sessionCallsMoreLoading = signal(false);
  protected readonly sessionCallsMoreError = signal<string | null>(null);
  private sessionNextPage = 2;
  private sessionRequest = 0;
  /** Limit of the month of each agent, from the company layer. */
  protected readonly agentLimits = computed<Readonly<Record<string, HarnessAgentLimit>>>(() => {
    const company = this.budgets()?.company;
    const limits: Record<string, HarnessAgentLimit> = {};
    if (!company) return limits;
    for (const entry of company.agentUsage ?? []) {
      if (entry.cap && entry.cap > 0) {
        limits[entry.agentId] = { spent: entry.spent, cap: entry.cap };
      }
    }
    return limits;
  });

  /** The window of the limits. */
  protected readonly modalOpen = signal(false);
  protected readonly modalDraft = signal<BudgetDraft | null>(null);
  protected readonly modalErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly modalSaveError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly modalScope = signal<BudgetTarget>({ scope: "company", projectId: null });
  private readonly modalBaseline = signal<BudgetBaseline | null>(null);
  /** Provider chosen to add a limit of a provider. */
  protected readonly providerAdd = signal("");
  /** Agent chosen to add a limit of an agent. */
  protected readonly agentAdd = signal("");
  protected readonly rowTheme = harnessSettingsRowTheme;

  protected readonly count = formatCount;
  protected readonly money = formatMoney;
  protected readonly timestamp = formatTimestamp;

  /** Page to read on the next Show more. */
  private nextPage = 2;
  private joined = false;
  private observing = false;
  private stopUpdates: (() => void) | null = null;
  private stopBudgetUpdates: (() => void) | null = null;
  private destroyed = false;
  private request = 0;
  private costRequest = 0;
  private budgetRequest = 0;
  private accountRequest = 0;
  private changesRequest = 0;

  constructor() {
    followTheme(this.enableDarkMode);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.leaveHeading();
      this.stopObserving();
      this.stopBudgetUpdates?.();
    });
    effect(() => {
      const available =
        this.view() === "statement" ? (this.statement()?.lines.length ?? 0) > 0 : this.groups().length > 0;
      const off = !available || this.exporting();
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
    effect(() => {
      if (this.asView() || this.view() !== "budgets") return;
      const subject = this.changesSubject();
      untracked(() => {
        if (subject && this.changesScope() !== subject) this.loadChanges(true);
      });
    });
    effect(() => {
      if (this.asView() || this.view() !== "sessions") return;
      const key = `${this.period()}|${this.project() ?? ""}`;
      untracked(() => {
        if (this.sessionsKey() !== key) {
          if (this.openSessionId()) this.openSession(null);
          this.loadSessions(key, true);
        }
      });
    });
    effect(() => {
      if (this.asView() || this.view() !== "agents") return;
      const key = String(this.period());
      untracked(() => {
        if (this.agentsKey() !== key) this.loadAgents(key);
      });
    });
    effect(() => {
      if (this.asView() || this.view() !== "statement") return;
      const month = this.statementMonth();
      untracked(() => {
        if (this.statementKey() !== month) this.loadStatement(month);
      });
    });
  }

  /** Joins the heading, reads the data and observes the budget changes. */
  ngOnInit(): void {
    if (this.asView()) return;
    this.joinHeading();
    this.load();
    if (!this.stopBudgetUpdates) {
      this.stopBudgetUpdates = this.updates?.observe(BUDGET_UPDATES, "all", () => this.loadBudgets()) ?? null;
    }
  }

  /** Reads the sums, the names, the budgets and the accounts together. */
  load(): void {
    if (this.asView()) {
      this.loadView(this.sessionId());
      return;
    }
    this.loadCost();
    this.loadBudgets();
    this.loadAccounts();
  }

  /** Reads the sums, the first page of calls and the names of the chosen period. */
  private loadCost(): void {
    const request = ++this.costRequest;
    this.loading.set(true);
    this.failed.set(false);
    this.moreError.set(null);
    this.nextPage = 2;
    const days = this.period();
    const range = lastDays(days);
    const month = this.monthRange(days);
    Promise.all([
      this.client.groups(range),
      this.client.page(range, 1, CALLS_PAGE),
      month ? this.client.groups(month).catch(() => null) : Promise.resolve(null),
    ])
      .then(
        ([groups, page, monthGroups]) => {
          if (this.destroyed || request !== this.costRequest) return;
          this.groups.set(groups);
          this.calls.set(page.rows);
          this.total.set(page.total);
          this.monthRows.set(monthGroups);
        },
        () => {
          if (this.destroyed || request !== this.costRequest) return;
          this.failed.set(true);
        }
      )
      .finally(() => {
        if (!this.destroyed && request === this.costRequest) this.loading.set(false);
      });
    this.client.names(range).then(
      (names) => {
        if (!this.destroyed && request === this.costRequest) this.names.set(names);
      },
      () => {
        if (!this.destroyed && request === this.costRequest) this.names.set(null);
      }
    );
    const opened = this.openSessionId();
    if (opened) this.openSession(opened);
  }

  /** Reads the budgets; its failure shows in the budgets tab with Retry. */
  loadBudgets(): void {
    const request = ++this.budgetRequest;
    this.budgetsLoading.set(true);
    this.budgetsFailed.set(false);
    firstValueFrom(this.api.budgets()).then(
      (view) => {
        if (this.destroyed || request !== this.budgetRequest) return;
        if (view && typeof view === "object" && view.company) {
          this.budgets.set(view);
        } else {
          this.budgets.set(null);
          this.budgetsFailed.set(true);
        }
        this.budgetsLoading.set(false);
      },
      () => {
        if (this.destroyed || request !== this.budgetRequest) return;
        this.budgetsFailed.set(true);
        this.budgetsLoading.set(false);
      }
    );
  }

  /** Reads the accounts of the providers; a failure leaves the part absent. */
  private loadAccounts(): void {
    const request = ++this.accountRequest;
    this.accountTransport.accounts().then(
      (accounts) => {
        if (!this.destroyed && request === this.accountRequest) this.accounts.set(Array.isArray(accounts) ? accounts : []);
      },
      () => {
        if (!this.destroyed && request === this.accountRequest) this.accounts.set([]);
      }
    );
  }

  /** First day of the month to today, when the period is shorter than the days gone in the month. */
  private monthRange(days: number): { from: string; to: string } | null {
    const now = new Date();
    if (days >= now.getDate()) return null;
    return {
      from: dayOf(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: dayOf(now),
    };
  }

  /** A tab was chosen. */
  protected chooseTab(index: number): void {
    const view: UsageView = TABS[index] ?? "overview";
    this.setView(view);
  }

  /** Reads the conversations of the chosen period and project from the first page. */
  protected loadSessions(key: string, reset: boolean): void {
    if (!reset && this.sessionsMoreLoading()) return;
    const request = ++this.sessionsRequest;
    const page = reset ? 1 : this.sessionsNextPage;
    this.sessionsKey.set(key);
    if (reset) {
      this.sessionsLoading.set(true);
      this.sessionsFailed.set(false);
      this.sessionsMoreError.set(null);
      this.sessionLines.set([]);
      this.sessionsTotal.set(0);
      this.sessionsNextPage = 2;
    } else {
      this.sessionsMoreLoading.set(true);
      this.sessionsMoreError.set(null);
    }
    this.client
      .sessions(lastDays(this.period()), this.project(), page, SESSIONS_PAGE)
      .then(
        (answer) => {
          if (this.destroyed || request !== this.sessionsRequest) return;
          if (reset) {
            this.sessionLines.set(answer.rows);
          } else {
            const seen = new Set(this.sessionLines().map((line) => line.sessionId));
            this.sessionLines.update((lines) => [...lines, ...answer.rows.filter((line) => !seen.has(line.sessionId))]);
            this.sessionsNextPage = page + 1;
          }
          this.sessionsTotal.set(
            !reset && answer.rows.length < SESSIONS_PAGE ? this.sessionLines().length : answer.total
          );
        },
        () => {
          if (this.destroyed || request !== this.sessionsRequest) return;
          if (reset) this.sessionsFailed.set(true);
          else this.sessionsMoreError.set("harness.ai.usage.moreError");
        }
      )
      .finally(() => {
        if (this.destroyed || request !== this.sessionsRequest) return;
        this.sessionsLoading.set(false);
        this.sessionsMoreLoading.set(false);
      });
  }

  /** Retry of the conversations card reads its first page again. */
  protected retrySessions(): void {
    this.loadSessions(`${this.period()}|${this.project() ?? ""}`, true);
  }

  /** Reads the next page of conversations. */
  protected moreSessions(): void {
    if (this.sessionsMoreLoading() || this.sessionLines().length >= this.sessionsTotal()) return;
    this.loadSessions(this.sessionsKey() ?? `${this.period()}|${this.project() ?? ""}`, false);
  }

  /** Reads the agents of the chosen period. */
  protected loadAgents(key: string): void {
    const request = ++this.agentsRequest;
    this.agentsKey.set(key);
    this.agentsLoading.set(true);
    this.agentsFailed.set(false);
    this.client.agents(lastDays(this.period())).then(
      (agents) => {
        if (this.destroyed || request !== this.agentsRequest) return;
        this.agentLines.set(agents);
        this.agentsLoading.set(false);
      },
      () => {
        if (this.destroyed || request !== this.agentsRequest) return;
        this.agentsFailed.set(true);
        this.agentsLoading.set(false);
      }
    );
  }

  /** Retry of the agents card reads the period again. */
  protected retryAgents(): void {
    this.loadAgents(String(this.period()));
  }

  /** Reads the statement of a month; an older read is dropped. */
  protected loadStatement(month: string): void {
    const request = ++this.statementRequest;
    this.statementKey.set(month);
    this.statementLoading.set(true);
    this.statementFailed.set(false);
    this.client.statement(month).then(
      (answer) => {
        if (this.destroyed || request !== this.statementRequest) return;
        this.statement.set(answer);
        this.statementLoading.set(false);
      },
      () => {
        if (this.destroyed || request !== this.statementRequest) return;
        this.statementFailed.set(true);
        this.statementLoading.set(false);
      }
    );
  }

  /** Retry of the statement card reads the chosen month again. */
  protected retryStatement(): void {
    this.loadStatement(this.statementMonth());
  }

  /** A month was chosen in the statement tab. */
  protected chooseStatementMonth(event: unknown): void {
    const month = textOf(event);
    if (!/^\d{4}-\d{2}$/.test(month) || month === this.statementMonth()) return;
    this.statementMonth.set(month);
  }

  /** Opens one conversation into its calls, or closes it with `null`. */
  protected openSession(sessionId: string | null): void {
    this.openSessionId.set(sessionId);
    const request = ++this.sessionRequest;
    this.sessionCalls.set([]);
    this.sessionCallsTotal.set(0);
    this.sessionCallsFailed.set(false);
    this.sessionCallsMoreError.set(null);
    this.sessionCallsMoreLoading.set(false);
    this.sessionNextPage = 2;
    if (!sessionId) {
      this.sessionCallsLoading.set(false);
      return;
    }
    this.sessionCallsLoading.set(true);
    this.client.page(lastDays(this.period()), 1, CALLS_PAGE, sessionId).then(
      (answer) => {
        if (this.destroyed || request !== this.sessionRequest) return;
        this.sessionCalls.set(answer.rows);
        this.sessionCallsTotal.set(answer.total);
        this.sessionCallsLoading.set(false);
      },
      () => {
        if (this.destroyed || request !== this.sessionRequest) return;
        this.sessionCallsFailed.set(true);
        this.sessionCallsLoading.set(false);
      }
    );
  }

  /** Reads the next page of calls of the open conversation. */
  protected moreSessionCalls(): void {
    const sessionId = this.openSessionId();
    if (!sessionId || this.sessionCallsMoreLoading() || this.sessionCalls().length >= this.sessionCallsTotal()) return;
    const request = ++this.sessionRequest;
    const page = this.sessionNextPage;
    this.sessionCallsMoreLoading.set(true);
    this.sessionCallsMoreError.set(null);
    this.client.page(lastDays(this.period()), page, CALLS_PAGE, sessionId).then(
      (answer) => {
        if (this.destroyed || request !== this.sessionRequest) return;
        this.sessionNextPage = page + 1;
        const seen = new Set(this.sessionCalls().map((row) => row.id).filter(Boolean));
        const fresh = answer.rows.filter((row) => !row.id || !seen.has(row.id));
        this.sessionCalls.update((rows) => [...rows, ...fresh]);
        this.sessionCallsTotal.set(
          answer.rows.length < CALLS_PAGE ? this.sessionCalls().length : answer.total
        );
        this.sessionCallsMoreLoading.set(false);
      },
      () => {
        if (this.destroyed || request !== this.sessionRequest) return;
        this.sessionCallsMoreError.set("harness.ai.usage.moreError");
        this.sessionCallsMoreLoading.set(false);
      }
    );
  }

  /** Opens the budgets tab. */
  protected openBudgets(): void {
    this.setView("budgets");
  }

  /** Writes the view in the address of the page or in memory. */
  private setView(view: UsageView): void {
    if (this.addressIsPage()) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { view },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    } else {
      this.memoryView.set(view);
    }
  }

  /** A project was chosen in the budgets tab. */
  protected chooseProject(project: string | null): void {
    const value = project && project.trim() ? project : null;
    if (this.addressIsPage()) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { project: value },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    } else {
      this.memoryProject.set(value);
    }
  }

  /** A project of the card of projects was chosen. */
  protected openProject(project: string): void {
    this.chooseProject(project);
  }

  /** Whether the project is the one shown. */
  protected isProject(project: string): boolean {
    return this.project() === project;
  }

  /** A period was chosen in the select. */
  protected changePeriod(event: unknown): void {
    const days = Number(textOf(event));
    if (!Number.isFinite(days) || days <= 0 || days === this.period()) return;
    this.period.set(days);
    this.loadCost();
  }

  /** A scope was chosen in the budgets tab. */
  protected chooseScope(event: unknown): void {
    const value = textOf(event);
    this.chooseProject(value || null);
  }

  /** A provider was chosen to add a limit of a provider. */
  protected setProviderAdd(event: unknown): void {
    this.providerAdd.set(textOf(event));
  }

  /** An agent was chosen to add a limit of an agent. */
  protected setAgentAdd(event: unknown): void {
    this.agentAdd.set(textOf(event));
  }

  /** Raw text of an event. */
  protected textOfEvent(event: unknown): string {
    return textOf(event);
  }

  /** Id of a control of the window, linked by its label. */
  protected fieldId(name: string): string {
    return `${this.uid()}-${name}`;
  }

  /** A provider was chosen in the select. */
  protected changeProvider(event: unknown): void {
    const provider = textOf(event);
    if (provider === this.provider()) return;
    this.provider.set(provider);
    this.loadCost();
  }

  /** Reads the next page of calls and adds the rows not already on screen, by their `id`. */
  more(): void {
    if (this.moreLoading() || this.calls().length >= this.total()) return;
    const range = lastDays(this.period());
    const page = this.nextPage;
    this.moreLoading.set(true);
    this.moreError.set(null);
    this.client
      .page(range, page, CALLS_PAGE)
      .then(
        (answer) => {
          if (this.destroyed) return;
          this.nextPage = page + 1;
          const seen = new Set(this.calls().map((row) => row.id).filter(Boolean));
          const fresh = answer.rows.filter((row) => !row.id || !seen.has(row.id));
          this.calls.update((rows) => [...rows, ...fresh]);
          this.total.set(answer.rows.length < CALLS_PAGE ? this.calls().length : answer.total);
        },
        () => {
          if (!this.destroyed) this.moreError.set("harness.ai.usage.moreError");
        }
      )
      .finally(() => {
        if (!this.destroyed) this.moreLoading.set(false);
      });
  }

  /**
   * @description Downloads the statement while its tab is open, else every call of the range, in the asked format
   * @summary With the statement open and its month read, the file is the statement of that month, named
   * `harness-statement-<YYYY-MM>.csv` or `.json`. Otherwise every call of the chosen period is read only when
   * pressed, with the project names, their billing codes and the try of each call.
   * @param {"csv"|"json"} format - format of the file.
   * @return {void}
   */
  exportRows(format: "csv" | "json"): void {
    if (this.exporting()) return;
    if (this.view() === "statement") {
      const statement = this.statement();
      if (!statement || !statement.lines.length) return;
      downloadStatement(statement, format);
      return;
    }
    if (!this.groups().length) return;
    this.exporting.set(true);
    this.client
      .list(lastDays(this.period()))
      .then(
        (rows) => {
          if (!this.destroyed) downloadUsage(rows, format, this.names());
        },
        () => {
          if (!this.destroyed) void getNgxToast().error(this.translate.instant("harness.ai.usage.exportError"));
        }
      )
      .finally(() => {
        if (!this.destroyed) this.exporting.set(false);
      });
  }

  /** Name of a project, task or agent by its id; an id with no name stays the id. */
  protected nameOf(kind: "project" | "task" | "agent", id: string | undefined): string {
    if (!id) return "—";
    const names = this.names();
    if (kind === "project") {
      const project = names?.projects?.[id];
      return typeof project === "string" ? project : project?.name || id;
    }
    const map = kind === "task" ? names?.tasks : names?.agents;
    return map?.[id] || id;
  }

  /** Name of a project by its id, also from the budgets. */
  protected projectName(id: string): string {
    const found = this.budgets()?.projects?.find((entry) => entry.projectId === id);
    return found?.name || this.nameOf("project", id);
  }

  /** Name of an agent by its id. */
  protected agentName(id: string): string {
    const alert = this.budgets()?.alerts?.find((entry) => entry.limit === `agent:${id}`);
    return alert?.label || this.nameOf("agent", id);
  }

  /** Label of a provider by its id, from the alerts when one names it. */
  protected providerName(provider: string): string {
    const alert = this.budgets()?.alerts?.find((entry) => entry.limit === `provider:${provider}`);
    return alert?.label || provider;
  }

  /** Label of a window of a provider account. */
  private windowLabel(kind: string): string {
    const known = ["week", "window", "quota"];
    return known.includes(kind) ? this.translate.instant(`harness.ai.usage.account.window.${kind}`) : kind;
  }

  /** Whole percent of a ratio, never over 100. */
  protected percent(used: number, limit: number): number {
    return limit ? Math.min(100, Math.max(0, Math.round((used / limit) * 100))) : 0;
  }

  /** Color of a badge for the state of a limit. */
  protected stateColor(state: string): "error" | "warning" | "light" {
    return state === "hard-stop" ? "error" : state === "warning" ? "warning" : "light";
  }

  /** Percent of the alert threshold of a layer. */
  protected alertPercent(layer: BudgetView): number {
    return percentOf(layer.warningThreshold);
  }

  /** Amounts of the other currencies of the layer, joined. */
  protected otherCurrencies(layer: BudgetView): string {
    return (layer.uncounted ?? []).map((entry) => formatMoney(entry.amount, entry.currency)).join(", ");
  }

  /** Reads one page of the changes of the subject shown. */
  protected loadChanges(reset: boolean): void {
    const subject = this.changesSubject();
    if (!subject || (!reset && this.changesLoading())) return;
    const request = ++this.changesRequest;
    const page = reset ? 1 : this.changesPage() + 1;
    this.changesLoading.set(true);
    if (reset) {
      this.changesScope.set(subject);
      this.changesMoreError.set(null);
      this.changesError.set(null);
      this.changesRows.set([]);
      this.changesTotal.set(0);
      this.changesPage.set(0);
    }
    this.api
      .changes("budget", subject, page, CHANGES_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (answer) => {
          if (request !== this.changesRequest || subject !== this.changesSubject()) return;
          const rows = answer?.rows ?? [];
          if (reset) {
            this.changesRows.set(rows);
          } else {
            const seen = new Set(this.changesRows().map((row) => row.id));
            this.changesRows.update((current) => [...current, ...rows.filter((row) => !seen.has(row.id))]);
          }
          this.changesTotal.set(answer?.total ?? rows.length);
          this.changesPage.set(page);
          this.changesLoading.set(false);
        },
        error: () => {
          if (request !== this.changesRequest || subject !== this.changesSubject()) return;
          if (reset) this.changesError.set("harness.ai.usage.error");
          else this.changesMoreError.set("harness.ai.usage.error");
          this.changesLoading.set(false);
        },
      });
  }

  /** Reads the next page of changes. */
  protected moreChanges(): void {
    if (this.changesLoading()) return;
    if (this.changesRows().length >= this.changesTotal() && !this.changesMoreError()) return;
    this.changesMoreError.set(null);
    this.loadChanges(false);
  }

  /** Who made a change, in the language of the page. */
  protected changeWho(row: ChangeRecordView): string {
    this.language();
    if (!row.by || row.by === "person") return this.translate.instant("harness.ai.usage.budget.you");
    if (row.by.startsWith("device:")) {
      return this.translate.instant("harness.ai.usage.budget.device", { name: row.by.slice("device:".length) });
    }
    return row.by;
  }

  /** What changed in one change row, one line for each field. */
  protected changeText(row: ChangeRecordView): string {
    this.language();
    const before = row.before ?? {};
    const after = row.after ?? {};
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    const currency = String(after["currency"] ?? before["currency"] ?? this.budgets()?.company?.currency ?? "USD");
    const lines: string[] = [];
    for (const key of keys) {
      const old = before[key];
      const now = after[key];
      if (capsTextLess(old) === capsTextLess(now)) continue;
      lines.push(
        this.translate.instant("harness.ai.usage.budget.changed", {
          field: key,
          before: this.changeValue(key, old, currency),
          after: this.changeValue(key, now, currency),
        })
      );
    }
    return lines.join("; ") || this.timestamp(row.at);
  }

  /** Formats one value of a change row. */
  private changeValue(field: string, value: unknown, currency: string): string {
    if (value === undefined || value === null) return this.translate.instant("harness.ai.usage.budget.none");
    if (typeof value === "boolean") {
      return this.translate.instant(value ? "harness.ai.usage.on" : "harness.ai.usage.off");
    }
    if (field === "warningThreshold" && typeof value === "number") return `${percentOf(value)}%`;
    if (field === "onCap") {
      return this.translate.instant(
        value === "ask" ? "harness.ai.usage.budget.ask" : "harness.ai.usage.budget.stop"
      );
    }
    if (field === "currency") return String(value);
    if (typeof value === "object") {
      return Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => `${key}: ${String(item)}`)
        .join(", ");
    }
    if (typeof value === "number" && ["limit", "daily", "perTask", "perRun", "askAbove"].includes(field)) {
      return formatMoney(value, currency);
    }
    return String(value);
  }

  /** Opens the window of the limits with the layer of the scope shown. */
  protected startChange(): void {
    const project = this.project();
    const target: BudgetTarget = { scope: project ? "project" : "company", projectId: project };
    const view = this.layer();
    const baseline: BudgetBaseline = {
      limit: view && view.limit > 0 ? view.limit : null,
      daily: view?.daily ?? null,
      perTask: view?.perTask ?? null,
      perRun: view?.perRun ?? null,
      askAbove: view?.askAbove ?? null,
      currency: view?.currency ?? "USD",
      alert: view ? percentOf(view.warningThreshold) : 80,
      onCap: view?.onCap ?? "stop",
      cheaper: view?.cheaperAtAlert ?? false,
      providerCaps: { ...(view?.providerCaps ?? {}) },
      agentCaps: { ...(view?.agentCaps ?? {}) },
    };
    const draft: BudgetDraft = {
      limit: baseline.limit !== null ? String(baseline.limit) : "",
      daily: baseline.daily !== null ? String(baseline.daily) : "",
      perTask: baseline.perTask !== null ? String(baseline.perTask) : "",
      perRun: baseline.perRun !== null ? String(baseline.perRun) : "",
      askAbove: baseline.askAbove !== null ? String(baseline.askAbove) : "",
      currency: baseline.currency,
      alert: String(baseline.alert),
      onCap: baseline.onCap,
      cheaper: baseline.cheaper,
      providerCaps: Object.entries(baseline.providerCaps).map(([key, value]) => ({ key, value: String(value) })),
      agentCaps: Object.entries(baseline.agentCaps).map(([key, value]) => ({ key, value: String(value) })),
    };
    this.modalScope.set(target);
    this.modalBaseline.set(baseline);
    this.modalDraft.set(draft);
    this.modalErrors.set({});
    this.modalSaveError.set(null);
    this.saving.set(false);
    this.providerAdd.set("");
    this.agentAdd.set("");
    this.modalOpen.set(true);
  }

  /** Providers that can take a limit, besides the ones already typed. */
  protected readonly providerChoices = computed(() => {
    const seen = new Set<string>();
    for (const row of this.groups()) if (row.provider) seen.add(row.provider);
    for (const entry of this.budgets()?.company?.providerUsage ?? []) seen.add(entry.provider);
    for (const project of this.budgets()?.projects ?? []) {
      for (const entry of project.view.providerUsage ?? []) seen.add(entry.provider);
    }
    return [...seen].sort((left, right) => left.localeCompare(right));
  });
  /** Agent ids that can take a limit. */
  protected readonly agentChoices = computed(() => {
    const seen = new Set<string>();
    for (const id of Object.keys(this.names()?.agents ?? {})) seen.add(id);
    for (const entry of this.budgets()?.company?.agentUsage ?? []) seen.add(entry.agentId);
    for (const project of this.budgets()?.projects ?? []) {
      for (const entry of project.view.agentUsage ?? []) seen.add(entry.agentId);
    }
    return [...seen].sort((left, right) => this.agentName(left).localeCompare(this.agentName(right)));
  });
  protected readonly providerAddOptions = computed(() => {
    this.language();
    const taken = new Set((this.modalDraft()?.providerCaps ?? []).map((entry) => entry.key));
    return this.providerChoices()
      .filter((provider) => !taken.has(provider))
      .map((provider) => ({ value: provider, text: this.providerName(provider) }));
  });
  protected readonly agentAddOptions = computed(() => {
    this.language();
    const taken = new Set((this.modalDraft()?.agentCaps ?? []).map((entry) => entry.key));
    return this.agentChoices()
      .filter((agent) => !taken.has(agent))
      .map((agent) => ({ value: agent, text: this.agentName(agent) }));
  });
  protected readonly onCapOptions = computed(() => {
    this.language();
    return [
      { value: "stop", text: this.translate.instant("harness.ai.usage.budget.stop") },
      { value: "ask", text: this.translate.instant("harness.ai.usage.budget.ask") },
    ];
  });

  /** Set one text field of the draft. */
  protected setField(field: keyof Pick<BudgetDraft, "limit" | "daily" | "perTask" | "perRun" | "askAbove" | "currency" | "alert">, event: unknown): void {
    const draft = this.modalDraft();
    if (!draft) return;
    const native = event && typeof event === "object" ? (event as { event?: Event }).event?.target : undefined;
    const bad = native instanceof HTMLInputElement && !!native.validity?.badInput;
    this.modalDraft.set({ ...draft, [field]: bad ? "invalid" : textOf(event) });
  }

  /** Set the action at the limit of the draft. */
  protected setOnCap(event: unknown): void {
    const draft = this.modalDraft();
    if (!draft) return;
    const value = textOf(event);
    this.modalDraft.set({ ...draft, onCap: value === "ask" ? "ask" : "stop" });
  }

  /** Set whether the cheaper model is used from the alert on. */
  protected setCheaper(event: unknown): void {
    const draft = this.modalDraft();
    if (!draft) return;
    this.modalDraft.set({ ...draft, cheaper: textOf(event) === "true" });
  }

  /** Add a limit of a provider to the draft. */
  protected addProviderCap(): void {
    const draft = this.modalDraft();
    const provider = this.providerAdd();
    if (!draft || !provider) return;
    if (draft.providerCaps.some((entry) => entry.key === provider)) return;
    this.modalDraft.set({ ...draft, providerCaps: [...draft.providerCaps, { key: provider, value: "" }] });
    this.providerAdd.set("");
  }

  /** Add a limit of an agent to the draft. */
  protected addAgentCap(): void {
    const draft = this.modalDraft();
    const agent = this.agentAdd();
    if (!draft || !agent) return;
    if (draft.agentCaps.some((entry) => entry.key === agent)) return;
    this.modalDraft.set({ ...draft, agentCaps: [...draft.agentCaps, { key: agent, value: "" }] });
    this.agentAdd.set("");
  }

  /** Change the value of one provider cap. */
  protected setProviderCap(index: number, event: unknown): void {
    const draft = this.modalDraft();
    if (!draft) return;
    const providerCaps = draft.providerCaps.map((entry, at) =>
      at === index ? { ...entry, value: textOf(event) } : entry
    );
    this.modalDraft.set({ ...draft, providerCaps });
  }

  /** Change the value of one agent cap. */
  protected setAgentCap(index: number, event: unknown): void {
    const draft = this.modalDraft();
    if (!draft) return;
    const agentCaps = draft.agentCaps.map((entry, at) =>
      at === index ? { ...entry, value: textOf(event) } : entry
    );
    this.modalDraft.set({ ...draft, agentCaps });
  }

  /** Take a provider limit out of the draft. */
  protected removeProviderCap(index: number): void {
    const draft = this.modalDraft();
    if (!draft) return;
    this.modalDraft.set({ ...draft, providerCaps: draft.providerCaps.filter((_, at) => at !== index) });
  }

  /** Take an agent limit out of the draft. */
  protected removeAgentCap(index: number): void {
    const draft = this.modalDraft();
    if (!draft) return;
    this.modalDraft.set({ ...draft, agentCaps: draft.agentCaps.filter((_, at) => at !== index) });
  }

  /** Why a field of the window is not valid, or `null`. */
  protected fieldError(key: string): string | null {
    return this.modalErrors()[key] ?? null;
  }

  /** Parses one amount or percent of the draft. */
  private parse(raw: string, max?: number): { value: number | null; invalid: boolean } {
    const trimmed = raw.trim();
    if (!trimmed) return { value: null, invalid: false };
    if (!NUMBER.test(trimmed)) return { value: null, invalid: true };
    const value = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0 || (value < 1 && max !== undefined)) {
      return { value: null, invalid: true };
    }
    if (max !== undefined && value > max) return { value: null, invalid: true };
    return { value, invalid: false };
  }

  /** Builds what Save sends from the draft and what was read when the window opened. */
  private buildSave(draft: BudgetDraft, baseline: BudgetBaseline): BudgetSave {
    const target = this.modalScope();
    const errors: Record<string, string> = {};
    const body: BudgetUpdateRequest = {
      scope: target.scope,
      ...(target.scope === "project" && target.projectId ? { projectId: target.projectId } : {}),
    };
    let changed = false;
    const amounts = [
      ["limit", draft.limit, baseline.limit],
      ["daily", draft.daily, baseline.daily],
      ["perTask", draft.perTask, baseline.perTask],
      ["perRun", draft.perRun, baseline.perRun],
      ["askAbove", draft.askAbove, baseline.askAbove],
    ] as const;
    const values: Record<string, number | null> = {};
    for (const [field, raw, before] of amounts) {
      const parsed = this.parse(raw);
      if (parsed.invalid) {
        errors[field] = NOT_NUMBER;
        changed = true;
        continue;
      }
      values[field] = parsed.value;
      if (parsed.value !== before) changed = true;
    }
    const limitChanged = "limit" in values && values["limit"] !== baseline.limit;
    const currency = draft.currency.trim().toUpperCase();
    const currencyChanged = currency !== baseline.currency.toUpperCase();
    if (currencyChanged) changed = true;
    if (limitChanged || currencyChanged) {
      if ("limit" in values) body.limit = values["limit"];
      body.currency = currency;
    }
    for (const field of ["daily", "perTask", "perRun", "askAbove"] as const) {
      if (field in values && values[field] !== baseline[field]) body[field] = values[field];
    }
    const alertParsed = this.parse(draft.alert, 100);
    if (alertParsed.invalid || alertParsed.value === null) {
      errors["alert"] = NOT_NUMBER;
      changed = true;
    } else {
      const alert = Math.round(alertParsed.value * 100) / 100;
      if (alert !== baseline["alert"]) {
        body.warningThreshold = alert / 100;
        changed = true;
      }
    }
    if (draft.onCap !== baseline.onCap) {
      body.onCap = draft.onCap;
      changed = true;
    }
    if (draft.cheaper !== baseline.cheaper) {
      body.cheaperAtAlert = draft.cheaper;
      changed = true;
    }
    for (const [kind, entries, before] of [
      ["provider", draft.providerCaps, baseline.providerCaps],
      ["agent", draft.agentCaps, baseline.agentCaps],
    ] as const) {
      const map: Record<string, number> = {};
      let invalid = false;
      entries.forEach((entry, index) => {
        const parsed = this.parse(entry.value);
        if (parsed.invalid || parsed.value === null) {
          errors[`${kind}:${index}`] = NOT_NUMBER;
          invalid = true;
          changed = true;
          return;
        }
        map[entry.key] = parsed.value;
      });
      if (!invalid && capsText(map) !== capsText(before)) {
        if (kind === "provider") body.providerCaps = map;
        else body.agentCaps = map;
        changed = true;
      }
    }
    return { body, errors, changed };
  }

  /** What Save would send now. */
  protected readonly pendingSave = computed<BudgetSave>(() => {
    const draft = this.modalDraft();
    const baseline = this.modalBaseline();
    if (!draft || !baseline) {
      const target = this.modalScope();
      return {
        body: {
          scope: target.scope,
          ...(target.scope === "project" && target.projectId ? { projectId: target.projectId } : {}),
        },
        errors: {},
        changed: false,
      };
    }
    return this.buildSave(draft, baseline);
  });
  /** Whether Save can be pressed. */
  protected readonly saveDisabled = computed(() => this.saving() || !this.pendingSave().changed);

  /** Sends one update with only the fields that changed. */
  protected save(): void {
    if (this.saving()) return;
    const result = this.pendingSave();
    this.modalErrors.set(result.errors);
    this.modalSaveError.set(null);
    if (Object.keys(result.errors).length || !result.changed) return;
    this.saving.set(true);
    this.api
      .updateBudget(result.body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.modalOpen.set(false);
          this.loadBudgets();
          this.loadChanges(true);
        },
        error: (failure: unknown) => {
          this.saving.set(false);
          this.modalSaveError.set(harnessErrorMessage(failure));
        },
      });
  }

  /** Closes the window of the limits. */
  protected cancelChange(): void {
    if (this.saving()) return;
    this.modalOpen.set(false);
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

/** Compares any change value by its stable text. */
function capsTextLess(value: unknown): string {
  return value === undefined ? "undefined" : JSON.stringify(value);
}
