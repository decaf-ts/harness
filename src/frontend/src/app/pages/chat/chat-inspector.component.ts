import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import {
  NavigationEnd,
  Router,
  RouterLink,
  ActivatedRoute,
} from "@angular/router";
import { CurrencyPipe } from "@angular/common";
import { filter, map } from "rxjs/operators";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import {
  RunGraphMini,
  projectWorkspaceSession,
  type HarnessPlanStep,
} from "@decaf-ts/for-angular/harness-ui";
import type { TerminalInteractionSnapshot } from "@decaf-ts/for-angular/terminal";
import { Logging } from "@decaf-ts/logging";
import {
  HarnessApiClient,
  type CostTotals,
  type HarnessGraphSignal,
  type HarnessSessionEvent,
} from "../../services/harness-api.client";
import { asError } from "../../utils/errors";
import { planStepsFromEvents } from "./chat-plan";
import {
  projectSessionInvolvement,
  type SessionInvolvement,
} from "./session-involvement";

type InspectorTab = "run" | "graph" | "files" | "usage" | "decisions";

interface InspectorDecision {
  id: string;
  question: string;
  status: string;
  chosen?: string;
  kind: string;
}

function parseChatSessionId(url: string): string | null {
  const path = url.split("?")[0].split("#")[0];
  const match = /^\/chat\/([^/]+)/.exec(path);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * @description Right-hand run inspector for the chat destination
 * @summary Renders the Stage-2 chat inspector tabs for the active
 * `/chat/:sessionId` route, defaulting to **Run**. **Graph** (and the compact
 * graph summary off the chat route) appears only when the session involves
 * workflows or agent teams, while **Files**, **Usage**, and **Decisions** are
 * always offered. Run/Usage read live cost totals, Files reads changed files
 * from the durable session log, and Decisions reads the session's terminal
 * interactions. Every tab without durable data shows an explicit empty state —
 * no fabricated values.
 * @class HarnessChatInspector
 * @category Client
 */
@Component({
  selector: "ngx-harness-chat-inspector",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecafTranslatePipe, RunGraphMini, RouterLink, CurrencyPipe],
  template: `
    <section class="harness-chat-inspector" data-testid="chat-inspector">
      @if (sessionId()) {
        <div class="hci-tabs" role="tablist" [attr.aria-label]="'harness.chat.inspector.tabs' | translate">
          @for (tab of visibleTabs(); track tab) {
            <button
              type="button"
              role="tab"
              class="hci-tab"
              [class.is-active]="activeTab() === tab"
              [attr.aria-selected]="activeTab() === tab"
              [attr.data-testid]="'chat-inspector-tab-' + tab"
              (click)="activeTab.set(tab)"
            >
              {{ "harness.chat.inspector.tab." + tab | translate }}
            </button>
          }
        </div>

        <div class="hci-body">
          @switch (activeTab()) {
            @case ("run") {
              <div class="hci-rows">
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.calls" | translate }}</span>
                  <span class="hci-val">{{ cost()?.calls ?? 0 }}</span>
                </div>
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.cost" | translate }}</span>
                  <b class="hci-val">{{
                    (cost()?.totalCost ?? 0) | currency: (cost()?.currency ?? "USD")
                  }}</b>
                </div>
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.step" | translate }}</span>
                  <span class="hci-val">
                    {{ completedSteps() }} / {{ planSteps().length }}
                    @if (activeStep(); as step) {
                      · {{ step }}
                    }
                  </span>
                </div>
              </div>
              <div
                class="hci-progress"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="progressPct()"
                [attr.aria-label]="'harness.chat.inspector.progress' | translate"
              >
                <span [style.width.%]="progressPct()"></span>
              </div>
              @if (pending()) {
                <p class="hci-pending" role="status" data-testid="chat-inspector-pending">
                  {{ "harness.chat.inspector.running" | translate }}
                </p>
              }
              <div class="hci-divider"></div>
              <div class="hci-section-title">{{ "harness.chat.inspector.recentDecisions" | translate }}</div>
              @if (decisions().length) {
                @for (decision of decisions().slice(0, 3); track decision.id) {
                  <div class="hci-rowe" [attr.data-testid]="'chat-inspector-run-decision-' + decision.id">
                    <span class="hci-rowline">
                      <span class="hci-rowline-label">{{ decision.question }}</span>
                      <span class="hci-rowline-desc">{{ decision.chosen || decision.kind }}</span>
                    </span>
                    <span class="hci-pill" [attr.data-status]="decision.status">{{ decision.status }}</span>
                  </div>
                }
              } @else {
                <p class="hci-empty" data-testid="chat-inspector-run-decisions-empty">
                  {{ "harness.chat.inspector.noDecisions" | translate }}
                </p>
              }
            }

            @case ("graph") {
              <div class="hci-graph" data-testid="chat-inspector-graph">
                <ngx-decaf-run-graph-mini
                  [projectId]="projectId()"
                  [rootTaskId]="rootTaskId()"
                />
                <a
                  class="harness-chat-inspector__link"
                  data-testid="chat-run-graph-link"
                  [routerLink]="runGraphLink()"
                >
                  {{ "harness.graph.open" | translate }}
                </a>
              </div>
            }

            @case ("files") {
              @if (changedFiles().length) {
                <ul class="hci-files" data-testid="chat-inspector-files">
                  @for (file of changedFiles(); track file.path) {
                    <li class="hci-file" [attr.data-testid]="'chat-inspector-file-' + $index">
                      <span class="hci-file-path">{{ file.path }}</span>
                      <span class="hci-file-counts">
                        <span class="is-add">+{{ file.added }}</span>
                        <span class="is-del">-{{ file.removed }}</span>
                      </span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="hci-empty" role="status" data-testid="chat-inspector-files-empty">
                  {{ "harness.chat.inspector.noFiles" | translate }}
                </p>
              }
            }

            @case ("usage") {
              <div class="hci-rows">
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.calls" | translate }}</span>
                  <span class="hci-val">{{ cost()?.calls ?? 0 }}</span>
                </div>
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.cost" | translate }}</span>
                  <b class="hci-val">{{
                    (cost()?.totalCost ?? 0) | currency: (cost()?.currency ?? "USD")
                  }}</b>
                </div>
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.inputTokens" | translate }}</span>
                  <span class="hci-val">{{ cost()?.inputTokens ?? 0 }}</span>
                </div>
                <div class="hci-row">
                  <span class="hci-label">{{ "harness.chat.inspector.outputTokens" | translate }}</span>
                  <span class="hci-val">{{ cost()?.outputTokens ?? 0 }}</span>
                </div>
              </div>
              <div class="hci-bars" data-testid="chat-inspector-tokens">
                <div class="hci-bar">
                  <span class="hci-bar-fill is-input" [style.width.%]="inputShare()"></span>
                </div>
                <div class="hci-bar">
                  <span class="hci-bar-fill is-output" [style.width.%]="outputShare()"></span>
                </div>
                <div class="hci-bar-legend">
                  <span class="is-input">{{ "harness.chat.inspector.inputTokens" | translate }}</span>
                  <span class="is-output">{{ "harness.chat.inspector.outputTokens" | translate }}</span>
                </div>
              </div>
            }

            @case ("decisions") {
              @if (decisions().length) {
                <ul class="hci-decisions" data-testid="chat-inspector-decisions">
                  @for (decision of decisions(); track decision.id) {
                    <li class="hci-decision" [attr.data-testid]="'chat-inspector-decision-' + decision.id" [attr.data-status]="decision.status">
                      <span class="hci-decision-question">{{ decision.question }}</span>
                      <span class="hci-decision-meta">
                        <span class="hci-pill" [attr.data-status]="decision.status">{{ decision.status }}</span>
                        @if (decision.chosen) {
                          <span class="hci-decision-chosen">{{ decision.chosen }}</span>
                        }
                      </span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="hci-empty" role="status" data-testid="chat-inspector-decisions-empty">
                  {{ "harness.chat.inspector.noDecisions" | translate }}
                </p>
              }
            }
          }
        </div>
      } @else if (involvement().involved) {
        <div class="hci-graph" data-testid="chat-inspector-graph">
          <ngx-decaf-run-graph-mini
            [projectId]="projectId()"
            [rootTaskId]="rootTaskId()"
          />
          <a
            class="harness-chat-inspector__link"
            data-testid="chat-run-graph-link"
            [routerLink]="runGraphLink()"
          >
            {{ "harness.graph.open" | translate }}
          </a>
        </div>
      }
    </section>
  `,
  styles: [
    `
      .harness-chat-inspector {
        display: flex;
        flex-direction: column;
        gap: var(--dsw-alias-spacing-xs, 0.5rem);
        min-width: 0;
      }
      .hci-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 2px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3);
      }
      .hci-tab {
        padding: 5px 8px;
        border: none;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--dsw-alias-label-secondary, inherit);
        font: inherit;
        font-size: 0.72rem;
        font-weight: 600;
        cursor: pointer;
      }
      .hci-tab.is-active {
        border-bottom-color: var(--dsw-alias-brand-primary, currentColor);
        color: var(--dsw-alias-label-primary, inherit);
      }
      .hci-body {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }
      .hci-rows {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .hci-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.78rem;
      }
      .hci-label {
        color: var(--dsw-alias-label-secondary, inherit);
      }
      .hci-val {
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
      .hci-progress {
        height: 5px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2, rgb(0 0 0 / 8%));
        overflow: hidden;
      }
      .hci-progress > span {
        display: block;
        height: 100%;
        background: var(--dsw-alias-brand-primary, currentColor);
      }
      .hci-pending {
        margin: 0;
        color: var(--dsw-alias-label-secondary, inherit);
        font-size: 0.74rem;
      }
      .hci-divider {
        height: 1px;
        background: var(--dsw-alias-border-l3, rgb(0 0 0 / 10%));
      }
      .hci-section-title {
        color: var(--dsw-alias-label-tertiary, inherit);
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }
      .hci-rowe {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .hci-rowline {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        gap: 1px;
        min-width: 0;
      }
      .hci-rowline-label {
        font-size: 0.78rem;
        font-weight: 550;
      }
      .hci-rowline-desc {
        color: var(--dsw-alias-label-tertiary, inherit);
        font-size: 0.7rem;
      }
      .hci-pill {
        flex: none;
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2, rgb(0 0 0 / 6%));
        color: var(--dsw-alias-label-secondary, inherit);
        font-size: 0.66rem;
        font-weight: 650;
        text-transform: uppercase;
      }
      .hci-pill[data-status="approved"],
      .hci-pill[data-status="answered"] {
        color: var(--dsw-alias-state-success-strong, #15803d);
      }
      .hci-pill[data-status="rejected"],
      .hci-pill[data-status="cancelled"] {
        color: var(--dsw-alias-state-danger-strong, #b91c1c);
      }
      .hci-files,
      .hci-decisions {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .hci-file {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.78rem;
      }
      .hci-file-path {
        overflow-wrap: anywhere;
      }
      .hci-file-counts {
        display: flex;
        flex: none;
        gap: 6px;
        font-family: var(--dsw-alias-font-mono, ui-monospace, monospace);
        font-size: 0.72rem;
      }
      .is-add {
        color: var(--dsw-alias-state-success-strong, #15803d);
      }
      .is-del {
        color: var(--dsw-alias-state-danger-strong, #b91c1c);
      }
      .hci-bars {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .hci-bar {
        height: 8px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2, rgb(0 0 0 / 8%));
        overflow: hidden;
      }
      .hci-bar-fill {
        display: block;
        height: 100%;
        min-width: 2px;
      }
      .hci-bar-fill.is-input {
        background: var(--dsw-alias-brand-primary, currentColor);
      }
      .hci-bar-fill.is-output {
        background: var(--dsw-alias-state-success-strong, #15803d);
      }
      .hci-bar-legend {
        display: flex;
        justify-content: space-between;
        font-size: 0.68rem;
      }
      .hci-bar-legend .is-input {
        color: var(--dsw-alias-brand-primary, inherit);
      }
      .hci-bar-legend .is-output {
        color: var(--dsw-alias-state-success-strong, #15803d);
      }
      .hci-decision {
        display: flex;
        flex-direction: column;
        gap: 3px;
        padding-bottom: 6px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3, rgb(0 0 0 / 8%));
      }
      .hci-decision:last-child {
        border-bottom: none;
        padding-bottom: 0;
      }
      .hci-decision-question {
        font-size: 0.78rem;
        font-weight: 550;
        line-height: 1.35;
      }
      .hci-decision-meta {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .hci-decision-chosen {
        color: var(--dsw-alias-label-secondary, inherit);
        font-size: 0.7rem;
      }
      .hci-empty {
        margin: 0;
        padding: 8px 0;
        color: var(--dsw-alias-label-tertiary, inherit);
        font-size: 0.76rem;
        text-align: center;
      }
      .harness-chat-inspector__link {
        align-self: flex-start;
        font-size: 0.82rem;
        font-weight: 600;
        text-decoration: underline;
      }
      :host-context(body[data-ds-dark-theme]) .harness-chat-inspector__link {
        color: var(--dsw-alias-link);
      }
    `,
  ],
})
export class HarnessChatInspector {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("HarnessChatInspector");

