/**
 * @module harness-prompt-studio/ui/transport/client
 * @description HTTP client of the Prompt Studio plugin.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import type {
  PromptStudioCompletionPage,
  PromptStudioCompletionView,
  PromptStudioDatasetSummary,
  PromptStudioModelInfo,
  PromptStudioPromptPatch,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioVariablePair,
} from "../../shared/contracts.js";

/**
 * @description A Prompt Studio request the server refused
 * @summary Carries the HTTP status, so the screen can tell a stale revision (`409`)
 * or an invalid parameter (`422`) from any other failure.
 * @class PromptStudioRequestError
 * @category Harness UI
 */
export class PromptStudioRequestError extends HarnessError {
  constructor(
    readonly status: number,
    readonly detail: string
  ) {
    super(detail || `Prompt Studio request failed (${status})`, "PromptStudioRequestError", status);
  }
}

/**
 * @description HTTP client of the `/prompt-studio` routes and the project list
 * @class PromptStudioClient
 * @category Harness UI
 */
export class PromptStudioClient {
  private readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly token: string | null | undefined
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  projects(): Promise<ProjectView[]> {
    return this.request("GET", "/projects");
  }

  listPrompts(projectId: string): Promise<PromptStudioPromptSummary[]> {
    return this.request(
      "GET",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/prompts`
    );
  }

  createPrompt(projectId: string, name?: string): Promise<PromptStudioPromptView> {
    return this.request(
      "POST",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/prompts`,
      name !== undefined ? { name } : {}
    );
  }

  listDatasets(projectId: string): Promise<PromptStudioDatasetSummary[]> {
    return this.request(
      "GET",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/datasets`
    );
  }

  getProjectVariables(projectId: string): Promise<PromptStudioVariablePair[]> {
    return this.request(
      "GET",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/variables`
    );
  }

  putProjectVariables(
    projectId: string,
    variables: PromptStudioVariablePair[]
  ): Promise<PromptStudioVariablePair[]> {
    return this.request(
      "PUT",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/variables`,
      { variables }
    );
  }

  updateProject(id: string, body: { name?: string }): Promise<ProjectView> {
    return this.request("PATCH", `/projects/${encodeURIComponent(id)}`, body);
  }

  getPrompt(id: string): Promise<PromptStudioPromptView> {
    return this.request("GET", `/prompt-studio/prompts/${encodeURIComponent(id)}`);
  }

  /**
   * Saves a prompt. With `keepalive` the request survives the page unloading (leaving the editor
   * on reload or close sends the pending draft this way).
   */
  patchPrompt(
    id: string,
    patch: PromptStudioPromptPatch,
    options: { keepalive?: boolean } = {}
  ): Promise<PromptStudioPromptView> {
    return this.request(
      "PATCH",
      `/prompt-studio/prompts/${encodeURIComponent(id)}`,
      patch,
      options
    );
  }

  duplicatePrompt(id: string): Promise<PromptStudioPromptView> {
    return this.request("POST", `/prompt-studio/prompts/${encodeURIComponent(id)}/duplicate`);
  }

  async deletePrompt(id: string): Promise<void> {
    await this.request("DELETE", `/prompt-studio/prompts/${encodeURIComponent(id)}`);
  }

  generate(promptId: string): Promise<PromptStudioCompletionView> {
    return this.request(
      "POST",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/completions`
    );
  }

  listCompletions(
    promptId: string,
    page = 1,
    limit = 20
  ): Promise<PromptStudioCompletionPage> {
    return this.request(
      "GET",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/completions?page=${page}&limit=${limit}`
    );
  }

  cancelCompletion(id: string): Promise<PromptStudioCompletionView> {
    return this.request("POST", `/prompt-studio/completions/${encodeURIComponent(id)}/cancel`);
  }

  modelInfo(provider: string, model: string): Promise<PromptStudioModelInfo> {
    return this.request(
      "GET",
      `/prompt-studio/models/info?provider=${encodeURIComponent(provider)}&model=${encodeURIComponent(model)}`
    );
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: { keepalive?: boolean } = {}
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(options.keepalive ? { keepalive: true } : {}),
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`.trim();
      try {
        const parsed = (await response.json()) as {
          message?: string | string[];
          error?: string | { message?: string };
        };
        const message =
          typeof parsed?.message === "string"
            ? parsed.message
            : Array.isArray(parsed?.message)
              ? parsed.message.join(", ")
              : typeof parsed?.error === "string"
                ? parsed.error
                : parsed?.error?.message;
        if (message) detail = message;
      } catch {
        // A body that is not JSON leaves the status line as the detail.
      }
      throw new PromptStudioRequestError(response.status, detail);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}

/** The requests the Prompt Studio screen needs. */
export type PromptStudioTransport = Pick<
  PromptStudioClient,
  | "projects"
  | "listPrompts"
  | "createPrompt"
  | "listDatasets"
  | "getProjectVariables"
  | "putProjectVariables"
  | "updateProject"
  | "getPrompt"
  | "patchPrompt"
  | "duplicatePrompt"
  | "deletePrompt"
  | "generate"
  | "listCompletions"
  | "cancelCompletion"
  | "modelInfo"
>;
