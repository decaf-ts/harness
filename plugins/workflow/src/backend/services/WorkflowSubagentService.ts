import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { WorkflowEnvironment } from "../../shared/config";
import type {
  WorkflowAgentLoop,
  WorkflowLlm,
  WorkflowSessionLog,
} from "../../shared/contracts";
import {
  asWorkflowError,
  WorkflowDelegationError,
  WorkflowNotFoundError,
  WorkflowReadonlyError,
  WorkflowValidationError,
} from "../../shared/errors";
import { WorkflowPreferencesService } from "./WorkflowPreferencesService";
import { WorkflowReadonlyService } from "./WorkflowReadonlyService";
import { WorkflowReasoningService } from "./WorkflowReasoningService";
import { WorkflowRoleService } from "./WorkflowRoleService";

/**
 * @description Child kinds the subagent tool can brief
 * @const WORKFLOW_AGENT_KINDS
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const WORKFLOW_AGENT_KINDS = [
  "poteto-agent",
  "comment-sicko",
  "readonly",
  "general",
] as const;

/**
 * @description A child preset available to the subagent tool
 * @typedef {string} WorkflowAgentKind
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export type WorkflowAgentKind = (typeof WORKFLOW_AGENT_KINDS)[number];

/**
 * @description Preset metadata registered by the workflow bundle
 * @interface WorkflowAgentPreset
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowAgentPreset {
  id: string;
  name: string;
  description: string;
  kind: Exclude<WorkflowAgentKind, "general">;
  readOnly: boolean;
}

/**
 * @description Presets ported from the upstream `cordis.patch.yml` rows
 * @const WORKFLOW_AGENT_PRESETS
 * @type {ReadonlyArray<WorkflowAgentPreset>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const WORKFLOW_AGENT_PRESETS: readonly WorkflowAgentPreset[] = [
  {
    id: "poteto-agent",
    name: "Implementation agent",
    description:
      "Implementation delegate that follows poteto-mode discipline for one task.",
    kind: "poteto-agent",
    readOnly: false,
  },
  {
    id: "comment-sicko",
    name: "Comment review",
    description:
      "Review comments and report deletion targets and symbols that need refactoring.",
    kind: "comment-sicko",
    readOnly: true,
  },
  {
    id: "readonly",
    name: "Read-only research",
    description:
      "Read-only research delegate that gathers evidence without editing files.",
    kind: "readonly",
    readOnly: true,
  },
];

/**
 * @description Model-facing delegation arguments
 * @interface WorkflowDelegationRequest
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowDelegationRequest {
  description: string;
  prompt: string;
  agent?: WorkflowAgentKind;
  name?: string;
  provider?: string;
  model?: string;
  reasoningEffort?: string;
  cwd?: string;
  maxDepth?: number;
}

/**
 * @description Outcome of one delegated child turn
 * @interface WorkflowDelegationResult
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowDelegationResult {
  childSessionId: string;
  agent: WorkflowAgentKind;
  route: { provider: string; model: string };
  reasoningEffort?: string;
  finishReason: string;
  steps: number;
  cancelled: boolean;
  content: string;
}

const POTETO_BRIEF =
  "You are a poteto-agent delegate. Read the `poteto-mode` skill in full before doing any work, including its inline Principles index; navigate to a leaf `principle-*` skill whenever you apply that principle. The chat that spawned you owns the todo list and every further delegation.";

const COMMENT_BRIEF =
  "You are a read-only comment review delegate. Report deletion targets and symbols that need refactoring. Do not modify files or run commands that write.";

const READONLY_BRIEF =
  "You are a read-only research delegate. Investigate, read, search, and report evidence. Do not modify files or run commands that write. If a tool rejects a write, record the denial and continue with the evidence you can gather.";

/**
 * @description One-child-per-call subagent delegation over the harness agent loop
 * @summary Ports the upstream `pstack_subagent` contract: exactly one child per
 * call, an explicit model route, the four agent kinds, a depth cap, and an
 * interrupt path. The child is a real durable harness session driven by
 * {@link AgentLoopService}; delegation events are appended to the parent
 * session. Read-only kinds receive a narrowed tool schema and are marked in
 * {@link WorkflowReadonlyService}.
 *
 * The harness LLM seam currently selects one provider at boot, so a route that
 * names a different provider is rejected instead of silently ignored.
 * `reasoningEffort` is accepted and recorded for parity but is not applied by
 * the current turn seam (documented in `PARITY.md`).
 * @class WorkflowSubagentService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 */
@service("harness-workflow-subagents")
export class WorkflowSubagentService extends Service {
  @service("harness-sessions")
  protected sessions!: WorkflowSessionLog;

