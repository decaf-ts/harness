/**
 * @module harness-usage/ui/components/summary
 * @description The widgets the plugins registered and one table of calls, conversations, agents or the statement of a month.
 * @summary Two settings cards: the widgets, when there are any, and the lines given, with the table of the rows
 * of the kind asked and its Show more button, which asks the caller for the next page while there are lines left.
 * The statement is drawn by project and billing code with a total row for each currency. It only draws: the calls,
 * the conversations, the agents and the statement come by input. It has no title of its own for the page: the page above it has one.
 */
import { NgClass } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  collectUsageWidgets,
  type HarnessContributionCatalogLike,
  type HarnessCostRow,
  type HarnessUsageWidget,
} from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  harnessSettingsRowButtonClass,
} from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { formatCount, formatMoney, formatTimestamp } from "../../helpers/format";
import { monthLabel, monthOf } from "../../helpers/period";
import { followTheme } from "../../helpers/theme";
import type {
  HarnessCostAgentLine,
  HarnessCostNames,
  HarnessCostSessionLine,
  HarnessCostSpend,
  HarnessCostStatement,
  HarnessCostStatementLine,
} from "../../transport/cost-client";
import { harnessUsageSummaryTheme, type IHarnessUsageSummaryTheme } from "./theme";

/** The kind of table the summary draws. */
export type HarnessUsageSummaryKind = "calls" | "sessions" | "agents" | "statement";

/** Limit of the month of one agent, drawn as a bar under its name in the agents table. */
export interface HarnessAgentLimit {
  readonly spent: number;
  readonly cap: number;
}

