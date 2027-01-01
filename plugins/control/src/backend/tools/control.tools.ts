/**
 * @description Agent meta-tools that expose the dcp-1 control protocol as tool calls.
 */
import { Service } from "@decaf-ts/core";
import {
  DCP_VERSION,
  canonicalJson,
  toControlError,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";

interface ToolExecutionContext {
  sessionId: string;
  signal?: AbortSignal;
  approvalId?: string;
  [key: string]: unknown;
}

interface ApprovalBindingContext {
  sessionId?: string;
  workspaceRoot?: string;
  signal?: AbortSignal;
}

interface ToolErrorInfo {
  name: string;
  code?: string;
  message: string;
}

interface ToolOutput {
  content: string;
  isError?: boolean;
  error?: ToolErrorInfo;
  meta?: Record<string, unknown>;
}

function controlService(): ControlService {
  return Service.get<ControlService>("harness-control");
}

function jsonSchema(properties: Record<string, unknown>, required?: string[]) {
  return {
    type: "object",
    properties,
    ...(required && required.length ? { required } : {}),
    additionalProperties: true,
  };
}

const CONTROL_TOOL_PRINCIPAL = "local:tool";
const CONTROL_TOOL_CHANNEL = "tool";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function controlToolContext(executionContext: {
  sessionId?: string;
  signal?: AbortSignal;
}): {
  principal: string;
  channel: string;
  session?: string;
  signal?: AbortSignal;
} {
  return {
    principal: CONTROL_TOOL_PRINCIPAL,
    channel: CONTROL_TOOL_CHANNEL,
    ...(typeof executionContext.sessionId === "string"
      ? { session: executionContext.sessionId }
      : {}),
    ...(executionContext.signal ? { signal: executionContext.signal } : {}),
  };
}

function canonicalArgs(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return {};
  if (!isRecord(value)) return undefined;
  try {
    const canonical = JSON.parse(canonicalJson(value));
    return isRecord(canonical) ? canonical : undefined;
  } catch {
    return undefined;
  }
}

function controlApprovalBinding(
  args: Record<string, any>,
  executionContext: ApprovalBindingContext | undefined,
  opField: "op" | "query"
): Record<string, unknown> | undefined {
  if (!isRecord(args)) return undefined;
  const surface = typeof args.surface === "string" ? args.surface : "";
  const op = typeof args[opField] === "string" ? args[opField] : "";
  if (!surface.trim() || !op.trim()) return undefined;
  let target: string | null = null;
  if (args.target !== undefined && args.target !== null) {
    if (typeof args.target !== "string" || !args.target.trim()) return undefined;
    target = args.target;
  }
  const opArgs = canonicalArgs(args.args);
  if (!opArgs) return undefined;
  const ctx = controlToolContext(executionContext ?? {});
  if (!ctx.channel.trim() || !ctx.principal.trim()) return undefined;
  return {
    surface,
    op,
    args: opArgs,
    target,
    channel: ctx.channel,
    principal: ctx.principal,
  };
}

function withApprovalId(
  args: Record<string, any>,
  executionContext: ToolExecutionContext
): Record<string, any> {
  const approvalId =
    typeof executionContext.approvalId === "string" &&
    executionContext.approvalId.trim()
      ? executionContext.approvalId
      : undefined;
  return approvalId ? { ...args, approvalId } : args;
}

async function invokeControl(
  executionContext: ToolExecutionContext,
  context: Record<string, unknown>,
  run: (service: ControlService, ctx: Record<string, unknown>) => Promise<Record<string, unknown>>
): Promise<ToolOutput> {
  try {
    const service = controlService();
    const payload = await run(service, {
      ...controlToolContext(executionContext),
      ...context,
    });
    if (payload.ok === false) {
      const error = (payload.error ?? {
        code: "INTERNAL",
        message: "control call failed",
      }) as { code?: string; message?: string; details?: unknown };
      return {
        content: JSON.stringify(error),
        isError: true,
        error: {
          name: "ControlError",
          ...(error.code ? { code: error.code } : {}),
          message: error.message ?? "control call failed",
        },
        meta: { control: payload },
      };
    }
    return {
      content: JSON.stringify(payload.result ?? payload),
      meta: { control: payload },
    };
  } catch (error) {
    const info = toControlError(error).toInfo();
    return {
      content: JSON.stringify(info),
      isError: true,
      error: {
        name: "ControlError",
        code: info.code,
        message: info.message,
      },
    };
  }
}

abstract class ControlBaseTool {
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly parameters: any;
  readonly requiresApproval: boolean = false;
  requiresApprovalFor?: (args: Record<string, any>) => boolean;
  approvalBinding?: (
    args: Record<string, any>,
    context?: ApprovalBindingContext
  ) => Record<string, unknown> | undefined;

  protected constructor(
    protected readonly requiresApprovalForFn: (args: Record<string, any>) => boolean,
    approvalBindingFn?: (
      args: Record<string, any>,
      context?: ApprovalBindingContext
    ) => Record<string, unknown> | undefined
  ) {
    this.requiresApprovalFor = (args: Record<string, any>) => this.requiresApprovalForFn(args ?? {});
    if (approvalBindingFn) {
      this.approvalBinding = (args: Record<string, any>, context?: ApprovalBindingContext) =>
        approvalBindingFn(args ?? {}, context);
    }
  }

  definition() {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
      ...(this.requiresApprovalFor
        ? { requiresApprovalFor: this.requiresApprovalFor }
        : {}),
      ...(this.approvalBinding
        ? { approvalBinding: this.approvalBinding }
        : {}),
    };
  }
}

