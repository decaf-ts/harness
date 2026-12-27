import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { WorkflowEnvironment } from "../../shared/config";
import { withWorkflowContext } from "../../shared/context";
import type { WorkflowEventBus, WorkflowToolRegistry } from "../../shared/contracts";
import { WorkflowError } from "../../shared/errors";

/**
 * @description Bail-channel event dispatched before a tool body runs
 * @const WORKFLOW_TOOL_PRE_EXECUTE_EVENT
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const WORKFLOW_TOOL_PRE_EXECUTE_EVENT = "tools/pre-execute";

/** Bail channel that says why a call was not offered to its turn. */
export const WORKFLOW_TOOL_NOT_OFFERED_EVENT = "tools/not-offered";

/**
 * @description Tools treated as write-capable by default
 * @summary Denied for read-only sessions. The harness `fs_write` and `shell`
 * built-ins mutate the workspace; the list is extended by
 * `WORKFLOW__READONLY__WRITE_TOOLS`.
 * @const DEFAULT_READONLY_WRITE_TOOLS
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const DEFAULT_READONLY_WRITE_TOOLS = ["fs_write", "shell"] as const;

interface PreExecutePayload {
  call?: { name?: string };
  tool?: { name?: string };
  sessionId?: string;
  decision?: { kind: "allow" | "deny"; reason?: string; code?: string };
}

/**
 * @description Session-scoped read-only posture
 * @summary Ports the upstream `readonly` preset's real sandbox enforcement.
 * `markReadonly` records a session; the installed `tools/pre-execute` bail
 * handler denies every write-capable tool for that session with
 * `READONLY_MODE`, and {@link restrictedToolNames} narrows the tool schema a
 * read-only child is offered so the model never sees a write tool. Delegation
 * itself is excluded from the restricted set, so a read-only child cannot
 * spawn a writable grandchild.
 * @class WorkflowReadonlyService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 */
@service("harness-workflow-readonly")
export class WorkflowReadonlyService extends Service {
  @service("harness-event-bus")
  protected bus!: WorkflowEventBus;

  @service("harness-tools")
  protected tools!: WorkflowToolRegistry;

  private readonly sessions = new Set<string>();
  private disposer?: () => void;

  constructor() {
    super();
  }

  /**
   * @description Install the read-only guard on the tool pipeline
   * @summary Registers the bail handler and returns a disposer. The caller
   * must reinstall the registry guard afterwards (the bundle calls
   * `tools.configure`) so this handler runs before the approval guard's
   * allow decision.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer.
   * @category Plugins
   */
  install(...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withWorkflowContext(args), this.install);
    if (this.disposer) return this.disposer;
    const guard = (payload: PreExecutePayload) => this.guard(payload);
    // The same answer for a call the narrowed list of the child already refuses.
    const disposers = [
      WORKFLOW_TOOL_PRE_EXECUTE_EVENT,
      WORKFLOW_TOOL_NOT_OFFERED_EVENT,
    ].map((event) =>
      this.bus.register<PreExecutePayload>(event, "bail", guard)
    );
    this.disposer = () => disposers.forEach((dispose) => dispose());
    log.info("Installed the workflow read-only tool guard");
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.disposer?.();
      this.disposer = undefined;
    };
  }

  /**
   * @description Mark a session as read-only
   * @param {string} sessionId - the durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @category Plugins
   */
  markReadonly(sessionId: string, ...args: MaybeContextualArg<any>): void {
    const { log } = this.logCtx(withWorkflowContext(args), this.markReadonly);
    if (!sessionId) {
      throw new WorkflowError("A read-only session requires an id");
    }
    this.sessions.add(sessionId);
    log.info(`Session "${sessionId}" is now read-only`);
  }

  /**
   * @description Clear a session's read-only posture
   * @param {string} sessionId - the durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {boolean} true when the session was read-only.
   * @category Plugins
   */
  clearReadonly(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): boolean {
    const { log } = this.logCtx(withWorkflowContext(args), this.clearReadonly);
    const removed = this.sessions.delete(sessionId);
    if (removed) log.info(`Session "${sessionId}" is no longer read-only`);
    return removed;
  }

  /**
   * @description Whether a session is read-only
   * @param {string} sessionId - the durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {boolean} true when the session is read-only.
   * @category Plugins
   */
  isReadonly(sessionId?: string, ...args: MaybeContextualArg<any>): boolean {
    const { log } = this.logCtx(withWorkflowContext(args), this.isReadonly);
    const readonly = !!sessionId && this.sessions.has(sessionId);
    log.debug("Checked the workflow read-only posture", {
      sessionId,
      readonly,
    });
    return readonly;
  }

  /**
   * @description List the tool names offered to a restricted child
   * @summary Removes the write-capable tools and every `pstack_*` delegation
   * tool from the currently registered set. An empty base list means the caller
   * did not narrow the schema.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Array<string>} the allowed tool names.
   * @category Plugins
   */
  restrictedToolNames(...args: MaybeContextualArg<any>): string[] {
    const { log } = this.logCtx(
      withWorkflowContext(args),
      this.restrictedToolNames
    );
    const denied = this.writeTools();
    const names = this.tools
      .list(...args)
      .map((entry) => entry.name)
      .filter(
        (name) => !denied.has(name) && !name.startsWith("pstack_")
      );
    log.debug(`Restricted child toolset holds ${names.length} tool(s)`);
    return names;
  }

  /**
   * @description Whether one tool name is write-capable
   * @param {string} name - the tool name.
   * @return {boolean} true when the tool mutates the workspace or delegates.
   * @category Plugins
   */
  isWriteTool(name: string): boolean {
    return this.writeTools().has(this.canonicalName(name));
  }

  /** Resolve a configured or called name through registered tool aliases. */
  private canonicalName(name: string): string {
    try {
      return this.tools?.get(name)?.name ?? name;
    } catch {
      return name;
    }
  }

  private writeTools(): Set<string> {
    const configured = WorkflowEnvironment.workflow.readonly.writeTools;
    const extra =
      typeof configured === "string"
        ? configured
            .split(",")
            .map((name) => name.trim())
            .filter(Boolean)
        : [];
    return new Set(
      [...DEFAULT_READONLY_WRITE_TOOLS, ...extra].map((name) =>
        this.canonicalName(name)
      )
    );
  }

  private guard(payload: PreExecutePayload): PreExecutePayload | undefined {
    const sessionId = payload.sessionId;
    if (!sessionId || !this.sessions.has(sessionId)) return undefined;
    const name = payload.call?.name ?? payload.tool?.name ?? "";
    if (!this.isWriteTool(name) && !name.startsWith("pstack_")) {
      return undefined;
    }
    return {
      ...payload,
      decision: {
        kind: "deny",
        reason: `session "${sessionId}" is read-only; tool "${name}" is not available`,
        code: "READONLY_MODE",
      },
    };
  }
}