/**
 * @description Usage summary (`ngx-decaf-harness-usage-summary`)
 * @class DcfHarnessUsageSummaryComponent
 * @category Harness UI
 * @example
 * ```html
 * <ngx-decaf-harness-usage-summary
 *   [rows]="calls()"
 *   [total]="total()"
 *   [moreError]="moreError()"
 *   [moreLoading]="moreLoading()"
 *   (moreEvent)="more()"
 * />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-usage-summary",
  standalone: true,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfIconComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
    NgClass,
  ],
  templateUrl: "./summary.component.html",
  styleUrl: "./summary.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessUsageSummaryComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessUsageSummaryTheme>>();
  protected readonly resolvedTheme = computed<IHarnessUsageSummaryTheme>(() =>
    mergeTheme<IHarnessUsageSummaryTheme>(harnessUsageSummaryTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-usage-summary-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** What the table draws: the calls (`rows`), the conversations or the agents (`lines`), or the statement (`statement`). */
  readonly kind = input<HarnessUsageSummaryKind>("calls");
  /** The conversations or the agents drawn when the kind is one of them. */
  readonly lines = input<readonly (HarnessCostSessionLine | HarnessCostAgentLine)[]>([]);
  /** The statement of a month drawn when the kind is `statement`: the lines and the total of each currency. */
  readonly statement = input<HarnessCostStatement | null>(null);
  /** The month chosen for the statement (`YYYY-MM`); the card title names it while its lines are still loading. */
  readonly month = input<string>("");
  /** Limit of the month of each agent, by its id, drawn under its name in the agents table. */
  readonly agentLimits = input<Readonly<Record<string, HarnessAgentLimit>>>({});
  /** The calls drawn: the first page, and each next one read after Show more. */
  readonly rows = input<readonly HarnessCostRow[]>([]);
  /** How many lines the range has; without it the lines given are all of them. */
  readonly total = input<number | undefined>(undefined);
  /** Why the next page could not be read; drawn after the rows, which stay. */
  readonly moreError = input<string | null>(null);
  /** Whether the next page is being read: Show more is off until it answers. */
  readonly moreLoading = input(false);
  /** Catalogue whose usage widgets are named. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Usage widgets that are not in the catalogue. */
  readonly usageWidgets = input<readonly HarnessUsageWidget[]>([]);
  /** Names of the projects, tasks and agents; an id with no name is shown as it is. */
  readonly names = input<HarnessCostNames | null | undefined>(null);
  /** Whether the lines are being read. */
  readonly loading = input(false);
  /** Why the lines could not be read. */
  readonly error = input<string | null>(null);
  /** Retry was pressed in the card of the lines. */
  readonly retryEvent = output<void>();
  /** Show more was pressed, to read the next page of lines. */
  readonly moreEvent = output<void>();
  /** A conversation was opened or closed into its calls; `null` closes the one open. */
  readonly sessionEvent = output<string | null>();

  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);

  protected readonly widgets = computed(() => collectUsageWidgets(this.catalog(), this.usageWidgets()));
  /** Conversations of the sessions table. */
  protected readonly sessionLines = computed<readonly HarnessCostSessionLine[]>(() =>
    this.kind() === "sessions" ? (this.lines() as readonly HarnessCostSessionLine[]) : []
  );
  /** Agents of the agents table. */
  protected readonly agentLines = computed<readonly HarnessCostAgentLine[]>(() =>
    this.kind() === "agents" ? (this.lines() as readonly HarnessCostAgentLine[]) : []
  );
  /** Lines of the statement table. */
  protected readonly statementLines = computed<readonly HarnessCostStatementLine[]>(() =>
    this.kind() === "statement" ? (this.statement()?.lines ?? []) : []
  );
  /** Totals of the statement, one for each currency. */
  protected readonly statementTotals = computed(() =>
    this.kind() === "statement" ? (this.statement()?.totals ?? []) : []
  );
  /** Statement calls with no known price, added up over the currencies. */
  protected readonly statementMissing = computed(() =>
    this.statementTotals().reduce((sum, total) => sum + total.callsWithoutPrice, 0)
  );
  /** Conversation whose calls are open, by its id. */
  protected readonly opened = signal<string | null>(null);
  /** Lines the range has: `total`, or the lines given when it is absent. */
  protected readonly totalLines = computed(() => this.total() ?? this.shown());
  /** Lines given to the table of the kind. */
  protected readonly shown = computed(() =>
    this.kind() === "calls" ? this.rows().length : this.kind() === "statement" ? this.statementLines().length : this.lines().length
  );
  /** Whether the table has a line to draw. */
  protected readonly hasLines = computed(() => this.shown() > 0);
  /** Title of the card, by the kind; the statement names its month and says when it is still open. */
  protected readonly cardTitle = computed(() => {
    const kind = this.kind();
    if (kind === "statement") {
      this.language();
      const month = this.month() || this.statement()?.month || "";
      const label = month ? monthLabel(month, this.translate.currentLang || undefined) : "";
      const open = month && month === monthOf(new Date()) ? ` · ${this.translate.instant("harness.ai.usage.statement.untilToday")}` : "";
      return this.translate.instant("harness.ai.usage.statement.title", { month: label }) + open;
    }
    return kind === "sessions"
      ? "harness.ai.usage.sessions.title"
      : kind === "agents"
        ? "harness.ai.usage.agents.title"
        : "harness.ai.usage.calls";
  });
  /** Text of the badge that counts the lines. */
  protected readonly badgeKey = computed(() => {
    const kind = this.kind();
    return kind === "sessions"
      ? "harness.ai.usage.view.sessions"
      : kind === "agents"
        ? "harness.ai.usage.view.agents"
        : kind === "statement"
          ? "harness.ai.usage.view.statement"
          : "harness.ai.usage.calls";
  });
  /** Text of the empty card, by the kind. */
  protected readonly emptyKey = computed(() =>
    this.kind() === "statement" ? "harness.ai.usage.statement.none" : "harness.ai.usage.empty"
  );
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;

  protected readonly count = formatCount;
  protected readonly money = formatMoney;
  protected readonly timestamp = formatTimestamp;

  /**
   * @description Name of a project, task or agent by its id
   * @param {"project" | "task" | "agent"} kind - what the id names.
   * @param {string | undefined} id - the id; a dash stays a dash.
   * @return {string} the name, or the id when there is no name.
   */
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

  /**
   * @description Name of a conversation as its row shows it
   * @param {HarnessCostSessionLine} session - the conversation.
   * @return {string} its title, or the no-title text when it has none.
   */
  protected sessionName(session: HarnessCostSessionLine): string {
    return session.title && session.title.trim()
      ? session.title
      : this.translate.instant("harness.ai.usage.sessions.untitled");
  }

  /**
   * @description Opens or closes the calls of one conversation
   * @param {HarnessCostSessionLine} session - the conversation chosen.
   * @return {void}
   */
  protected toggleSession(session: HarnessCostSessionLine): void {
    const next = this.opened() === session.sessionId ? null : session.sessionId;
    this.opened.set(next);
    this.sessionEvent.emit(next);
  }

  /**
   * @description Opens one conversation in the workspace it belongs to
   * @param {HarnessCostSessionLine} session - the conversation to open.
   * @return {void}
   */
  protected openConversation(session: HarnessCostSessionLine): void {
    if (!session.workspaceId) return;
    void this.router.navigate(["/workspace", session.workspaceId], {
      queryParams: { sessionId: session.sessionId },
    });
  }

  /**
   * @description Amounts of a list joined as money
   * @param {readonly HarnessCostSpend[]} spend - the amounts by currency.
   * @return {string} the amounts, or a dash when there are none.
   */
  protected spendText(spend: readonly HarnessCostSpend[]): string {
    return spend.length ? spend.map((entry) => this.money(entry.amount, entry.currency)).join(", ") : "—";
  }

  /**
   * @description Cost of a line, saying when a call had no known price
   * @param {readonly HarnessCostSpend[]} spend - the amounts by currency.
   * @param {boolean} priceUnknown - whether a call had no known price.
   * @return {string} the cost to draw.
   */
  protected costText(spend: readonly HarnessCostSpend[], priceUnknown: boolean): string {
    const unknown = this.translate.instant("harness.ai.usage.priceUnknown");
    if (!priceUnknown) return this.spendText(spend);
    return spend.length ? `${this.spendText(spend)} · ${unknown}` : unknown;
  }

  /**
   * @description Name of a project of the statement, its id when it has no name, or the no-project text
   * @param {HarnessCostStatementLine} line - the statement line.
   * @return {string} the project to draw.
   */
  protected statementProject(line: HarnessCostStatementLine): string {
    return line.name || line.projectId || this.translate.instant("harness.ai.usage.statement.noProject");
  }

  /**
   * @description Label of an agent line
   * @param {HarnessCostAgentLine} line - the agent.
   * @return {string} its name, its id when there is no name, or the no-agent text.
   */
  protected agentLabel(line: HarnessCostAgentLine): string {
    if (!line.agentId) {
      return line.name || this.translate.instant("harness.ai.usage.agents.noAgent");
    }
    return line.name || this.nameOf("agent", line.agentId);
  }

  /**
   * @description Limit of the month of an agent, when it has one
   * @param {string | undefined} agentId - the agent id.
   * @return {HarnessAgentLimit | undefined} its limit, when positive.
   */
  protected agentLimit(agentId: string | undefined): HarnessAgentLimit | undefined {
    if (!agentId) return undefined;
    const limit = this.agentLimits()[agentId];
    return limit && limit.cap > 0 ? limit : undefined;
  }

  /**
   * @description Whole percent of a ratio, never over 100
   * @param {number} used - what was used.
   * @param {number} limit - the limit.
   * @return {number} the percent.
   */
  protected percent(used: number, limit: number): number {
    return limit ? Math.min(100, Math.max(0, Math.round((used / limit) * 100))) : 0;
  }

  constructor() {
    followTheme(this.enableDarkMode);
  }
}