  private readonly baseTabs: readonly InspectorTab[] = [
    "run",
    "graph",
    "files",
    "usage",
    "decisions",
  ];

  /**
   * @description Tabs offered for the active session
   * @summary The **Graph** tab is only offered when the session involves
   * workflows or agent teams; a normal conversation shows Run, Files, Usage and
   * Decisions only. The backend graph-involvement signal is consumed when
   * present and otherwise derived from the durable session log.
   * @type {Signal<ReadonlyArray<InspectorTab>>}
   */
  readonly visibleTabs = computed<ReadonlyArray<InspectorTab>>(() => {
    const involved = this.involvement().involved;
    return this.baseTabs.filter((tab) => tab !== "graph" || involved);
  });

  /** Active inspector tab; defaults to Run and falls back when unavailable. */
  readonly activeTab = signal<InspectorTab>("run");

  /** Active `/chat/:sessionId` route id, or `null` off the chat route. */
  readonly sessionId = signal<string | null>(
    parseChatSessionId(this.router.url),
  );

  /** Project scope from the `?projectId=` query parameter. */
  readonly projectId = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get("projectId"))),
    { initialValue: null as string | null },
  );

  /** Subtree root from the `?rootTaskId=` query parameter. */
  readonly rootTaskId = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get("rootTaskId"))),
    { initialValue: null as string | null },
  );

  /** Session cost totals, or `null` when unavailable. */
  readonly cost = signal<CostTotals | null>(null);

  /** Durable session events used to derive files and the plan. */
  readonly events = signal<HarnessSessionEvent[]>([]);

  /** Session decisions mapped to the compact inspector shape. */
  readonly decisions = signal<InspectorDecision[]>([]);

  /** Server-side graph-involvement signal, or `null` before it resolves. */
  readonly graphSignal = signal<HarnessGraphSignal | null>(null);

  /**
   * @description Whether this session involves workflows or agent teams
   * @summary Prefers the shape-validated BE-domain `/sessions/:id/graph`
   * signal and falls back to the durable-log projection when the signal is
   * unavailable or invalid. Boolean flags use strict `=== true` checks and the
   * signal's non-empty `reasons` replace the derived ones only when present, so
   * a normal conversation keeps the graph panel hidden either way.
   * @type {Signal<SessionInvolvement>}
   */
  readonly involvement = computed<SessionInvolvement>(() => {
    const derived = projectSessionInvolvement(this.events(), {
      rootTaskId: this.rootTaskId(),
    });
    const signal = this.graphSignal();
    if (!signal) return derived;
    return {
      involved: signal.involved === true,
      workflows: signal.workflows === true,
      teams: signal.agentTeams === true,
      reasons: signal.reasons?.length ? signal.reasons : derived.reasons,
    };
  });

  private destroyed = false;

  /** Plan steps projected from the durable todo tool results. */
  readonly planSteps = computed<HarnessPlanStep[]>(() =>
    planStepsFromEvents(this.events()),
  );

  /** Changed files from the durable mutating tool calls. */
  readonly changedFiles = computed(() =>
    projectWorkspaceSession(this.events()).changedFiles,
  );

  /** Whether the current turn is still in progress. */
  readonly pending = computed(() => projectWorkspaceSession(this.events()).pending);

  /** Number of completed plan steps. */
  readonly completedSteps = computed(
    () => this.planSteps().filter((step) => step.status === "completed").length,
  );

  /** The active (`in_progress`) plan step label, when present. */
  readonly activeStep = computed(
    () => this.planSteps().find((step) => step.status === "in_progress")?.label,
  );

  /** Completion percentage of the plan (0 when there is no plan). */
  readonly progressPct = computed(() => {
    const total = this.planSteps().length;
    return total === 0 ? 0 : Math.round((this.completedSteps() / total) * 100);
  });

  /** Input share of the session tokens, as a percentage. */
  readonly inputShare = computed(() => this.tokenShare(this.cost()?.inputTokens ?? 0));

  /** Output share of the session tokens, as a percentage. */
  readonly outputShare = computed(() => this.tokenShare(this.cost()?.outputTokens ?? 0));

  /** Router target for the full graph canvas. */
  readonly runGraphLink = computed<Array<string>>(() => {
    const root = this.rootTaskId();
    return root ? ["/graph", root] : ["/graph"];
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const navigation = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(() => this.sessionId.set(parseChatSessionId(this.router.url)));
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      navigation.unsubscribe();
    });
    effect(() => {
      const id = this.sessionId();
      untracked(() => void this.reload(id));
    });
    effect(() => {
      const tabs = this.visibleTabs();
      if (!tabs.includes(this.activeTab())) {
        untracked(() => this.activeTab.set(tabs[0] ?? "run"));
      }
    });
  }

  private tokenShare(tokens: number): number {
    const input = this.cost()?.inputTokens ?? 0;
    const output = this.cost()?.outputTokens ?? 0;
    const total = input + output;
    return total === 0 ? 0 : Math.round((tokens / total) * 100);
  }

  private async reload(sessionId: string | null): Promise<void> {
    if (!this.destroyed) this.activeTab.set("run");
    if (!sessionId) {
      this.cost.set(null);
      this.events.set([]);
      this.decisions.set([]);
      this.graphSignal.set(null);
      return;
    }
    // `/ai/cost/totals` is owned by the cost plugin, so probe enablement first
    // and skip the request entirely when it is disabled. The events and terminal
    // decisions loads stay independent of the cost gate.
    const costRequest = this.api
      .isPluginEnabled("cost")
      .catch(() => false)
      .then((enabled) =>
        enabled
          ? this.api.costTotals(sessionId).catch((error: unknown) => {
              this.log.error("Failed to load chat cost totals", asError(error));
              return null;
            })
          : null,
      );
    const [cost, events, terminalEnabled, graphSignal] = await Promise.all([
      costRequest,
      this.api.history(sessionId).catch((error: unknown) => {
        this.log.error("Failed to load chat session events", asError(error));
        return [] as HarnessSessionEvent[];
      }),
      this.api.isPluginEnabled("terminal").catch(() => false),
      this.api.sessionGraphSignal(sessionId).catch(() => null),
    ]);
    if (this.destroyed || this.sessionId() !== sessionId) return;
    this.cost.set(cost && cost.calls > 0 ? cost : null);
    this.events.set(events);
    this.graphSignal.set(graphSignal);
    if (!terminalEnabled) {
      this.decisions.set([]);
      return;
    }
    try {
      const interactions = await this.api.terminalInteractions(sessionId);
      if (this.destroyed || this.sessionId() !== sessionId) return;
      this.decisions.set(
        (Array.isArray(interactions) ? interactions : [])
          .map((interaction) => this.toDecision(interaction))
          .filter((decision): decision is InspectorDecision => Boolean(decision)),
      );
    } catch (error) {
      this.log.error("Failed to load chat decisions", asError(error));
    }
  }

  private toDecision(
    interaction: TerminalInteractionSnapshot,
  ): InspectorDecision | undefined {
    if (interaction.kind === "approval") {
      const payload = interaction.payload as {
        toolName?: string;
        toolDescription?: string;
        reason?: string;
      };
      const answer = interaction.answer as { approved?: boolean } | undefined;
      const question =
        payload?.toolDescription ||
        payload?.reason ||
        `Approve ${payload?.toolName ?? "tool call"}?`;
      return {
        id: interaction.id,
        question,
        status: interaction.status,
        chosen:
          answer?.approved === undefined
            ? undefined
            : answer.approved
              ? "Approve"
              : "Reject",
        kind: "approval",
      };
    }
    const payload = interaction.payload as {
      questions?: { question?: string; options?: unknown[] }[];
    };
    const question = payload?.questions?.[0];
    if (!question?.question) return undefined;
    const answer = interaction.answer as
      | { answers?: { selected?: string[] }[] }
      | undefined;
    const selected = answer?.answers?.[0]?.selected ?? [];
    return {
      id: interaction.id,
      question: question.question,
      status: interaction.status,
      chosen: selected.length ? selected.join(", ") : undefined,
      kind: "question",
    };
  }
}
