/**
 * @module harness-webhook/shared/contracts
 * @description Wire contracts of the webhook plugin shared by the backend and
 * the Webhooks settings section.
 */

/** Persisted webhook plugin configuration. The secret value is never stored. */
export interface WebhookSettings {
  /** Master switch: while false the ingress answers 404. */
  enabled: boolean;
  /** Configured adapter instance id carried to rules. */
  source: string;
  /** Exact route path: `/webhooks/github/<segment>`. */
  path: string;
  /** Name of the server environment variable holding the shared secret. */
  secretEnv: string;
  /** Raw body ceiling in bytes (1 024-26 214 400). */
  maxBodyBytes: number;
}

/** Response body of `GET /webhooks/settings`. */
export interface WebhookSettingsResponse {
  readonly settings: WebhookSettings;
  /** Ids of the rules currently registered with the runtime, read-only. */
  readonly rules: string[];
}

/** One parsed GitHub delivery after signature verification. */
export interface GitHubWebhookEvent {
  /** Raw `X-GitHub-Event` name such as `pull_request`. */
  readonly name: string;
  /** Signed JSON object parsed from the request body. */
  readonly payload: Record<string, unknown>;
}

/** One authenticated and parsed provider delivery. */
export interface VerifiedWebhookDelivery<K extends string = string> {
  /** Provider family, `github`. */
  readonly kind: K;
  /** Configured adapter instance id. */
  readonly source: string;
  /** Provider delivery id from `X-GitHub-Delivery`. */
  readonly deliveryId: string;
  /** Provider-normalized JSON. */
  readonly event: GitHubWebhookEvent;
  /** Host receipt time in Unix epoch milliseconds. */
  readonly receivedAt: number;
}

/** Explicit model route for a webhook-created session. */
export interface WebhookModelSelection {
  readonly provider: string;
  readonly model: string;
  readonly maxTokens?: number;
}

/** The sole runtime action: create and prompt one root session. */
export interface WebhookSessionRequest {
  /** Existing local directory resolved or created as a workspace. */
  readonly workspacePath: string;
  /** Explicit session title. */
  readonly title: string;
  /** Non-empty initial text prompt. */
  readonly prompt: string;
  /** Agent preset name validated before the session is created. */
  readonly agentPreset: string;
  /** Permission preset name validated before the session is created. */
  readonly permissionPreset: string;
  /** Optional explicit model route. */
  readonly model?: WebhookModelSelection;
}

/** Trusted code that optionally creates one session for a delivery. */
export interface WebhookRule<K extends string = string> {
  /** Globally unique diagnostic identity. */
  readonly id: string;
  /** Provider kind this rule receives. */
  readonly kind: K;
  /**
   * Run trusted code and optionally request one session.
   * @param {Readonly<VerifiedWebhookDelivery<K>>} delivery - authenticated delivery.
   * @param {AbortSignal} signal - aborts when this registration unloads.
   * @return {WebhookSessionRequest | null | Promise<WebhookSessionRequest | null>} session request or null.
   */
  run(
    delivery: Readonly<VerifiedWebhookDelivery<K>>,
    signal: AbortSignal
  ): WebhookSessionRequest | null | Promise<WebhookSessionRequest | null>;
}

/** Plugin status subset read by the settings section. */
export interface WebhookPluginStatus {
  readonly name?: string;
  readonly id?: string;
  readonly enabled: boolean;
  readonly config?: Record<string, unknown>;
}

/** Transport the Webhooks settings section uses to reach the server. */
export interface WebhookSettingsTransport {
  /** Read the effective settings and registered rule ids. */
  settings(): Promise<WebhookSettingsResponse>;
  /** Save the plugin configuration through the config route. */
  saveConfig(config: WebhookSettings): Promise<WebhookPluginStatus>;
  /** Enable the webhook plugin (used when the toggle turns it on while off). */
  enablePlugin(): Promise<WebhookPluginStatus>;
  /** Read the webhook plugin status, including its saved configuration. */
  pluginStatus(): Promise<WebhookPluginStatus | undefined>;
}
