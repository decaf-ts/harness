import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import type { CliMcpServerRecord } from "./models/CliMcpServer";
import type { CliProvider } from "./models/CliProvider";
import type { CliVariableRecord } from "./models/CliVariable";

/**
 * @description What is known of an installed CLI and its login
 * @summary A field that is absent is not known. `stale` marks a last known answer, and `reason` says
 * why the CLI did not give a new one.
 * @interface CliStatus
 * @category Providers
 */
export interface CliStatus {
  installed: boolean;
  version?: string;
  signedIn?: boolean;
  account?: string;
  organization?: string;
  plan?: string;
  stale?: boolean;
  /**
   * With `stale`: `renewal`, the login expired and only a conversation may start the CLI, which
   * renews it; `unanswered`, the CLI was asked and did not tell.
   */
  reason?: "renewal" | "unanswered";
  /** Command that signs in, to run in a terminal. */
  signInCommand?: string;
}

/**
 * @description One CLI in the list
 * @interface CliSummary
 * @category Providers
 */
export interface CliSummary extends Omit<CliStatus, "organization"> {
  id: string;
  label: string;
  signedIn: boolean;
  /** Whether its models are offered. */
  on: boolean;
}

/**
 * @description One CLI with its configuration, state and models
 * @summary The value of a secret variable is never in it.
 * @interface CliView
 * @category Providers
 */
export interface CliView
  extends CliSummary,
    Pick<CliProvider, "command" | "way" | "isolated" | "timeLimit" | "profile"> {
  mcpServers: CliMcpServerRecord[];
  environment: CliVariableRecord[];
  models: ProviderModelRecord[];
}

/**
 * @description The fields of a CLI to change
 * @summary A field that is absent stays as it is. A list replaces the stored one, except `models`:
 * it gives the order and the switches of the stored ones, and cannot add or remove one.
 * @interface CliUpdateRequest
 * @category Providers
 */
export interface CliUpdateRequest
  extends Partial<Pick<CliProvider, "on" | "command" | "way" | "isolated" | "timeLimit">> {
  mcpServers?: Array<Omit<CliMcpServerRecord, "enabled"> & { enabled?: boolean }>;
  environment?: Array<Omit<CliVariableRecord, "secret"> & { secret?: boolean }>;
  models?: Array<{ id: string; enabled?: boolean }>;
}

/**
 * @description One window of the quota of a plan
 * @summary Same shape as the windows of a usage account.
 * @interface CliUsageWindow
 * @category Providers
 */
export interface CliUsageWindow {
  /** `5h` or `week`. */
  kind: string;
  /** Name of the model, for a window of one model. */
  model?: string;
  usedPercent: number;
  remainingPercent: number;
  resetsAt: string | null;
}

/**
 * @description The quota of the plan of a login
 * @interface CliUsage
 * @category Providers
 */
export interface CliUsage {
  status: "ok" | "unsupported" | "unauthorized" | "unavailable";
  plan?: string;
  windows: CliUsageWindow[];
  /** When the CLI answered, in epoch milliseconds. */
  fetchedAt?: number;
  /** Whether it is a last known answer. */
  stale: boolean;
}

/**
 * @description One profile in the list
 * @interface CliProfileView
 * @category Providers
 */
export interface CliProfileView
  extends Pick<CliStatus, "account" | "plan" | "stale" | "reason" | "signInCommand"> {
  id: string;
  name: string;
  signedIn: boolean;
  isDefault: boolean;
  /** Whether its login is the one of another profile, which makes it unusable. */
  repeated?: boolean;
}

/**
 * @description The fields of a profile to change
 * @summary `token` is a login token given by the user. It goes to the encrypted store.
 * @interface CliProfileUpdateRequest
 * @category Providers
 */
export interface CliProfileUpdateRequest {
  name?: string;
  isDefault?: boolean;
  token?: string;
}
