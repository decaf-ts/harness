import "reflect-metadata";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import {
  SESSION_EVENT_CHANNEL,
  type EventBus,
  type NextHandler,
} from "../events/EventBus";
import {
  renderPrompt,
  type PromptAssembly,
  type SystemPromptService,
} from "../prompt/SystemPromptService";
import type { SessionEvent } from "../../../shared/session/models";
import type { SessionLogService } from "../session/SessionLogService";
import { PlanModeError } from "./errors";
import {
  INITIAL_PLAN_STATE,
  foldPlanState,
  isPlanModeEvent,
  planModeValue,
  registerPlanModeEventType,
} from "./state";
import {
  DEFAULT_PLAN_MODE_SECTION,
  PLAN_MODE_EVENT,
  PLAN_POLICY_SECTION,
  PLAN_POLICY_SECTION_ORDER,
  PLAN_STATUS_SECTION,
  PLAN_STATUS_SECTION_ORDER,
  type PlanModeConfig,
  type PlanProjection,
  type PlanUnitState,
  type ResolvedPlanModeConfig,
} from "./types";

/**
 * @description Adapter services plan mode renders prompts and reads logs through
 * @summary Every field is optional; omitted values fall back to the decaf
 * `@service` injections. Passing them explicitly keeps unit benches free of the
 * service graph.
 * @interface PlanModeDependencies
 * @category Plan
 */
export interface PlanModeDependencies {
  /** Append-only session log that owns the durable `plan/mode` events. */
  sessions?: SessionLogService;
  /** System prompt service the plan sections register with. */
  prompts?: SystemPromptService;
  /** Event bus used for durable-event observation and the pre-step rewrite. */
  bus?: EventBus;
}

/**
 * @description Outcome of a plan-mode switch
 * @summary `entered` and `exited` report a committed change; `noop` means the
 * requested state already matched the logged state.
 * @typedef PlanTransition
 * @category Plan
 */
export type PlanTransition = "entered" | "exited" | "noop";

interface PlanStepPayload {
  sessionId?: string;
  assembly?: PromptAssembly;
  [key: string]: any;
}

/**
 * @description Validate deployment-owned plan guidance
 * @summary Accepts an omitted or empty config and falls back to
 * {@link DEFAULT_PLAN_MODE_SECTION}. A provided non-string or blank `section`,
 * or any unknown key, fails before registration so a typo is loud.
 * @param {PlanModeConfig} [config={}] - raw plugin config.
 * @return {ResolvedPlanModeConfig} a detached, validated config.
 * @throws {HarnessError} when the section is invalid or an unknown key is present.
 * @function resolvePlanModeConfig
 * @category Plan
 */
export function resolvePlanModeConfig(
  config: PlanModeConfig = {}
): ResolvedPlanModeConfig {
  const unknown = Object.keys(config).filter((key) => key !== "section");
  if (unknown.length > 0) {
    throw new HarnessError(
      `PlanModeConfig has unknown key(s) ${unknown.join(", ")} — config is { section }`,
      "PlanModeConfigError",
      400
    );
  }
  const section = config.section;
  if (section === undefined) return { section: DEFAULT_PLAN_MODE_SECTION };
  if (typeof section !== "string") {
    throw new HarnessError(
      "PlanModeConfig needs a string `section`",
      "PlanModeConfigError",
      400
    );
  }
  if (section.trim() === "") {
    throw new HarnessError(
      "PlanModeConfig needs a non-empty `section`",
      "PlanModeConfigError",
      400
    );
  }
  return { section };
}

/**
 * @description Durable, session-scoped plan mode
 * @summary Decaf service `harness-plan-mode`. Owns the log-only `plan/mode`
 * state, the conditional `plan:policy`/`plan:status` prompt sections, and the
 * durable-event observation that keeps the prompt current. The model-facing
 * reviewed exit lives in {@link ExitPlanModeTool}; this service is the state
 * and prompt seam it reads.
 *
 * The committed state is folded from the durable log so resume, fork, and
 * restart recover it. A per-session cache makes the synchronous prompt-section
 * providers cheap and correct within a turn; a cold cache is hydrated by the
 * `session/event` listener and again by the `agent/pre-step` rewrite.
 * @class PlanModeService
 * @category Plan
 * @extends {Service}
 * @example
 * ```typescript
 * const planMode = new PlanModeService();
 * planMode.initialize({ sessions, prompts, bus });
 * await planMode.set(sessionId, true);
 * const state = await planMode.get(sessionId);
 * ```
 */
