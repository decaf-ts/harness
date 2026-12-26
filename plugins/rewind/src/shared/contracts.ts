import type { Context } from "@decaf-ts/core";

/**
 * @description Event dispatch modes the rewind plugin may use on the harness bus
 * @summary Mirrors the core `EventBus` vocabulary so the plugin can register a
 * handler with the same mode semantics as the host.
 * @typedef RewindDispatchMode
 * @category Plugins
 */
export type RewindDispatchMode =
  | "emit"
  | "parallel"
  | "serial"
  | "waterfall"
  | "bail";

/**
 * @description Minimal event bus surface the rewind plugin depends on
 * @summary Structural subset of the core `EventBus`; the plugin never imports
 * the server runtime, so the bundle receives this seam from the host.
 * @interface RewindEventBus
 * @category Plugins
 */
export interface RewindEventBus {
  register<C>(
    event: string,
    mode: RewindDispatchMode,
    handler: (payload: C, next: (value?: C) => C | Promise<C>) => unknown,
    ...args: any[]
  ): () => void;
  dispatch<C>(event: string, payload: C, ...args: any[]): Promise<C>;
}

/**
 * @description Durable session row the rewind plugin reads and updates
 * @summary Structural subset of the core `Session` model. Lineage fields are
 * optional because only forked children carry them.
 * @interface RewindSession
 * @category Plugins
 */
export interface RewindSession {
  sessionId: string;
  title: string;
  model: string;
  status: string;
  parentSessionId?: string;
  origin?: string;
  inheritedEventCount?: number;
  workspaceId?: string;
}

/**
 * @description Durable session event the rewind plugin inspects
 * @summary Structural subset of the core `SessionEvent` model.
 * @interface RewindSessionEvent
 * @category Plugins
 */
export interface RewindSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

/**
 * @description Input the rewind plugin passes to `forkBeforeMessage`
 * @summary Mirrors the core `ForkBeforeMessageInput`; the plugin pre-assigns a
 * deterministic `childSessionId` so a retried rewind reuses the existing child.
 * @interface RewindForkInput
 * @category Plugins
 */
export interface RewindForkInput {
  sourceSessionId: string;
  retractedUserMessageId: string;
  childSessionId?: string;
  title?: string;
  origin?: string;
  cancelSourceTurns?: boolean;
  /** True when a remote device asked for the rewind. */
  deviceOrigin?: boolean;
}

/**
 * @description Result of a session fork
 * @summary Mirrors the core `ForkSessionResult`, reduced to the fields the
 * rewind plugin records on the source event.
 * @interface RewindForkResult
 * @category Plugins
 */
export interface RewindForkResult {
  session: RewindSession;
  childSessionId: string;
  sourceSessionId: string;
  boundarySeq: number;
  inheritedEventCount: number;
  seedSeq: number;
  reused: boolean;
}

/**
 * @description Minimal session-log surface the rewind plugin depends on
 * @summary Structural subset of the core `SessionLogService`. The bundle
 * receives it from the host, so the plugin can rewind without importing the
 * server-only session log.
 * @interface RewindSessionLog
 * @category Plugins
 */
export interface RewindSessionLog {
  getSession(sessionId: string, ...args: any[]): Promise<RewindSession>;
  history(
    sessionId: string,
    ...args: any[]
  ): Promise<RewindSessionEvent[]>;
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: any[]
  ): Promise<RewindSessionEvent>;
  forkBeforeMessage(
    input: RewindForkInput,
    ...args: any[]
  ): Promise<RewindForkResult>;
  cancelRunningTurns(sessionId: string, reason?: unknown): number;
  updateSessionStatus(
    sessionId: string,
    status: "active" | "archived",
    ...args: any[]
  ): Promise<RewindSession>;
}

/**
 * @description Optional workspace-registry surface the rewind plugin uses
 * @summary When the host exposes `harness-workspace-registry`, the child is
 * attached to the workspace of the source and the source is archived there
 * too; absence of the service is a no-op, not an error.
 * @interface RewindWorkspaceRegistry
 * @category Plugins
 */
export interface RewindWorkspaceRegistry {
  attachSession(
    workspaceId: string,
    sessionId: string,
    ...args: any[]
  ): Promise<unknown>;
  archiveSession(sessionId: string, ...args: any[]): Promise<unknown>;
}

/**
 * @description Plain runtime route descriptor accepted by the host registry
 * @summary Structural subset of `PluginRouteDescriptor`. A `:param` or `*`
 * path segment is mounted as a dynamic matcher, and `request.params` carries
 * the decoded captures.
 * @interface RewindRouteDescriptor
 * @category Plugins
 */
export interface RewindRouteDescriptor {
  method?: string | readonly string[];
  path: string;
  description?: string;
  handler: (
    request: any,
    response: any,
    next: (error?: unknown) => void
  ) => void | Promise<void>;
}

/**
 * @description Bundle context the rewind plugin registers against
 * @summary Every registration is reversible through `effect`, so disabling the
 * plugin removes its route and leaves no placeholder.
 * @interface RewindBundleContext
 * @category Plugins
 */
export interface RewindBundleContext {
  readonly context: Context<any>;
  readonly bus: RewindEventBus;
  readonly sessions: RewindSessionLog;
  readonly plugin: {
    name: string;
    version: string;
    directory: string;
    manifest: Record<string, any>;
  };
  effect(disposer: () => void): void;
  registerRoute?(route: RewindRouteDescriptor): () => void;
}

/**
 * @description Harness plugin bundle contract the rewind package implements
 * @interface RewindHarnessBundle
 * @category Plugins
 */
export interface RewindHarnessBundle {
  readonly name: string;
  register(ctx: RewindBundleContext): void | Promise<void>;
}

/**
 * @description Body of `POST /sessions/:id/rewind`
 * @interface RewindRequest
 * @category Plugins
 */
export interface RewindRequest {
  retractedUserMessageId: string;
  /** True when a remote device asked for the rewind (set by the controller). */
  deviceOrigin?: boolean;
}

/**
 * @description Public response of `POST /sessions/:id/rewind`
 * @summary `newSessionId` is the forked child; `sourceArchived` is true when the
 * source was marked archived in the session log or the workspace registry.
 * @interface RewindResponse
 * @category Plugins
 */
export interface RewindResponse {
  newSessionId: string;
  sourceArchived: boolean;
}

/**
 * @description Internal result of a rewind, before the controller narrows it
 * @summary Adds the fork diagnostics the service records on `session/rewind`
 * but the HTTP response does not expose.
 * @interface RewindResult
 * @category Plugins
 */
export interface RewindResult extends RewindResponse {
  reused: boolean;
  boundarySeq: number;
  inheritedEventCount: number;
}

/**
 * @description Payload of the `session/rewind` event appended to the source
 * @summary Records the child, the retracted message, the inclusive boundary,
 * and the archive outcome so a retried rewind can replay the same result.
 * @interface RewindRecordPayload
 * @category Plugins
 */
export interface RewindRecordPayload {
  newSessionId: string;
  retractedUserMessageId: string;
  boundarySeq: number;
  inheritedEventCount: number;
  origin: "rewind";
  archived: boolean;
}
