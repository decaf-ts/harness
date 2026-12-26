import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import type { GenuiSessionApi, GenuiSessionLog } from "../../shared/contracts";
import { GenuiDisabledError, GenuiError, GenuiValidationError } from "../../shared/errors";

function withGenuiContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

const log = Logging.for("HarnessGenuiActions");

/**
 * @description Durable event type for one rendered-component interaction
 * @const GENUI_ACTION_EVENT
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ACTION_EVENT = "genui/action";

/**
 * @description Provenance recorded on every action the relay accepts
 * @const GENUI_ACTION_SOURCE
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ACTION_SOURCE = "plugin:@decaf-ts/harness-genui";

/**
 * @description Hard cap on one action payload, in bytes
 * @summary Matches the renderer's node/string budgets: an action carries field
 * values, not a transcript.
 * @const GENUI_ACTION_MAX_BYTES
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ACTION_MAX_BYTES = 16 * 1024;

/**
 * @description Hard cap on the action name length
 * @const GENUI_ACTION_NAME_MAX
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ACTION_NAME_MAX = 128;

/**
 * @description Hard cap on the optional spec/block id lengths
 * @summary Bounds renderer-supplied identifiers persisted into the durable
 * action event, symmetric with {@link GENUI_ACTION_NAME_MAX}.
 * @const GENUI_ACTION_ID_MAX
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ACTION_ID_MAX = 200;

/**
 * @description Input accepted by the GenUI action relay
 * @interface GenuiActionInput
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiActionInput {
  /** Durable session the rendered component belongs to. */
  sessionId?: string;
  /** Model-facing action name (for example `submit`). */
  name?: string;
  /** JSON-serializable action payload. */
  payload?: unknown;
  /** Stable id of the rendered spec, when the renderer supplies one. */
  specId?: string;
  /** Stable id of the rendered block, when the renderer supplies one. */
  blockId?: string;
}

/**
 * @description Receipt returned by {@link GenuiActionService.relay}
 * @interface GenuiActionReceipt
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiActionReceipt {
  accepted: true;
  sessionId: string;
  name: string;
  queuedAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @description Relays rendered-component interactions to the model
 * @summary Registered as `harness-genui-actions`. The relay is the single
 * server-side action seam: it validates the request, checks that the session
 * exists, appends a durable `genui/action` event carrying the plugin
 * provenance, and enqueues the same `[genui-action]` text the composer sends.
 * Clicking a model-authored button therefore adds no privilege beyond the
 * model's existing input channel, and the transcript shows what a click sent.
 * @class GenuiActionService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { GenuiActionService } from "@decaf-ts/harness-genui";
 *
 * const actions = Service.get<GenuiActionService>("harness-genui-actions");
 * await actions.relay({ sessionId: "s-1", name: "submit", payload: { id: 3 } });
 * ```
 */
@service("harness-genui-actions")
export class GenuiActionService extends Service {
  private enabled = true;

  constructor() {
    super();
  }

  /**
   * @description Enable or disable the action relay
   * @param {boolean} enabled - whether actions are accepted.
   * @return {void}
   */
  configure(enabled: boolean, ...args: MaybeContextualArg<any>): void {
    const { log: ctxLog } = this.logCtx(
      withGenuiContext(args),
      this.configure
    );
    this.enabled = enabled;
    ctxLog.debug(`GenUI action relay ${enabled ? "enabled" : "disabled"}`);
  }

  /**
   * @description Validate and relay one rendered-component action
   * @param {GenuiActionInput} input - session, action name, and payload.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GenuiActionReceipt>} the enqueue receipt.
   * @throws {GenuiDisabledError} when the action loop is disabled.
   * @throws {GenuiValidationError} when the request is malformed or too large.
   * @throws {GenuiError} when the session does not exist or cannot be written.
   */
  async relay(
    input: GenuiActionInput,
    ...args: MaybeContextualArg<any>
  ): Promise<GenuiActionReceipt> {
    const { log: ctxLog } = (await this.logCtx(args, "relay", true)).for(
      this.relay
    );
    if (!this.enabled) {
      throw new GenuiDisabledError("GenUI actions are disabled");
    }
    if (!isRecord(input)) {
      throw new GenuiValidationError("A genui action requires an object body");
    }
    const sessionId = input.sessionId;
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new GenuiValidationError("A genui action requires a sessionId");
    }
    const name = input.name;
    if (
      typeof name !== "string" ||
      name.trim().length === 0 ||
      name.length > GENUI_ACTION_NAME_MAX
    ) {
      throw new GenuiValidationError(
        "A genui action requires a non-empty name of at most 128 characters"
      );
    }
    if (input.payload !== undefined && !isRecord(input.payload) && !Array.isArray(input.payload)) {
      throw new GenuiValidationError(
        "A genui action payload must be a JSON object or array"
      );
    }
    for (const field of ["specId", "blockId"] as const) {
      const value = input[field];
      if (
        value !== undefined &&
        (typeof value !== "string" || value.length > GENUI_ACTION_ID_MAX)
      ) {
        throw new GenuiValidationError(
          `A genui action ${field} must be a string of at most ${GENUI_ACTION_ID_MAX} characters`
        );
      }
    }
    let serialized: string;
    try {
      serialized = JSON.stringify(input.payload ?? {});
    } catch (error: unknown) {
      throw new GenuiValidationError(
        error instanceof Error
          ? `The genui action payload is not JSON-serializable: ${error.message}`
          : "The genui action payload is not JSON-serializable"
      );
    }
    if (Buffer.byteLength(serialized, "utf8") > GENUI_ACTION_MAX_BYTES) {
      throw new GenuiValidationError("The genui action payload is too large");
    }

    const sessions = Service.get<any>("harness-sessions") as GenuiSessionLog;
    const api = Service.get<any>("harness-session-api") as GenuiSessionApi;
    if (!sessions || !api) {
      throw new GenuiError(
        "The harness session services are unavailable",
        "GenuiActionError"
      );
    }
    try {
      await sessions.getSession(sessionId, ...args);
    } catch (error: unknown) {
      throw new GenuiError(
        error,
        "GenuiActionError",
        404
      );
    }
    const guarded = sessions as GenuiSessionLog & {
      assertDeviceMayWrite?(id: string, device?: boolean): Promise<void>;
    };
    if (typeof guarded.assertDeviceMayWrite === "function") {
      await guarded.assertDeviceMayWrite(sessionId);
    }

    const action = {
      sessionId,
      name: name.trim(),
      payload: input.payload ?? {},
      specId: typeof input.specId === "string" ? input.specId : undefined,
      blockId: typeof input.blockId === "string" ? input.blockId : undefined,
      source: GENUI_ACTION_SOURCE,
    };
    await sessions.append(sessionId, GENUI_ACTION_EVENT, action, ...args);
    const message = `[genui-action] ${action.name}\n${JSON.stringify(
      action.payload,
      null,
      2
    )}`;
    const receipt = await api.sendMessage(sessionId, message, ...args);
    ctxLog.info(`Relayed genui action "${action.name}"`, { sessionId });
    return {
      accepted: true,
      sessionId,
      name: action.name,
      queuedAt:
        isRecord(receipt) && typeof receipt.queuedAt === "number"
          ? receipt.queuedAt
          : Date.now(),
    };
  }
}

void log;