@service("harness-plan-mode")
export class PlanModeService extends Service {
  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  @service("harness-prompts")
  protected injectedPrompts!: SystemPromptService;

  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  private config: ResolvedPlanModeConfig = {
    section: DEFAULT_PLAN_MODE_SECTION,
  };
  private sessionsRef?: SessionLogService;
  private promptsRef?: SystemPromptService;
  private busRef?: EventBus;
  private readonly states = new Map<string, PlanUnitState>();
  private readonly hydrated = new Set<string>();
  private readonly disposers: Array<() => void> = [];

  constructor() {
    super();
  }

  /**
   * @description Register plan mode's event type, prompt sections, and listeners
   * @summary Synchronous by design so a bundle can collect the returned
   * disposer through `effect(...)`. Every registration is reversible; calling
   * initialize again first unwinds the previous set.
   * @param {PlanModeDependencies} [deps={}] - optional service overrides for tests.
   * @param {PlanModeConfig} [config={}] - deployment-owned guidance.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer unwinding every registration.
   * @throws {HarnessError} when the guidance config is invalid.
   * @method
   * @memberOf PlanModeService
   */
  initialize(
    deps: PlanModeDependencies = {},
    config: PlanModeConfig = {},
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.config = resolvePlanModeConfig(config);
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (deps.prompts) this.promptsRef = deps.prompts;
    if (deps.bus) this.busRef = deps.bus;
    this.dispose();

    this.disposers.push(registerPlanModeEventType());

    const prompts = this.promptsService();
    if (prompts) {
      this.disposers.push(
        prompts.section(
          {
            name: PLAN_POLICY_SECTION,
            order: PLAN_POLICY_SECTION_ORDER,
            interpolate: false,
            text: (context) => this.renderPolicy(context?.sessionId),
          },
          ...args
        )
      );
      this.disposers.push(
        prompts.section(
          {
            name: PLAN_STATUS_SECTION,
            order: PLAN_STATUS_SECTION_ORDER,
            interpolate: false,
            text: (context) => this.renderStatus(context?.sessionId),
          },
          ...args
        )
      );
    }

    const bus = this.busService();
    if (bus) {
      this.disposers.push(
        bus.register(
          SESSION_EVENT_CHANNEL,
          "emit",
          (event: SessionEvent) => this.onSessionEvent(event, ...args),
          ...args
        )
      );
      this.disposers.push(
        bus.register<PlanStepPayload>(
          "agent/pre-step",
          "waterfall",
          (payload, next) => this.onPreStep(payload, next, ...args),
          ...args
        )
      );
    }

    log.info("Initialized harness plan mode", {
      sectionChars: this.config.section.length,
    });
    return () => this.dispose();
  }

