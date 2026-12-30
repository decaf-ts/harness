import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type {
  HarnessAgentRunner,
  HarnessContributionCatalogLike,
  HarnessRunnerAssignmentIntent,
  HarnessRunnerAssignmentStatus,
  HarnessRunnerAuthState,
  HarnessRunnerAuthStatus,
  HarnessRunnerCatalogView,
  HarnessRunnerHealthState,
  HarnessRunnerHealthStatus,
  HarnessRunnerPending,
  HarnessRunnerPluginStatus,
  HarnessRunnerRegistrationStatus,
  HarnessRunnerView,
} from "@decaf-ts/harness-core/ui/common";
import { collectAgentRunners } from "@decaf-ts/harness-core/ui/common";
import type { IHarnessRunnersTheme } from "./theme";
import { harnessRunnersTheme } from "./theme";

let nextRunnersId = 0;

interface HarnessRunnerCard {
  id: string;
  label: string;
  description: string | null;
  capabilities: readonly string[];
  order: number | null;
  pluginId: string | null;
  health: HarnessRunnerHealthStatus | null;
  auth: HarnessRunnerAuthStatus | null;
  registration: HarnessRunnerRegistrationStatus | null;
  assignment: HarnessRunnerAssignmentStatus | null;
  plugin: HarnessRunnerPluginStatus | null;
  interactive: boolean;
}

type HarnessRunnerReadinessState = "pass" | "warn" | "fail" | "pending";

interface HarnessRunnerSpecRow {
  key: string;
  labelKey: string;
  valueKey: string;
}

interface HarnessRunnerReadinessCheck {
  key: string;
  labelKey: string;
  valueKey: string;
  state: HarnessRunnerReadinessState;
}

interface HarnessRunnerReadinessRow {
  id: string;
  label: string;
  state: HarnessRunnerReadinessState;
  stateKey: string;
  checks: readonly HarnessRunnerReadinessCheck[];
}

function fromRunnerView(runner: HarnessRunnerView): HarnessRunnerCard {
  return {
    id: runner.id,
    label: runner.label || runner.id,
    description: runner.description,
    capabilities: runner.capabilities ?? [],
    order: runner.order,
    pluginId: runner.pluginId,
    health: runner.health,
    auth: runner.auth,
    registration: runner.registration,
    assignment: runner.assignment,
    plugin: runner.plugin ?? null,
    interactive: true,
  };
}

function fromContribution(runner: HarnessAgentRunner): HarnessRunnerCard {
  return {
    id: runner.id,
    label: runner.label || runner.id,
    description: runner.description ?? null,
    capabilities: runner.capabilities ?? [],
    order: runner.order ?? null,
    pluginId: runner.pluginId ?? null,
    health: null,
    auth: null,
    registration: null,
    assignment: null,
    plugin: null,
    interactive: false,
  };
}

