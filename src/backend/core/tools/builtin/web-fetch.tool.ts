import { HarnessError } from "../../../../shared/errors";
import { normalizeStringArray } from "../string-array";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";

export interface WebFetchToolConfig {
  allowlist?: string[];
  timeoutMs?: number;
  maxBytes?: number;
  service?: WebFetchServiceLike | WebFetchServiceFactory;
}

export const DEFAULT_WEB_FETCH_CONFIG = {
  timeoutMs: 30_000,
  maxBytes: 1_048_576,
};

const WEB_FETCH_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["url"],
  properties: {
    url: {
      type: "string",
      description: "Absolute http(s) URL to fetch.",
    },
    method: {
      type: "string",
      description: "HTTP method, defaults to GET.",
    },
  },
};

export interface WebFetchBodyLike {
  kind: "html" | "text";
  content: string;
}

export interface WebFetchResultLike {
  url: string;
  statusCode: number;
  statusText?: string;
  contentType?: string | null;
  body: WebFetchBodyLike;
  truncated: boolean;
}

export interface WebFetchRequestLike {
  url: string;
}

export interface WebSearchSourceLike {
  url: string;
  title?: string;
  snippet?: string;
  summary?: string;
  publishedAt?: string;
}

export interface WebSearchResultLike {
  content?: string;
  sources: readonly WebSearchSourceLike[];
  truncated: boolean;
}

export interface WebSearchRequestLike {
  query: string;
  maxResults?: number;
  llmProvider?: string;
}

export interface WebFetchProviderLike {
  id: string;
  available(): boolean;
  fetch(
    request: WebFetchRequestLike,
    signal?: AbortSignal
  ): Promise<WebFetchResultLike>;
}

export interface WebSearchProviderLike {
  id: string;
  available(): boolean;
  search(
    request: WebSearchRequestLike,
    signal?: AbortSignal
  ): Promise<WebSearchResultLike>;
}

export interface WebServiceConfigLike {
  searchProvider?: string;
  fetchProvider?: string;
  preferredSearchProvider?: string;
}

export interface WebServiceLike {
  registerFetchProvider(provider: WebFetchProviderLike): () => void;
  registerSearchProvider(provider: WebSearchProviderLike): () => void;
  fetch(
    request: WebFetchRequestLike,
    signal?: AbortSignal
  ): Promise<WebFetchResultLike>;
  search(
    request: WebSearchRequestLike,
    signal?: AbortSignal
  ): Promise<WebSearchResultLike>;
  dispose?(): void;
}

export interface HttpFetchProviderConfigLike {
  id?: string;
  allowlist?: readonly string[];
  allowPrivateHosts?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
}

export interface DeepSeekSearchProviderConfigLike {
  id?: string;
  baseURL?: string;
  apiKey?: string;
  model?: string;
  apiVersion?: string;
  maxTokens?: number;
  maxUses?: number;
  timeoutMs?: number;
}

export interface WebModuleLike {
  WebService: new (config?: WebServiceConfigLike) => WebServiceLike;
  HttpFetchProvider: new (
    options?: HttpFetchProviderConfigLike
  ) => WebFetchProviderLike;
  DeepSeekSearchProvider?: new (
    options: DeepSeekSearchProviderConfigLike
  ) => WebSearchProviderLike;
}

export type WebFetchServiceLike = Pick<WebServiceLike, "fetch">;
export type WebFetchServiceFactory = () => Promise<
  WebFetchServiceLike | undefined
>;
export type WebModuleLoader = () => Promise<WebModuleLike>;

export function isAllowedHost(
  hostname: string,
  allowlist: readonly string[]
): boolean {
  const host = hostname.toLowerCase();
  return allowlist.some((entry) => {
    const value = entry.trim().toLowerCase();
    if (!value) return false;
    if (value.startsWith("*.")) {
      const suffix = value.slice(2);
      return host === suffix || host.endsWith(`.${suffix}`);
    }
    return host === value;
  });
}

export function assertAllowedUrl(
  rawUrl: unknown,
  allowlist: readonly string[]
): URL {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) {
    throw new HarnessError("web_fetch requires a url string");
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new HarnessError(`web_fetch received an invalid url "${rawUrl}"`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HarnessError(
      `web_fetch only supports http(s) urls, got "${url.protocol}"`
    );
  }
  if (!isAllowedHost(url.hostname, allowlist)) {
    throw new HarnessError(
      `web_fetch host "${url.hostname}" is not in the configured allowlist`
    );
  }
  return url;
}

