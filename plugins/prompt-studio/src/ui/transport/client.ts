/**
 * @module harness-prompt-studio/ui/transport/client
 * @description HTTP client of the Prompt Studio plugin.
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import type {
  PromptStudioBatchCancelView,
  PromptStudioBatchView,
  PromptStudioCompletionFilters,
  PromptStudioCodeSandboxView,
  PromptStudioCompletionPage,
  PromptStudioCompletionView,
  PromptStudioCompletionsExportQuery,
  PromptStudioDashboardView,
  PromptStudioDeletedCount,
  PromptStudioDatasetSummary,
  PromptStudioEvaluatorView,
  PromptStudioDatasetView,
  PromptStudioImportResult,
  PromptStudioItemView,
  PromptStudioModelInfo,
  PromptStudioPromptExportFormat,
  PromptStudioPromptPatch,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioRating,
  PromptStudioRatingCounts,
  PromptStudioVariablePair,
  PromptStudioVariablesMode,
  PromptStudioVariantVersion,
} from "../../shared/contracts.js";

/** One exported file downloaded from the server. */
export interface PromptStudioDownloadedFile {
  readonly filename: string;
  readonly contentType: string;
  readonly bytes: Blob;
}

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

  createDataset(projectId: string, name?: string): Promise<PromptStudioDatasetView> {
    return this.request(
      "POST",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/datasets`,
      name !== undefined ? { name } : {}
    );
  }

  getDataset(id: string): Promise<PromptStudioDatasetView> {
    return this.request("GET", `/prompt-studio/datasets/${encodeURIComponent(id)}`);
  }

  /**
   * Saves dataset fields. With `keepalive` the request survives the page unloading. The optional
   * `baseUpdatedAt` makes the server refuse with `409` when another tab changed the dataset.
   */
  patchDataset(
    id: string,
    body: { name?: string; prefix?: string; suffix?: string; baseUpdatedAt?: number },
    options: { keepalive?: boolean } = {}
  ): Promise<PromptStudioDatasetView> {
    return this.request(
      "PATCH",
      `/prompt-studio/datasets/${encodeURIComponent(id)}`,
      body,
      options
    );
  }

  async deleteDataset(id: string): Promise<void> {
    await this.request("DELETE", `/prompt-studio/datasets/${encodeURIComponent(id)}`);
  }

  deleteDatasetItems(id: string): Promise<PromptStudioDeletedCount> {
    return this.request(
      "DELETE",
      `/prompt-studio/datasets/${encodeURIComponent(id)}/items`
    );
  }

  createItem(
    datasetId: string,
    body: { text?: string; name?: string } = {}
  ): Promise<PromptStudioItemView> {
    return this.request(
      "POST",
      `/prompt-studio/datasets/${encodeURIComponent(datasetId)}/items`,
      body
    );
  }

  /**
   * Saves an item text or name. With `keepalive` the request survives the page unloading. The
   * optional `baseVersion` and `baseUpdatedAt` let the server keep both edits when another tab
   * changed the item.
   */
  patchItem(
    id: string,
    body: { text?: string; name?: string; baseVersion?: number; baseUpdatedAt?: number },
    options: { keepalive?: boolean } = {}
  ): Promise<PromptStudioItemView> {
    return this.request(
      "PATCH",
      `/prompt-studio/items/${encodeURIComponent(id)}`,
      body,
      options
    );
  }

  async deleteItem(id: string): Promise<void> {
    await this.request("DELETE", `/prompt-studio/items/${encodeURIComponent(id)}`);
  }

  createBatch(promptId: string, blockId: string): Promise<PromptStudioBatchView> {
    return this.request(
      "POST",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/batches`,
      { blockId }
    );
  }

  cancelBatch(batchId: string): Promise<PromptStudioBatchCancelView> {
    return this.request(
      "POST",
      `/prompt-studio/batches/${encodeURIComponent(batchId)}/cancel`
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

  /**
   * Lists the completions of a prompt, newest first. `filters` applies search, grades, ref and
   * archive view together; omitted filters list the active completions with every grade.
   */
  listCompletions(
    promptId: string,
    page = 1,
    limit = 20,
    filters: PromptStudioCompletionFilters = {}
  ): Promise<PromptStudioCompletionPage> {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    for (const grade of filters.rating ?? []) params.append("rating", grade);
    if (filters.search) params.set("search", filters.search);
    if (filters.ref) params.set("ref", filters.ref);
    if (filters.archived) params.set("archived", "true");
    return this.request(
      "GET",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/completions?${params.toString()}`
    );
  }

  /** Rating counts of every variant or item id used by the completions of a prompt. */
  getRatings(promptId: string): Promise<PromptStudioRatingCounts> {
    return this.request(
      "GET",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/ratings`
    );
  }

  getCompletion(id: string): Promise<PromptStudioCompletionView> {
    return this.request("GET", `/prompt-studio/completions/${encodeURIComponent(id)}`);
  }

  /** Stores a rating (`null` clears it) or the archive state of one completion. */
  patchCompletion(
    id: string,
    body: { rating?: PromptStudioRating | null; archived?: boolean }
  ): Promise<PromptStudioCompletionView> {
    return this.request(
      "PATCH",
      `/prompt-studio/completions/${encodeURIComponent(id)}`,
      body
    );
  }

  async deleteCompletion(id: string): Promise<void> {
    await this.request("DELETE", `/prompt-studio/completions/${encodeURIComponent(id)}`);
  }

  deletePromptCompletions(promptId: string): Promise<PromptStudioDeletedCount> {
    return this.request(
      "DELETE",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/completions`
    );
  }

  /** Every version of a variant, newest first. */
  getVariantVersions(variantId: string): Promise<PromptStudioVariantVersion[]> {
    return this.request(
      "GET",
      `/prompt-studio/variants/${encodeURIComponent(variantId)}/versions`
    );
  }

  cancelCompletion(id: string): Promise<PromptStudioCompletionView> {
    return this.request("POST", `/prompt-studio/completions/${encodeURIComponent(id)}/cancel`);
  }

  /** Project dashboard: totals, the last 30 local days, models, providers and latest completion. */
  dashboard(projectId: string): Promise<PromptStudioDashboardView> {
    return this.request(
      "GET",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/dashboard`
    );
  }

  /** Prompt file in TXT, CSV, XLSX or JSON with the variables replaced by value or left by name. */
  exportPrompt(
    id: string,
    options: { format: PromptStudioPromptExportFormat; variables: PromptStudioVariablesMode }
  ): Promise<PromptStudioDownloadedFile> {
    const params = new URLSearchParams({
      format: options.format,
      variables: options.variables,
    });
    return this.download(`/prompt-studio/prompts/${encodeURIComponent(id)}/export?${params.toString()}`);
  }

  /** Completions of a prompt in CSV, XLSX or JSON with the chosen filters and include columns. */
  exportCompletions(
    promptId: string,
    query: PromptStudioCompletionsExportQuery
  ): Promise<PromptStudioDownloadedFile> {
    const params = new URLSearchParams({ format: query.format });
    if (query.applyFilters) params.set("apply", "1");
    if (query.includeInfo) params.set("info", "1");
    if (query.includeRatings) params.set("ratings", "1");
    if (query.includeSettings) params.set("settings", "1");
    if (query.includePrompts) params.set("prompts", "1");
    if (query.applyFilters && query.filters) {
      for (const grade of query.filters.rating ?? []) params.append("rating", grade);
      if (query.filters.search) params.set("search", query.filters.search);
      if (query.filters.ref) params.set("ref", query.filters.ref);
      if (query.filters.archived === true) params.set("archived", "true");
    }
    if (query.completionId) params.set("completionId", query.completionId);
    return this.download(
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/completions/export?${params.toString()}`
    );
  }

  /** Project file; completions join only when `completions` is true. */
  exportProject(
    projectId: string,
    options: { completions: boolean } = { completions: false }
  ): Promise<PromptStudioDownloadedFile> {
    const query = options.completions ? "?completions=1" : "";
    return this.download(
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/export${query}`
    );
  }

  /** Imports a project file into an open project; the server validates the whole file first. */
  importProject(projectId: string, file: unknown): Promise<PromptStudioImportResult> {
    return this.request(
      "POST",
      `/prompt-studio/projects/${encodeURIComponent(projectId)}/import`,
      file
    );
  }

  /** How the code evaluator sandbox of this server confines a check. */
  codeSandbox(): Promise<PromptStudioCodeSandboxView> {
    return this.request("GET", "/prompt-studio/code-sandbox");
  }

  modelInfo(provider: string, model: string): Promise<PromptStudioModelInfo> {
    return this.request(
      "GET",
      `/prompt-studio/models/info?provider=${encodeURIComponent(provider)}&model=${encodeURIComponent(model)}`
    );
  }

  /** Evaluators of a prompt, in their stored order. */
  listEvaluators(promptId: string): Promise<PromptStudioEvaluatorView[]> {
    return this.request(
      "GET",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/evaluators`
    );
  }

  /** Creates an evaluator with its config as version 1. */
  createEvaluator(
    promptId: string,
    body: { name: string; kind: string; description?: string; config: Record<string, unknown> }
  ): Promise<PromptStudioEvaluatorView> {
    return this.request(
      "POST",
      `/prompt-studio/prompts/${encodeURIComponent(promptId)}/evaluators`,
      body
    );
  }

  /** Updates an evaluator; `baseVersion` and `baseUpdatedAt` refuse a stale tab with `409`. */
  patchEvaluator(
    id: string,
    body: {
      name?: string;
      description?: string;
      enabled?: boolean;
      confirmCode?: boolean;
      config?: Record<string, unknown>;
      baseVersion?: number;
      baseUpdatedAt?: number;
    }
  ): Promise<PromptStudioEvaluatorView> {
    return this.request(
      "PATCH",
      `/prompt-studio/evaluators/${encodeURIComponent(id)}`,
      body
    );
  }

  async deleteEvaluator(id: string): Promise<void> {
    await this.request("DELETE", `/prompt-studio/evaluators/${encodeURIComponent(id)}`);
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
    if (!response.ok) throw await this.failure(response);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  /** Downloads one export route and reads its file name from `Content-Disposition`. */
  private async download(
    path: string,
    options: { keepalive?: boolean } = {}
  ): Promise<PromptStudioDownloadedFile> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "GET",
      headers: {
        accept: "*/*",
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      ...(options.keepalive ? { keepalive: true } : {}),
    });
    if (!response.ok) throw await this.failure(response);
    const disposition = response.headers.get("content-disposition") ?? "";
    const match = /filename="([^"]*)"/.exec(disposition);
    return {
      filename: match?.[1] || "download",
      contentType: response.headers.get("content-type") || "application/octet-stream",
      bytes: await response.blob(),
    };
  }

  /** Builds the refusal error of a failed response, reading the server message when present. */
  private async failure(response: Response): Promise<PromptStudioRequestError> {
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
    return new PromptStudioRequestError(response.status, detail);
  }
}

/** The requests the Prompt Studio screen needs. */
export type PromptStudioTransport = Pick<
  PromptStudioClient,
  | "projects"
  | "listPrompts"
  | "createPrompt"
  | "listDatasets"
  | "createDataset"
  | "getDataset"
  | "patchDataset"
  | "deleteDataset"
  | "deleteDatasetItems"
  | "createItem"
  | "patchItem"
  | "deleteItem"
  | "getProjectVariables"
  | "putProjectVariables"
  | "updateProject"
  | "getPrompt"
  | "patchPrompt"
  | "duplicatePrompt"
  | "deletePrompt"
  | "generate"
  | "createBatch"
  | "cancelBatch"
  | "listCompletions"
  | "getRatings"
  | "getCompletion"
  | "patchCompletion"
  | "deleteCompletion"
  | "deletePromptCompletions"
  | "getVariantVersions"
  | "cancelCompletion"
  | "codeSandbox"
  | "modelInfo"
  | "listEvaluators"
  | "createEvaluator"
  | "patchEvaluator"
  | "deleteEvaluator"
  | "dashboard"
  | "exportPrompt"
  | "exportCompletions"
  | "exportProject"
  | "importProject"
>;
