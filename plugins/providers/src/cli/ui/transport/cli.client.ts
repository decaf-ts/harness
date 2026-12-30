/**
 * @module harness-providers/cli/ui/transport/cli.client
 * @description HTTP client of the CLIs of this computer.
 */
import { READ_ITEM } from "@decaf-ts/harness/shared";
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
    const load = (): Promise<CliSummary[]> => this.request("GET", "/cli");
    return this.options.reads ? this.options.reads.read(READ_ITEM.Cli, "/cli", load) : load();
  }

  get(id: string): Promise<CliView> {
    const key = this.path(id);
    const load = (): Promise<CliView> => this.request("GET", key);
    return this.options.reads ? this.options.reads.read(READ_ITEM.Cli, key, load) : load();
  }

  async update(id: string, body: CliUpdateRequest): Promise<CliView> {
    try {
      return await this.request("PUT", this.path(id), body);
    } finally {
      this.options.reads?.drop(READ_ITEM.Cli);
    }
  }

  async fetchModels(id: string): Promise<CliView> {
    try {
      return await this.request("POST", `${this.path(id)}/models`);
    } finally {
      this.options.reads?.drop(READ_ITEM.Cli);
    }
  }

  usage(id: string, refresh?: boolean): Promise<CliUsage> {
    return this.request("GET", `${this.path(id)}/usage${refresh ? "?refresh=1" : ""}`);
  }

  profiles(id: string): Promise<CliProfileView[]> {
    return this.request("GET", `${this.path(id)}/profiles`);
  }

  async createProfile(id: string, name: string): Promise<CliProfileView> {
    try {
      return await this.request("POST", `${this.path(id)}/profiles`, { name });
    } finally {
      this.options.reads?.drop(READ_ITEM.Cli);
    }
  }

  async updateProfile(id: string, profile: string, body: CliProfileUpdateRequest): Promise<CliProfileView> {
    try {
      return await this.request("PUT", `${this.path(id)}/profiles/${encodeURIComponent(profile)}`, body);
    } finally {
      this.options.reads?.drop(READ_ITEM.Cli);
    }
  }

  async removeProfile(id: string, profile: string): Promise<unknown> {
    try {
      return await this.request("DELETE", `${this.path(id)}/profiles/${encodeURIComponent(profile)}`);
    } finally {
      this.options.reads?.drop(READ_ITEM.Cli);
    }
  }

  private path(id: string): string {
    return `/cli/${encodeURIComponent(id)}`;
  }

  private request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return requestJson<T>(this.baseUrl, this.options, method, path, body);
  }
}
