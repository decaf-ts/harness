/**
 * @module harness-providers/cli/ui/transport/cli.transport
 * @description How the tab of the CLIs reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import type {
  CliProfileUpdateRequest,
  CliProfileView,
  CliSummary,
  CliUpdateRequest,
  CliUsage,
  CliView,
} from "../../shared/contracts";
import { CliClient } from "./cli.client";

/**
 * @description Requests of the CLIs of this computer
 * @interface CliTransport
 * @category Providers
 */
export interface CliTransport {
  /** The CLIs the harness knows. */
  list(): Promise<CliSummary[]>;
  /** One CLI with its settings, state and models. */
  get(id: string): Promise<CliView>;
  update(id: string, body: CliUpdateRequest): Promise<CliView>;
  /** Asks the CLI for its models again. */
  fetchModels(id: string): Promise<CliView>;
  /** The quota of the default profile; `refresh` asks the CLI again. */
  usage(id: string, refresh?: boolean): Promise<CliUsage>;
  profiles(id: string): Promise<CliProfileView[]>;
  createProfile(id: string, name: string): Promise<CliProfileView>;
  updateProfile(id: string, profile: string, body: CliProfileUpdateRequest): Promise<CliProfileView>;
  removeProfile(id: string, profile: string): Promise<unknown>;
}

/**
 * @description The transport of the CLIs
 * @summary `CliClient` on the address and the token the application already gives to the harness
 * components; provide another one to replace it.
 * @const CLI_TRANSPORT
 */
export const CLI_TRANSPORT = new InjectionToken<CliTransport>("CLI_TRANSPORT", {
  providedIn: "root",
  factory: () =>
    new CliClient(inject(HARNESS_UI_API_BASE), {
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
      reads: inject(HARNESS_READS),
    }),
});