/**
 * @description Harness agent-runners page (`ngx-decaf-harness-runners-page`).
 * @summary Lists the normalized agent runners collected from a contribution
 * catalog and/or a supplied runner list via {@link collectAgentRunners}, showing
 * each runner's description, advertised capabilities, and ordering/plugin
 * metadata. Renders an empty state when nothing is registered.
 *
 * When a `snapshot` from `GET /runners` is supplied, each runner additionally
 * shows its health, credential, registration, and assignment state and exposes
 * register/assign controls. The page stays provider-free: it only emits the
 * requested intents and the host performs the backend mutations.
 *
 * @example
 * ```html
 * <ngx-decaf-harness-runners-page
 *   [catalog]="catalog"
 *   [snapshot]="snapshot"
 *   [loading]="loading()"
 *   [error]="error()"
 *   [pending]="pending()"
 *   (refresh)="reload()"
 *   (registerRunner)="register($event)"
 *   (assignRunner)="assign($event)"
 * ></ngx-decaf-harness-runners-page>
 * ```
 *
 * @class HarnessRunnersPage
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-runners-page",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./harness-runners.page.html",
  styleUrl: "./harness-runners.page.scss",
})
export class HarnessRunnersPage {
  /** Theme slots of the runners page. */
  readonly theme: IHarnessRunnersTheme = harnessRunnersTheme;
  private readonly uid = `harness-runners-${nextRunnersId++}`;
  readonly headingId = `${this.uid}-title`;
  readonly testHeadingId = `${this.uid}-test-title`;

  /**
   * Ordered routing stages shown in the "How a run is routed" strip. Every
   * entry is a translation key resolved by the template.
   */
  protected readonly routingSteps = [
    "harness.ai.runners.routing.board",
    "harness.ai.runners.routing.agent",
    "harness.ai.runners.routing.runner",
    "harness.ai.runners.routing.model",
    "harness.ai.runners.routing.tools",
    "harness.ai.runners.routing.stream",
  ] as const;

  /** Contribution catalog whose agent-runner entries are rendered. */
  readonly catalog = input<HarnessContributionCatalogLike | null>(null);
  /** Additional raw agent-runner entries merged with the catalog. */
  readonly runners = input<readonly unknown[]>([]);
  /** Authoritative runner snapshot from `GET /runners`, including controls. */
  readonly snapshot = input<HarnessRunnerCatalogView | null>(null);
  /** True while the host is loading or refreshing the runner snapshot. */
  readonly loading = input<boolean>(false);
  /** Host-reported load/mutation failure to surface honestly. */
  readonly error = input<string | null>(null);
  /** The runner mutation currently in flight, if any. */
  readonly pending = input<HarnessRunnerPending | null>(null);

  /** Emits when the host should re-read the runner snapshot. */
  readonly refresh = output<void>();
  /** Emits the id of the runner the host should register. */
  readonly registerRunner = output<string>();
  /** Emits the requested assignment change for the host to persist. */
  readonly assignRunner = output<HarnessRunnerAssignmentIntent>();

  /** Normalized, deduplicated runners sorted for display. */
  readonly visibleRunners = computed<HarnessAgentRunner[]>(() =>
    collectAgentRunners(this.catalog(), this.runners())
  );

  /** Rendered runner cards, preferring the authoritative snapshot. */
  readonly cards = computed<HarnessRunnerCard[]>(() => {
    const snapshot = this.snapshot();
    if (
      snapshot &&
      Array.isArray(snapshot.runners) &&
      snapshot.runners.length > 0
    ) {
      return snapshot.runners.map(fromRunnerView);
    }
    return this.visibleRunners().map(fromContribution);
  });

  /**
   * @description Readiness summary rows for the runner test card.
   * @summary Derives one row per interactive runner whose authoritative state is
   * available, combining the plugin, credential, registration, and health
   * signals already present in the snapshot. No latency or handshake result is
   * invented; only the durable status the backend exposes is reported.
   * @return {HarnessRunnerReadinessRow[]} the readiness rows, empty when no
   * interactive snapshot is available.
   */
  readonly readiness = computed<HarnessRunnerReadinessRow[]>(() => {
    const rows: HarnessRunnerReadinessRow[] = [];
    for (const card of this.cards()) {
      if (
        !card.interactive ||
        !card.health ||
        !card.auth ||
        !card.registration
      ) {
        continue;
      }
      const checks: HarnessRunnerReadinessCheck[] = [
        this.pluginCheck(card),
        this.authCheck(card),
        this.registrationCheck(card),
      ];
      const state = this.overallReadiness(card, checks);
      rows.push({
        id: card.id,
        label: card.label,
        state,
        stateKey: `harness.ai.runners.test.state.${state}`,
        checks,
      });
    }
    return rows;
  });

  /**
   * @description Spec rows rendered for a runner card.
   * @summary Maps the runner's declared capabilities onto an at-a-glance
   * specification (execution mode, streaming, resume, tools). Values are
   * derived from the contribution's own capability list, never fabricated.
   * @param {HarnessRunnerCard} card - the runner card to describe.
   * @return {HarnessRunnerSpecRow[]} the label/value translation-key pairs.
   */
  specRows(card: HarnessRunnerCard): HarnessRunnerSpecRow[] {
    const has = (capability: string): boolean =>
      card.capabilities.includes(capability);
    const yesNo = (value: boolean): string =>
      `harness.ai.runners.spec.${value ? "yes" : "no"}`;
    return [
      {
        key: "mode",
        labelKey: "harness.ai.runners.spec.mode",
        valueKey: `harness.ai.runners.spec.${has("cli") ? "modeCli" : "modeNative"}`,
      },
      {
        key: "streaming",
        labelKey: "harness.ai.runners.spec.streaming",
        valueKey: yesNo(has("streaming")),
      },
      {
        key: "resume",
        labelKey: "harness.ai.runners.spec.resume",
        valueKey: yesNo(has("resume")),
      },
      {
        key: "tools",
        labelKey: "harness.ai.runners.spec.tools",
        valueKey: yesNo(has("tools")),
      },
    ];
  }

  private pluginCheck(card: HarnessRunnerCard): HarnessRunnerReadinessCheck {
    const plugin = card.plugin;
    if (!plugin) {
      return {
        key: "plugin",
        labelKey: "harness.ai.runners.test.check.plugin",
        valueKey: "harness.ai.runners.test.value.pluginUnknown",
        state: "warn",
      };
    }
    if (!plugin.installed) {
      return {
        key: "plugin",
        labelKey: "harness.ai.runners.test.check.plugin",
        valueKey: "harness.ai.runners.test.value.pluginMissing",
        state: "fail",
      };
    }
    if (!plugin.enabled) {
      return {
        key: "plugin",
        labelKey: "harness.ai.runners.test.check.plugin",
        valueKey: "harness.ai.runners.test.value.pluginDisabled",
        state: "fail",
      };
    }
    return {
      key: "plugin",
      labelKey: "harness.ai.runners.test.check.plugin",
      valueKey: "harness.ai.runners.test.value.pluginEnabled",
      state: "pass",
    };
  }

  private authCheck(card: HarnessRunnerCard): HarnessRunnerReadinessCheck {
    const state = card.auth?.state ?? "unknown";
    const base = {
      key: "auth",
      labelKey: "harness.ai.runners.test.check.auth",
    } as const;
    if (state === "authenticated" || state === "not-required") {
      return {
        ...base,
        valueKey: "harness.ai.runners.test.value.authReady",
        state: "pass",
      };
    }
    if (state === "missing") {
      return {
        ...base,
        valueKey: "harness.ai.runners.test.value.authMissing",
        state: "fail",
      };
    }
    return {
      ...base,
      valueKey: "harness.ai.runners.test.value.authUnknown",
      state: "warn",
    };
  }

  private registrationCheck(
    card: HarnessRunnerCard
  ): HarnessRunnerReadinessCheck {
    const registered = card.registration?.registered ?? false;
    return {
      key: "registration",
      labelKey: "harness.ai.runners.test.check.registration",
      valueKey: registered
        ? "harness.ai.runners.test.value.registered"
        : "harness.ai.runners.test.value.notRegistered",
      state: registered ? "pass" : "pending",
    };
  }

  private overallReadiness(
    card: HarnessRunnerCard,
    checks: readonly HarnessRunnerReadinessCheck[]
  ): HarnessRunnerReadinessState {
    if (card.health?.state === "unavailable") return "fail";
    if (checks.some((check) => check.state === "fail")) return "fail";
    if (card.health?.state === "degraded") return "warn";
    if (checks.some((check) => check.state === "warn")) return "warn";
    if (checks.some((check) => check.state === "pending")) return "pending";
    return "pass";
  }

  /**
   * @description Build a stable DOM id for a runner card heading.
   * @param {number} index - the runner's index in the rendered list.
   * @returns {string} the heading element id.
   */
  runnerHeadingId(index: number): string {
    return `${this.uid}-runner-${index}`;
  }

  showRefresh(): boolean {
    return this.snapshot() !== null || this.error() !== null || this.loading();
  }

  isPending(runnerId: string): boolean {
    return this.pending()?.runnerId === runnerId;
  }

  isMissingCredential(key: string, missing: readonly string[]): boolean {
    return missing.includes(key);
  }

  healthStateLabel(state: HarnessRunnerHealthState): string {
    return `harness.ai.runners.healthState.${state}`;
  }

  authStateLabel(state: HarnessRunnerAuthState): string {
    const key = state === "not-required" ? "notRequired" : state;
    return `harness.ai.runners.authState.${key}`;
  }

  registerDisabled(card: HarnessRunnerCard): boolean {
    const registration = card.registration;
    const health = card.health;
    const auth = card.auth;
    if (!card.interactive || !registration || !health || !auth) return true;
    if (this.pending() !== null) return true;
    if (registration.registered) return true;
    if (health.state === "unavailable") return true;
    return auth.state === "missing" || auth.state === "unknown";
  }

  assignDisabled(card: HarnessRunnerCard): boolean {
    const assignment = card.assignment;
    const registration = card.registration;
    const health = card.health;
    if (!card.interactive || !assignment || !registration || !health) {
      return true;
    }
    if (this.pending() !== null) return true;
    if (assignment.assigned) return false;
    return !registration.registered || health.state === "unavailable";
  }

  registerLabel(card: HarnessRunnerCard): string {
    if (this.isPendingAction(card.id, "register")) {
      return "harness.ai.runners.registering";
    }
    return card.registration?.registered
      ? "harness.ai.runners.registered"
      : "harness.ai.runners.register";
  }

  assignLabel(card: HarnessRunnerCard): string {
    if (card.assignment?.assigned) {
      return this.isPendingAction(card.id, "unassign")
        ? "harness.ai.runners.unassigning"
        : "harness.ai.runners.unassign";
    }
    return this.isPendingAction(card.id, "assign")
      ? "harness.ai.runners.assigning"
      : "harness.ai.runners.assign";
  }

  requestRefresh(): void {
    this.refresh.emit();
  }

  requestRegister(runnerId: string): void {
    if (this.pending() !== null) return;
    this.registerRunner.emit(runnerId);
  }

  requestAssign(card: HarnessRunnerCard): void {
    if (this.pending() !== null) return;
    const assignment = card.assignment;
    if (!assignment) return;
    this.assignRunner.emit({ id: card.id, assigned: !assignment.assigned });
  }

  private isPendingAction(
    runnerId: string,
    action: HarnessRunnerPending["action"]
  ): boolean {
    const pending = this.pending();
    return pending?.runnerId === runnerId && pending.action === action;
  }
}

export { HarnessRunnersPage as HarnessRunnersComponent };