export async function loadPackagedWebModule(): Promise<WebModuleLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged web service from ${specifier}: ${detail}`,
      "WebRegistryUnavailableError",
      500
    );
  }
  const Service = module.WebService;
  const HttpProvider = module.HttpFetchProvider;
  if (typeof Service !== "function") {
    throw new HarnessError(
      `${specifier} does not export the web service (WebService)`,
      "WebRegistryUnavailableError",
      500
    );
  }
  if (typeof HttpProvider !== "function") {
    throw new HarnessError(
      `${specifier} does not export the HTTP fetch provider (HttpFetchProvider)`,
      "WebRegistryUnavailableError",
      500
    );
  }
  return {
    WebService: Service as WebModuleLike["WebService"],
    HttpFetchProvider: HttpProvider as WebModuleLike["HttpFetchProvider"],
    ...(typeof module.DeepSeekSearchProvider === "function"
      ? {
          DeepSeekSearchProvider:
            module.DeepSeekSearchProvider as WebModuleLike["DeepSeekSearchProvider"],
        }
      : {}),
  };
}

function isWebErrorLike(
  value: unknown
): value is { webCode: string; message: string } {
  if (!(value instanceof Error)) return false;
  const code = (value as { webCode?: unknown }).webCode;
  return typeof code === "string" && code.length > 0;
}

export function translateWebError(error: unknown): unknown {
  if (!isWebErrorLike(error)) return error;
  return new HarnessError(error.message, error.webCode, 502);
}

export function renderWebFetchResult(result: WebFetchResultLike): ToolOutput {
  const contentType = result.contentType ?? "unknown";
  const lines = [
    `url: ${result.url}`,
    `status: ${result.statusCode}${
      result.statusText ? ` ${result.statusText}` : ""
    }`,
    `content-type: ${contentType}`,
    `body:\n${result.body.content}`,
  ];
  if (result.truncated) {
    lines.push("body truncated at the configured byte limit");
  }
  return {
    content: lines.join("\n"),
    meta: {
      url: result.url,
      status: result.statusCode,
      contentType: result.contentType ?? null,
      truncated: result.truncated,
    },
  };
}

export class WebFetchTool extends Tool {
  readonly name = "web_fetch";

  readonly description =
    "Fetch an allowlisted http(s) URL and return its status, content type and text body.";

  readonly parameters = WEB_FETCH_PARAMETERS;

  readonly allowlist: readonly string[];
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly service?: WebFetchServiceLike | WebFetchServiceFactory;

  constructor(config: WebFetchToolConfig = {}) {
    super();
    this.allowlist = normalizeStringArray(config.allowlist ?? []);
    this.timeoutMs = config.timeoutMs ?? DEFAULT_WEB_FETCH_CONFIG.timeoutMs;
    this.maxBytes = config.maxBytes ?? DEFAULT_WEB_FETCH_CONFIG.maxBytes;
    if (config.service !== undefined) this.service = config.service;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const service = await this.resolveService();
    if (service !== undefined) {
      return this.executeViaService(service, args, context);
    }
    return this.executeLegacy(args, context);
  }

  private async resolveService(): Promise<WebFetchServiceLike | undefined> {
    if (this.service === undefined) return undefined;
    try {
      return typeof this.service === "function"
        ? await this.service()
        : this.service;
    } catch {
      return undefined;
    }
  }

  private async executeViaService(
    service: WebFetchServiceLike,
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    if (typeof args.url !== "string" || args.url.length === 0) {
      throw new HarnessError("web_fetch requires a url string");
    }
    try {
      const result = await service.fetch({ url: args.url }, context.signal);
      return renderWebFetchResult(result);
    } catch (error: unknown) {
      throw translateWebError(error);
    }
  }

  private async executeLegacy(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const url = assertAllowedUrl(args.url, this.allowlist);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const abort = (): void => controller.abort();
    context.signal?.addEventListener("abort", abort, { once: true });
    try {
      const response = await fetch(url, {
        method:
          typeof args.method === "string" && args.method.length > 0
            ? args.method.toUpperCase()
            : "GET",
        signal: controller.signal,
      });
      const raw = await response.text();
      const body =
        Buffer.byteLength(raw, "utf8") > this.maxBytes
          ? raw.slice(0, this.maxBytes)
          : raw;
      const truncated = body.length !== raw.length;
      return {
        content: [
          `url: ${url.toString()}`,
          `status: ${response.status} ${response.statusText}`,
          `content-type: ${response.headers.get("content-type") ?? "unknown"}`,
          `body:\n${body}`,
          ...(truncated ? [`body truncated at ${this.maxBytes} byte(s)`] : []),
        ].join("\n"),
        meta: {
          url: url.toString(),
          status: response.status,
          contentType: response.headers.get("content-type"),
          truncated,
        },
      };
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        throw new HarnessError(
          `web_fetch timed out after ${this.timeoutMs}ms`,
          "ToolTimeoutError",
          504
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
      context.signal?.removeEventListener("abort", abort);
    }
  }
}
