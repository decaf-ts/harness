/**
 * @module harness-providers/cli/ui/transport/cli.client
 * @description HTTP client of the CLIs of this computer.
 */
import type { ProvidersClientOptions } from "../../../ui/transport/providers.client";
import { requestJson } from "../../../ui/transport/request";
import type {
  CliProfileUpdateRequest,
  CliProfileView,
  CliSummary,
  CliUpdateRequest,
  CliUsage,
  CliView,
} from "../../shared/contracts";
import type { CliTransport } from "./cli.transport";

/**
 * @description Fetch implementation of {@link CliTransport}
 * @class CliClient
 * @implements CliTransport
 * @category Providers
 */
export class CliClient implements CliTransport {
  private readonly baseUrl: string;

  /**
   * @param {string} baseUrl - Harness API base URL.
   * @param {ProvidersClientOptions} [options] - token and fetch overrides.
   */
  constructor(
    baseUrl: string,
    private readonly options: ProvidersClientOptions = {}
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  list(): Promise<CliSummary[]> {
    return this.request("GET", "/cli");
  }

  get(id: string): Promise<CliView> {
    return this.request("GET", this.path(id));
  }

  update(id: string, body: CliUpdateRequest): Promise<CliView> {
    return this.request("PUT", this.path(id), body);
  }

  fetchModels(id: string): Promise<CliView> {
    return this.request("POST", `${this.path(id)}/models`);
  }

  usage(id: string, refresh?: boolean): Promise<CliUsage> {
    return this.request("GET", `${this.path(id)}/usage${refresh ? "?refresh=1" : ""}`);
  }

  profiles(id: string): Promise<CliProfileView[]> {
    return this.request("GET", `${this.path(id)}/profiles`);
  }

  createProfile(id: string, name: string): Promise<CliProfileView> {
    return this.request("POST", `${this.path(id)}/profiles`, { name });
  }

  updateProfile(id: string, profile: string, body: CliProfileUpdateRequest): Promise<CliProfileView> {
    return this.request("PUT", `${this.path(id)}/profiles/${encodeURIComponent(profile)}`, body);
  }

  removeProfile(id: string, profile: string): Promise<unknown> {
    return this.request("DELETE", `${this.path(id)}/profiles/${encodeURIComponent(profile)}`);
  }

  private path(id: string): string {
    return `/cli/${encodeURIComponent(id)}`;
  }

  private request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return requestJson<T>(this.baseUrl, this.options, method, path, body);
  }
}