  /**
   * @description Read the committed plan state for a session
   * @summary Hydrates from the durable log on a cold cache, then returns the
   * folded `{ active, entered }`.
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanUnitState>} the committed plan state.
   * @throws {PlanModeError} when no session log is available.
   * @method
   * @memberOf PlanModeService
   */
  async get(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanUnitState> {
    this.assertSessionId(sessionId);
    const state = await this.hydrate(sessionId, ...args);
    return { ...state };
  }

  /**
   * @description Read the client-facing plan projection
   * @summary Adds the always-false `pending` flag to {@link get}, keeping the
   * upstream wire shape without introducing a pending-selection cache.
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanProjection>} the projection.
   * @method
   * @memberOf PlanModeService
   */
  async projection(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanProjection> {
    return { ...(await this.get(sessionId, ...args)), pending: false };
  }

  /**
   * @description Whether plan mode is currently active for a session
   * @param {string} sessionId - the session to inspect.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<boolean>} true when plan mode is in force.
   * @method
   * @memberOf PlanModeService
   */
  async isActive(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    return (await this.get(sessionId, ...args)).active;
  }

  /**
   * @description Select whether plan mode should be active
   * @summary Appends one durable `plan/mode` event and updates the cache. A
   * selection that matches the committed state is a no-op. This is the direct
   * switch used by the application and by tests; the model-facing reviewed exit
   * is {@link ExitPlanModeTool}, which calls {@link set} only after approval.
   * @param {string} sessionId - the session to switch.
   * @param {boolean} active - the target state.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanTransition>} what happened.
   * @throws {HarnessError} when the session id is missing.
   * @method
   * @memberOf PlanModeService
   */
  async set(
    sessionId: string,
    active: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanTransition> {
    const { log } = (await this.logCtx(args, "set", true)).for(this.set);
    this.assertSessionId(sessionId);
    if (typeof active !== "boolean") {
      throw new HarnessError(
        "Plan mode requires a boolean target state",
        "PlanModeConfigError",
        400
      );
    }
    const current = await this.hydrate(sessionId, ...args);
    if (current.active === active) {
      log.debug(`Plan mode for session "${sessionId}" is already ${active}`);
      return "noop";
    }
    await this.sessionLog().append(
      sessionId,
      PLAN_MODE_EVENT,
      { active },
      ...args
    );
    this.states.set(sessionId, {
      active,
      entered: current.entered || active,
    });
    this.hydrated.add(sessionId);
    log.info(`Plan mode for session "${sessionId}" is now ${active}`);
    return active ? "entered" : "exited";
  }

  /**
   * @description Enter plan mode
   * @param {string} sessionId - the session to switch.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanTransition>} the committed transition.
   * @method
   * @memberOf PlanModeService
   */
  async enter(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanTransition> {
    return this.set(sessionId, true, ...args);
  }

  /**
   * @description Leave plan mode directly
   * @param {string} sessionId - the session to switch.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanTransition>} the committed transition.
   * @method
   * @memberOf PlanModeService
   */
  async exit(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanTransition> {
    return this.set(sessionId, false, ...args);
  }

  /**
   * @description Resolve committed plan state from the durable log
   * @summary Folds the session history once per session and caches the result.
   * A session with no log yet folds to inactive instead of failing, so the first
   * entry does not need a pre-existing event.
   * @param {string} sessionId - the session to hydrate.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PlanUnitState>} the hydrated state.
   * @throws {PlanModeError} when no session log is available.
   * @method
   * @memberOf PlanModeService
   */
  async hydrate(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanUnitState> {
    this.assertSessionId(sessionId);
    const cached = this.states.get(sessionId);
    if (cached && this.hydrated.has(sessionId)) return cached;
    let state: PlanUnitState = { ...INITIAL_PLAN_STATE };
    try {
      const events = await this.sessionLog().history(sessionId, ...args);
      state = foldPlanState(events);
    } catch (error: unknown) {
      if (!(error instanceof SessionNotFoundError)) throw error;
    }
    this.states.set(sessionId, state);
    this.hydrated.add(sessionId);
    return state;
  }

  /**
   * @description The cached committed state without touching persistence
   * @summary Used by the synchronous prompt-section providers. Returns the
   * inactive initial state for an unknown session.
   * @param {string} [sessionId] - the session to read.
   * @return {PlanUnitState} the cached state.
   * @method
   * @memberOf PlanModeService
   */
  cachedState(sessionId?: string): PlanUnitState {
    if (!sessionId) return { ...INITIAL_PLAN_STATE };
    return { ...(this.states.get(sessionId) ?? INITIAL_PLAN_STATE) };
  }

  /**
   * @description Render the conditional `plan:policy` section text
   * @param {string} [sessionId] - the assembling session.
   * @return {string} the guidance while active, otherwise an empty string.
   * @method
   * @memberOf PlanModeService
   */
  renderPolicy(sessionId?: string): string {
    if (!sessionId) return "";
    const state = this.cachedState(sessionId);
    return state.active
      ? `The following instructions apply only while plan mode is active.\n\n${this.config.section}`
      : "";
  }

  /**
   * @description Render the `plan:status` section text
   * @param {string} [sessionId] - the assembling session.
   * @return {string} a short status once plan mode has been entered, otherwise empty.
   * @method
   * @memberOf PlanModeService
   */
  renderStatus(sessionId?: string): string {
    if (!sessionId) return "";
    const state = this.cachedState(sessionId);
    if (state.active) {
      return "Plan mode is active. Follow the plan-mode instructions.";
    }
    if (state.entered) {
      return "Plan mode is inactive. The plan-mode instructions no longer apply.";
    }
    return "";
  }

  /**
   * @description Unwind every registration and drop cached state
   * @return {void}
   * @method
   * @memberOf PlanModeService
   */
  dispose(): void {
    while (this.disposers.length) {
      const dispose = this.disposers.pop();
      try {
        dispose?.();
      } catch {
        // Disposal is best-effort; a stale registration is replaced on re-init.
      }
    }
    this.states.clear();
    this.hydrated.clear();
  }

  private onSessionEvent(
    event: SessionEvent,
    ...args: MaybeContextualArg<any>
  ): Promise<void> | void {
    const sessionId = event?.sessionId;
    if (!sessionId) return;
    if (!this.hydrated.has(sessionId)) {
      return this.hydrate(sessionId, ...args)
        .then(() => {
          if (isPlanModeEvent(event)) this.applyPlanEvent(event);
        })
        .catch(() => undefined);
    }
    if (isPlanModeEvent(event)) this.applyPlanEvent(event);
  }

  private applyPlanEvent(event: SessionEvent): void {
    const active = planModeValue(event);
    if (active === undefined) return;
    const current = this.states.get(event.sessionId) ?? INITIAL_PLAN_STATE;
    this.states.set(event.sessionId, {
      active,
      entered: current.entered || active,
    });
  }

  private async onPreStep(
    payload: PlanStepPayload,
    next: NextHandler<PlanStepPayload>,
    ...args: MaybeContextualArg<any>
  ): Promise<PlanStepPayload> {
    const sessionId = payload?.sessionId;
    if (!sessionId) return next();
    try {
      await this.hydrate(sessionId, ...args);
    } catch {
      return next();
    }
    const assembly = payload.assembly;
    if (!assembly) return next();
    const sections = assembly.sections.filter(
      (section) =>
        section.name !== PLAN_POLICY_SECTION &&
        section.name !== PLAN_STATUS_SECTION
    );
    const policy = this.renderPolicy(sessionId);
    const status = this.renderStatus(sessionId);
    if (policy) {
      sections.push({
        name: PLAN_POLICY_SECTION,
        text: policy,
        interpolate: false,
      });
    }
    if (status) {
      sections.push({
        name: PLAN_STATUS_SECTION,
        text: status,
        interpolate: false,
      });
    }
    return next({
      ...payload,
      assembly: {
        ...assembly,
        sections,
        system: renderPrompt({
          sections,
          contexts: assembly.contexts,
          variables: assembly.variables,
          tools: assembly.tools,
        }),
      },
    });
  }

  private assertSessionId(sessionId: string): void {
    if (!sessionId || typeof sessionId !== "string") {
      throw new HarnessError(
        "Plan mode requires a session id",
        "PlanModeConfigError",
        400
      );
    }
  }

  private sessionLog(): SessionLogService {
    const sessions = this.sessionsRef ?? this.injectedSessions;
    if (!sessions) {
      throw new PlanModeError(
        "plan mode requires the harness session log",
        "PLAN_STATE_UNAVAILABLE"
      );
    }
    return sessions;
  }

  private promptsService(): SystemPromptService | undefined {
    return this.promptsRef ?? this.injectedPrompts;
  }

  private busService(): EventBus | undefined {
    return this.busRef ?? this.injectedBus;
  }
}