  @service("harness-agents")
  protected agents!: WorkflowAgentLoop;

  @service("harness-llm")
  protected llm!: WorkflowLlm;

  @service("harness-workflow-readonly")
  protected readonly!: WorkflowReadonlyService;

  @service("harness-workflow-reasoning")
  protected reasoning!: WorkflowReasoningService;

  @service("harness-workflow-preferences")
  protected preferences!: WorkflowPreferencesService;

  @service("harness-workflow-roles")
  protected roles!: WorkflowRoleService;

  private readonly controllers = new Map<string, AbortController>();
  private readonly links = new Map<string, { parent: string; depth: number }>();

  constructor() {
    super();
  }

  /**
   * @description List the registered child presets
   * @return {Array<WorkflowAgentPreset>} the preset metadata.
   * @category Plugins
   */
  presets(): WorkflowAgentPreset[] {
    return WORKFLOW_AGENT_PRESETS.map((preset) => ({ ...preset }));
  }

  /**
   * @description Start exactly one child for one call
   * @summary Validates the request, resolves the route against the active
   * provider, enforces the depth cap, creates a durable child session, and runs
   * one turn through the agent loop. A poteto child receives the poteto brief;
   * read-only kinds receive a narrowed toolset and the read-only posture.
   * @param {string} parentSessionId - the delegating session.
   * @param {WorkflowDelegationRequest} request - the delegation arguments.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowDelegationResult>} the child outcome.
   * @throws {WorkflowValidationError} when the request violates the contract.
   * @throws {WorkflowDelegationError} when the child session or turn fails.
   * @category Plugins
   */
  async delegate(
    parentSessionId: string,
    request: WorkflowDelegationRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowDelegationResult> {
    const { log } = (await this.logCtx(args, "delegate", true)).for(
      this.delegate
    );
    const context = args;
    const parsed = this.normalizeRequest(request, parentSessionId);
    if (this.readonly.isReadonly(parentSessionId, ...context)) {
      throw new WorkflowReadonlyError(
        `Read-only session "${parentSessionId}" cannot delegate to a child`
      );
    }
    const route = await this.resolveRoute(parentSessionId, parsed, ...context);
    const cap = WorkflowEnvironment.workflow.subagent.maxDepth;
    const parentDepth = this.links.get(parentSessionId)?.depth ?? 0;
    const depth = parentDepth + 1;
    const maxDepth = parsed.maxDepth ?? cap;
    if (maxDepth > cap) {
      throw new WorkflowValidationError(
        `maxDepth ${maxDepth} exceeds the delegation limit of ${cap}`
      );
    }
    if (depth > maxDepth) {
      throw new WorkflowValidationError(
        `delegation depth ${depth} exceeds maxDepth ${maxDepth}`
      );
    }

    const childSessionId = `workflow-child-${randomUUID()}`;
    try {
      await this.sessions.createSession(
        {
          sessionId: childSessionId,
          parentSessionId,
          origin: "workflow",
          title: parsed.description,
          model: route.model,
          provider: route.provider,
          status: "active",
        },
        ...context
      );
    } catch (error: unknown) {
      throw new WorkflowDelegationError(
        asWorkflowError(error, "Failed to create the child session").message
      );
    }
    this.links.set(childSessionId, { parent: parentSessionId, depth });
    this.reasoning.set(childSessionId, parsed.reasoningEffort);
    if (
      WORKFLOW_AGENT_PRESETS.find((preset) => preset.id === parsed.agent)
        ?.readOnly
    ) {
      this.readonly.markReadonly(childSessionId, ...context);
    }

    const controller = new AbortController();
    this.controllers.set(childSessionId, controller);
    await this.sessions.append(
      parentSessionId,
      "workflow/subagent/start",
      {
        childSessionId,
        agent: parsed.agent,
        description: parsed.description,
        route,
        ...(parsed.reasoningEffort === undefined
          ? {}
          : { reasoningEffort: parsed.reasoningEffort }),
        depth,
      },
      ...context
    );
    log.info(`Started workflow child "${childSessionId}"`, {
      agent: parsed.agent,
      route,
      depth,
    });

    try {
      const turn = await this.agents.runTurn(
        childSessionId,
        parsed.prompt,
        {
          model: route,
          signal: controller.signal,
          ...(parsed.agent === "general" || parsed.agent === "poteto-agent"
            ? {}
            : { toolNames: this.readonly.restrictedToolNames(...context) }),
          ...this.briefFor(parsed.agent),
        },
        ...context
      );
      const content = responseText(turn.response);
      await this.sessions.append(
        parentSessionId,
        "workflow/subagent/end",
        {
          childSessionId,
          finishReason: turn.finishReason,
          steps: turn.steps,
          cancelled: turn.cancelled,
        },
        ...context
      );
      log.info(`Finished workflow child "${childSessionId}"`, {
        finishReason: turn.finishReason,
        steps: turn.steps,
      });
      return {
        childSessionId,
        agent: parsed.agent,
        route,
        ...(parsed.reasoningEffort === undefined
          ? {}
          : { reasoningEffort: parsed.reasoningEffort }),
        finishReason: turn.finishReason,
        steps: turn.steps,
        cancelled: turn.cancelled,
        content,
      };
    } catch (error: unknown) {
      const failure = asWorkflowError(
        error,
        `Workflow child "${childSessionId}" failed`,
        "WorkflowDelegationError"
      );
      await this.sessions
        .append(
          parentSessionId,
          "workflow/subagent/end",
          {
            childSessionId,
            finishReason: "error",
            steps: 0,
            cancelled: controller.signal.aborted,
            error: failure.message,
          },
          ...context
        )
        .catch(() => undefined);
      throw failure;
    } finally {
      this.controllers.delete(childSessionId);
      this.reasoning.clear(childSessionId);
    }
  }

  /**
   * @description Interrupt one running child
   * @param {string} childSessionId - the child session to abort.
   * @param {string} [reason] - optional human-readable reason.
   * @param {string} callerSessionId - the delegating parent session that owns the child.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<Object>} the interrupt outcome.
   * @throws {WorkflowNotFoundError} when no live child matches the id.
   * @category Plugins
   */
  async interrupt(
    childSessionId: string,
    reason: string | undefined,
    callerSessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ childSessionId: string; interrupted: boolean }> {
    const { log } = (await this.logCtx(args, "interrupt", true)).for(
      this.interrupt
    );
    const link = this.links.get(childSessionId);
    const controller = this.controllers.get(childSessionId);
    if (!controller || !link || link.parent !== callerSessionId) {
      throw new WorkflowNotFoundError(
        `No running workflow child "${childSessionId}"`
      );
    }
    controller.abort(reason ?? "interrupted by pstack_interrupt");
    await this.sessions
      .append(
        childSessionId,
        "workflow/subagent/interrupt",
        { reason: reason ?? "interrupted" },
        ...args
      )
      .catch(() => undefined);
    log.info(`Interrupted workflow child "${childSessionId}"`);
    return { childSessionId, interrupted: true };
  }

  /**
   * @description Render a delegation outcome as model-facing text
   * @param {WorkflowDelegationResult} result - the outcome to render.
   * @return {string} the compact text.
   * @category Plugins
   */
  render(result: WorkflowDelegationResult): string {
    return [
      `child session: ${result.childSessionId}`,
      `agent: ${result.agent}`,
      `route: provider=${result.route.provider} model=${result.route.model}${
        result.reasoningEffort === undefined
          ? ""
          : ` reasoningEffort=${result.reasoningEffort}`
      }`,
      `finish: ${result.finishReason}; steps=${result.steps}; cancelled=${result.cancelled}`,
      "",
      result.content || "(the child produced no text)",
    ].join("\n");
  }

  private normalizeRequest(
    request: WorkflowDelegationRequest,
    parentSessionId: string
  ): Required<
    Pick<WorkflowDelegationRequest, "description" | "prompt" | "agent">
  > &
    WorkflowDelegationRequest {
    if (!parentSessionId) {
      throw new WorkflowValidationError("Delegation requires a parent session");
    }
    if (!request || typeof request !== "object") {
      throw new WorkflowValidationError("Delegation requires an argument object");
    }
    const description = stringArg(request.description);
    if (!description) {
      throw new WorkflowValidationError("description is required");
    }
    const prompt = stringArg(request.prompt);
    if (!prompt) {
      throw new WorkflowValidationError("prompt is required");
    }
    const agentValue = request.agent ?? "general";
    if (!(WORKFLOW_AGENT_KINDS as readonly string[]).includes(agentValue)) {
      throw new WorkflowValidationError(
        `unknown agent preset "${String(agentValue)}"`
      );
    }
    const agent = agentValue as WorkflowAgentKind;
    const name = stringArg(request.name);
    if (name !== null) {
      if (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || name === "lead") {
        throw new WorkflowValidationError(
          'name must be 1-32 lower-case letters, digits, or hyphens starting with a letter, and not "lead"'
        );
      }
    }
    const provider = stringArg(request.provider);
    const model = stringArg(request.model);
    if ((provider === null) !== (model === null)) {
      throw new WorkflowValidationError(
        "provider and model must be provided together, or both omitted"
      );
    }
    const reasoningEffort = stringArg(request.reasoningEffort);
    if (reasoningEffort !== null && (provider === null || model === null)) {
      throw new WorkflowValidationError(
        "reasoningEffort requires provider and model"
      );
    }
    const maxDepth = request.maxDepth;
    if (
      maxDepth !== undefined &&
      maxDepth !== null &&
      (!Number.isSafeInteger(maxDepth) || (maxDepth as number) < 1)
    ) {
      throw new WorkflowValidationError(
        "maxDepth must be a positive safe integer"
      );
    }
    return {
      description,
      prompt,
      agent,
      ...(name === null ? {} : { name }),
      ...(provider === null ? {} : { provider }),
      ...(model === null ? {} : { model }),
      ...(reasoningEffort === null ? {} : { reasoningEffort }),
      ...(typeof request.cwd === "string" && request.cwd.trim() !== ""
        ? { cwd: request.cwd.trim() }
        : {}),
      ...(typeof maxDepth === "number" ? { maxDepth } : {}),
    };
  }

  /**
   * @description Whether child routes must be declared in the role catalog
   * @param {string} sessionId - the delegating session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<boolean>} true when the model restriction is active.
   * @category Plugins
   */
  async restrictsSubagentModels(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (typeof sessionId !== "string" || sessionId.trim() === "") return false;
    if (!this.preferences) return false;
    const { log } = (await this.logCtx(
      args,
      "restrictsSubagentModels",
      true
    )).for(this.restrictsSubagentModels);
    try {
      const preferences = await this.preferences.get(...args);
      return preferences.restrictSubagentModels === true;
    } catch (error: unknown) {
      log.warn("Failed to read the subagent model restriction; allowing the route", {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * @description Resolve the provider/model route for a delegation request
   * @summary Inherits the active harness route when the request omits a
   * provider, rejects a provider other than the active one, and — when the
   * model restriction is active — rejects a route that is not declared in the
   * role catalog.
   * @param {string} parentSessionId - the delegating session, used to read the restriction.
   * @param {WorkflowDelegationRequest} request - the requested route.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<{provider: string, model: string}>} the resolved route.
   * @throws {WorkflowValidationError} when the provider is not active or the route is not configured under the restriction.
   */
  private async resolveRoute(
    parentSessionId: string,
    request: WorkflowDelegationRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<{ provider: string; model: string }> {
    await this.llm.ensureReady(...args);
    const active = { provider: this.llm.provider, model: this.llm.modelName };
    if (request.provider === undefined) return active;
    if (request.provider !== active.provider) {
      throw new WorkflowValidationError(
        `provider "${request.provider}" is not the active harness provider "${active.provider}"`
      );
    }
    const route = {
      provider: request.provider,
      model: request.model as string,
    };
    if (await this.restrictsSubagentModels(parentSessionId, ...args)) {
      const configured = await this.configuredRoutes(...args);
      const allowed = configured.some(
        (candidate) =>
          candidate.provider === route.provider &&
          candidate.model === route.model
      );
      if (!allowed) {
        throw new WorkflowValidationError(
          `Model "${route.model}" from provider "${route.provider}" is not configured in pstack_roles. Choose a configured route or omit provider and model to inherit the parent route.`
        );
      }
    }
    return route;
  }

  /**
   * @description Collect every route configured across the role catalog
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Object[]>} the configured routes.
   * @throws {WorkflowError} when the role snapshot cannot be read.
   */
  private async configuredRoutes(
    ...args: MaybeContextualArg<any>
  ): Promise<Array<{ provider?: string; model?: string }>> {
    if (!this.roles) return [];
    try {
      const snapshot = await this.roles.snapshot(...args);
      return snapshot.roles.flatMap((role) => role.routes);
    } catch (error: unknown) {
      throw asWorkflowError(
        error,
        "Failed to read the configured role routes"
      );
    }
  }

  private briefFor(agent: WorkflowAgentKind): { systemPrompt?: string } {
    if (agent === "poteto-agent") return { systemPrompt: POTETO_BRIEF };
    if (agent === "comment-sicko") return { systemPrompt: COMMENT_BRIEF };
    if (agent === "readonly") return { systemPrompt: READONLY_BRIEF };
    return {};
  }
}

function stringArg(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function responseText(response?: Record<string, any>): string {
  if (!response) return "";
  const message =
    response.message && typeof response.message === "object"
      ? response.message
      : undefined;
  const text = messageContent(message?.content);
  if (text) return text;
  return typeof message?.reasoningContent === "string"
    ? message.reasoningContent
    : "";
}

function messageContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        !!block && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}