function executeApprovalCheck(args: Record<string, any>): boolean {
  try {
    const service = controlService();
    const surface = typeof args.surface === "string" ? args.surface : undefined;
    const op = typeof args.op === "string" ? args.op : undefined;
    if (!surface || !op) return false;
    return service.needsApproval(surface, op, "op");
  } catch {
    return false;
  }
}

function queryApprovalCheck(args: Record<string, any>): boolean {
  try {
    const service = controlService();
    const surface = typeof args.surface === "string" ? args.surface : undefined;
    const query = typeof args.query === "string" ? args.query : undefined;
    if (!surface || !query) return false;
    return service.needsApproval(surface, query, "query");
  } catch {
    return false;
  }
}

function batchApprovalCheck(args: Record<string, any>): boolean {
  try {
    const service = controlService();
    const steps = Array.isArray(args.steps) ? args.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== "object") continue;
      const entry = step as Record<string, unknown>;
      if (typeof entry.surface !== "string") continue;
      if (typeof entry.op === "string") {
        if (service.needsApproval(entry.surface, entry.op, "op")) return true;
      } else if (typeof entry.query === "string") {
        if (service.needsApproval(entry.surface, entry.query, "query")) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function batchApprovalBinding(
  args: Record<string, any>,
  executionContext: ApprovalBindingContext | undefined
): Record<string, unknown> | undefined {
  try {
    const service = controlService();
    const steps = Array.isArray(args.steps) ? args.steps : [];
    for (const step of steps) {
      if (!isRecord(step) || typeof step.surface !== "string") continue;
      if (typeof step.op === "string") {
        if (!service.needsApproval(step.surface, step.op, "op")) continue;
        return controlApprovalBinding(step, executionContext, "op");
      }
      if (typeof step.query === "string") {
        if (!service.needsApproval(step.surface, step.query, "query")) continue;
        return controlApprovalBinding(step, executionContext, "query");
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * @description Tool that returns the policy-filtered dcp-1 control manifest
 * @class ControlDescribeTool
 * @category Control
 */
export class ControlDescribeTool extends ControlBaseTool {
  readonly name = "control_describe";
  readonly description =
    "Describe the policy-filtered dcp-1 control manifest. Optional filters: surface, prefix, tags, detail (compact|schema|full), manifestRev, policyRev.";
  readonly parameters = jsonSchema(
    {
      surface: { type: "string" },
      prefix: { type: "string" },
      tags: { type: "array", items: { type: "string" } },
      detail: { type: "string", enum: ["compact", "schema", "full"] },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1 },
      manifestRev: { type: "string" },
      policyRev: { type: "string" },
    }
  ) as any;

  constructor() {
    super(() => false);
  }

  /**
   * Calls `ControlService.describe` with the tool arguments on the `tool` channel.
   * @param {Record<string, any>} args - manifest selector arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized manifest or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.describe({ ...args, v: args.v ?? DCP_VERSION }, ctx) as unknown as Promise<Record<string, unknown>>
    );
  }
}

/**
 * @description Tool that runs a dcp-1 query on a control surface
 * @summary Declares approval when the queried entry requires it and invokes
 * `ControlService.query` on the `tool` channel.
 * @class ControlQueryTool
 * @category Control
 */
export class ControlQueryTool extends ControlBaseTool {
  readonly name = "control_query";
  readonly description =
    "Run a read-only dcp-1 query on a control surface. Requires surface and query, optional target, args, view/fields, cursor and limit.";
  readonly parameters = jsonSchema(
    {
      v: { type: "string" },
      surface: { type: "string" },
      query: { type: "string" },
      target: { type: "string" },
      args: { type: "object" },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1 },
      return: { type: "object" },
      approvalId: { type: "string" },
      id: { type: "string" },
      session: { type: "string" },
    },
    ["surface", "query"]
  ) as any;

  constructor() {
    super(queryApprovalCheck, (args, context) =>
      controlApprovalBinding(args, context, "query")
    );
  }

  /**
   * Runs `ControlService.query` for the tool arguments.
   * @param {Record<string, any>} args - query envelope arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized result or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.query(
        {
          ...withApprovalId(args, executionContext),
          v: args.v ?? DCP_VERSION,
          kind: "query",
        },
        { ...ctx, autoVersion: true }
      )
    );
  }
}

/**
 * @description Tool that executes a dcp-1 control operation
 * @summary Declares approval when the target op requires it; guarded ops
 * answer `APPROVAL_REQUIRED` unless an approval was satisfied on the host
 * approval surface.
 * @class ControlExecuteTool
 * @category Control
 */
export class ControlExecuteTool extends ControlBaseTool {
  readonly name = "control_execute";
  readonly description =
    "Execute a dcp-1 control operation. Requires surface and op, optional target, args, expect.rev, idem, return, timeoutMs; guarded ops require approval on the host approval surface.";
  readonly parameters = jsonSchema(
    {
      v: { type: "string" },
      surface: { type: "string" },
      op: { type: "string" },
      target: { type: "string" },
      args: { type: "object" },
      expect: { type: "object" },
      idem: { type: "string" },
      return: { type: "object" },
      timeoutMs: { type: "integer", minimum: 1 },
      approvalId: { type: "string" },
      id: { type: "string" },
      session: { type: "string" },
    },
    ["surface", "op"]
  ) as any;

  constructor() {
    super(executeApprovalCheck, (args, context) =>
      controlApprovalBinding(args, context, "op")
    );
  }

  /**
   * Runs `ControlService.execute` for the tool arguments.
   * @param {Record<string, any>} args - execute envelope arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized result or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.execute(
        {
          ...withApprovalId(args, executionContext),
          v: args.v ?? DCP_VERSION,
          kind: "execute",
        },
        { ...ctx, autoVersion: true }
      )
    );
  }
}

/**
 * @description Tool that runs ordered dcp-1 steps in a bounded batch
 * @summary Preflights step schemas, policy and approvals; a guarded step
 * returns `APPROVAL_REQUIRED` and stops the batch.
 * @class ControlBatchTool
 * @category Control
 */
export class ControlBatchTool extends ControlBaseTool {
  readonly name = "control_batch";
  readonly description =
    "Run ordered dcp-1 control steps in a bounded batch. Preflights every step's schema, policy and approval; a guarded step returns APPROVAL_REQUIRED and stops.";
  readonly parameters = jsonSchema(
    {
      v: { type: "string" },
      steps: { type: "array", items: { type: "object" } },
      atomic: { type: "boolean" },
      stopOnError: { type: "boolean" },
      id: { type: "string" },
      session: { type: "string" },
      timeoutMs: { type: "integer", minimum: 1 },
    },
    ["steps"]
  ) as any;

  constructor() {
    super(batchApprovalCheck, batchApprovalBinding);
  }

  /**
   * Runs `ControlService.batch` for the tool arguments.
   * @param {Record<string, any>} args - batch envelope arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized batch result or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.batch(
        { ...args, v: args.v ?? DCP_VERSION, kind: "batch" },
        { ...ctx, autoVersion: true }
      )
    );
  }
}

/**
 * @description Tool that creates a bounded, TTL-limited dcp-1 event subscription
 * @class ControlSubscribeTool
 * @category Control
 */
export class ControlSubscribeTool extends ControlBaseTool {
  readonly name = "control_subscribe";
  readonly description =
    "Create a bounded, TTL-limited dcp-1 event subscription. Optional surface, event/events, target, after cursor, ttlMs, bufferSize and limit.";
  readonly parameters = jsonSchema({
    v: { type: "string" },
    surface: { type: "string" },
    event: { type: "string" },
    events: { type: "array", items: { type: "string" } },
    target: { type: "string" },
    after: { type: "string" },
    cursor: { type: "string" },
    limit: { type: "integer", minimum: 1 },
    ttlMs: { type: "integer", minimum: 1 },
    bufferSize: { type: "integer", minimum: 1 },
    session: { type: "string" },
  }) as any;

  constructor() {
    super(() => false);
  }

  /**
   * Runs `ControlService.subscribe` for the tool arguments.
   * @param {Record<string, any>} args - subscribe envelope arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized subscription result or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.subscribe(
        { ...args, v: args.v ?? DCP_VERSION, kind: "subscribe" },
        { ...ctx, autoVersion: true }
      )
    );
  }
}

/**
 * @description Tool that waits for matching dcp-1 control events
 * @summary Bounded by `maxWaitMs` (120000) and the caller's abort signal.
 * @class ControlWaitTool
 * @category Control
 */
export class ControlWaitTool extends ControlBaseTool {
  readonly name = "control_wait";
  readonly description =
    "Wait for matching dcp-1 control events, bounded by maxWaitMs (120000). Optional surface, event/events, target, after, limit, timeoutMs.";
  readonly parameters = jsonSchema({
    v: { type: "string" },
    surface: { type: "string" },
    event: { type: "string" },
    events: { type: "array", items: { type: "string" } },
    target: { type: "string" },
    after: { type: "string" },
    cursor: { type: "string" },
    until: { type: "string" },
    limit: { type: "integer", minimum: 1 },
    timeoutMs: { type: "integer", minimum: 1 },
    session: { type: "string" },
  }) as any;

  constructor() {
    super(() => false);
  }

  /**
   * Runs `ControlService.wait` for the tool arguments.
   * @param {Record<string, any>} args - wait envelope arguments.
   * @param {ToolExecutionContext} executionContext - session id, abort signal and tool execution context.
   * @return {Promise<ToolOutput>} the serialized event page or control error.
   * @function execute
   */
  async execute(
    args: Record<string, any>,
    executionContext: ToolExecutionContext
  ): Promise<ToolOutput> {
    return invokeControl(executionContext, {}, (service, ctx) =>
      service.wait(
        { ...args, v: args.v ?? DCP_VERSION, kind: "wait" },
        { ...ctx, autoVersion: true }
      )
    );
  }
}

/**
 * @description Creates the full set of control meta-tools
 * @summary Returns fresh `control_describe`, `control_query`,
 * `control_execute`, `control_batch`, `control_subscribe`, and `control_wait`
 * tool instances for registration on a host tool registry.
 * @return {Array<ControlBaseTool>} the six control meta-tools.
 * @function createControlTools
 * @category Control
 */
export function createControlTools(): Array<ControlBaseTool> {
  return [
    new ControlDescribeTool(),
    new ControlQueryTool(),
    new ControlExecuteTool(),
    new ControlBatchTool(),
    new ControlSubscribeTool(),
    new ControlWaitTool(),
  ];
}
