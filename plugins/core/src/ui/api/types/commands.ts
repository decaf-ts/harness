/**
 * @description Plugin-contributed slash command descriptor.
 * @summary Returned by `GET /commands`. Metadata is joined from the live
 * contribution catalogue, so a disabled plugin's command is absent.
 * @interface CommandDescriptor
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDescriptor {
  id: string;
  pluginId?: string;
  label: string;
  title: string;
  description?: string;
  category?: string;
  icon?: string;
  shortcut?: string;
  handler?: string;
  enabled: boolean;
  available: boolean;
}

/**
 * @description Request to dispatch a plugin slash command.
 * @interface CommandDispatchRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDispatchRequest {
  sessionId?: string;
  taskId?: string;
  args?: string;
  timeoutMs?: number;
}

/**
 * @description Successful plugin command dispatch result.
 * @summary `result` is the handler's redacted return value.
 * @interface CommandDispatchResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CommandDispatchResult {
  commandId: string;
  pluginId?: string;
  result: unknown;
  durationMs: number;
  sessionId?: string;
}
