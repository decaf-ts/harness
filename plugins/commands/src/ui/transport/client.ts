/**
 * @module harness-commands/ui/transport/client
 * @description HTTP client of the custom commands plugin.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  CustomCommandCreate,
  CustomCommandDetail,
  CustomCommandError,
  CustomCommandExpansion,
  CustomCommandHarnessScan,
  CustomCommandImportMode,
  CustomCommandImportResult,
  CustomCommandList,
  CustomCommandProject,
  CustomCommandResult,
  CustomCommandScope,
  CustomCommandSource,
  CustomCommandUpdate,
} from "../../shared/types.js";

/**
 * @description A custom command request the server refused
 * @class CustomCommandsRequestError
 * @category Harness UI
 */
export class CustomCommandsRequestError extends HarnessError {
  constructor(readonly detail: CustomCommandError) {
    super(
      `Custom command request failed: ${detail.code}`,
      "CustomCommandsRequestError",
      400
    );
  }
}

/**
 * @description HTTP client of the `/custom-commands` routes
 * @summary Used by the Settings > Commands screen and by the chat, which expands a typed line.
 * @class CustomCommandsClient
 * @category Harness UI
 */
export class CustomCommandsClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string | null | undefined
  ) {}

  list(
    scope: CustomCommandScope,
    project?: string
  ): Promise<CustomCommandList> {
    return this.request("GET", this.query("", { scope, project }));
  }

  projects(): Promise<CustomCommandProject[]> {
    return this.request("GET", "/projects");
  }

  get(id: string): Promise<CustomCommandDetail> {
    return this.request("GET", this.query("/file", { id }));
  }

  source(id: string): Promise<CustomCommandSource> {
    return this.request("GET", this.query("/source", { id }));
  }

  create(input: CustomCommandCreate): Promise<{ id: string }> {
    return this.request("POST", "", input);
  }

  update(input: CustomCommandUpdate): Promise<void> {
    return this.request("PUT", "", input);
  }

  delete(id: string): Promise<void> {
    return this.request("DELETE", this.query("", { id }));
  }

  toggle(input: { id: string; enabled: boolean }): Promise<void> {
    return this.request("POST", "/toggle", input);
  }

  scan(): Promise<CustomCommandHarnessScan[]> {
    return this.request("POST", "/import/scan", {});
  }

  import(input: {
    paths: string[];
    mode: CustomCommandImportMode;
  }): Promise<CustomCommandImportResult[]> {
    return this.request("POST", "/import/run", input);
  }

  expand(
    sessionId: string,
    line: string,
    commandId?: string
  ): Promise<CustomCommandExpansion> {
    return this.request("POST", "/expand", { sessionId, line, commandId });
  }

  private query(
    path: string,
    params: Record<string, string | undefined>
  ): string {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) search.set(key, value);
    }
    return `${path}?${search.toString()}`;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const response = await fetch(
      `${this.baseUrl.replace(/\/$/, "")}/custom-commands${path}`,
      {
        method,
        headers: {
          ...(body === undefined
            ? {}
            : { "Content-Type": "application/json" }),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    if (!response.ok) {
      throw new CustomCommandsRequestError({
        code: "operationFailed",
        params: { status: response.status },
      });
    }
    const result = (await response.json()) as CustomCommandResult<T>;
    if (!result.ok) throw new CustomCommandsRequestError(result.error);
    return result.value;
  }
}
