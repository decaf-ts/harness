import { HarnessError } from "../../errors.js";
import { normalizeStringArray } from "../string-array.js";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool.js";

/**
 * @description Configuration for {@link WebFetchTool}
 * @summary `allowlist` holds accepted hostnames; an empty list denies every
 * host. Entries may be exact hostnames or `*.example.com` wildcards.
 * `timeoutMs` is the request timeout in milliseconds and `maxBytes` the body
 * size limit.
 * @interface WebFetchToolConfig
 * @category Tools
 */
export interface WebFetchToolConfig {
  allowlist?: string[];
  timeoutMs?: number;
  maxBytes?: number;
}

/**
 * @description Default web-fetch time and size limits
 * @summary 30,000 ms timeout and 1,048,576 bytes (1 MiB) body limit.
 * @const DEFAULT_WEB_FETCH_CONFIG
 * @category Tools
 */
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

/**
 * @description Whether a hostname is permitted by an allowlist
 * @summary Matching is case-insensitive and trims entries. An exact entry
 * matches only that host; a `*.suffix` entry matches the bare suffix and any
 * subdomain. Empty entries are ignored, so an empty allowlist allows nothing.
 * @param {string} hostname - the host to test, without a port.
 * @param {Array<string>} allowlist - accepted hosts and wildcard patterns.
 * @returns {boolean} true when the host is allowed.
 * @function isAllowedHost
 * @category Tools
 */
export function isAllowedHost(hostname: string, allowlist: readonly string[]): boolean {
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

/**
 * @description Validate a URL against the http(s) and host policies
 * @summary Requires a non-empty string that parses as an absolute `http:` or
 * `https:` URL whose hostname passes {@link isAllowedHost}. Fails closed for an
 * empty allowlist.
 * @param {unknown} rawUrl - the model-supplied URL value.
 * @param {Array<string>} allowlist - accepted hosts and wildcard patterns.
 * @returns {URL} the parsed URL.
 * @throws {HarnessError} when the value is missing or not a string, cannot be
 * parsed, uses a non-http(s) protocol, or its host is not allowlisted.
 * @function assertAllowedUrl
 * @category Tools
 */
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

/**
 * @description Built-in `web_fetch` tool for allowlisted http(s) requests
 * @summary Validates the URL against the host allowlist, issues the request
 * with a timeout and the caller's abort signal, and returns status, content
 * type, and text body. The body is cut with `String#slice(0, maxBytes)` when
 * its UTF-8 size exceeds the limit, and the truncation is reported. An empty
 * allowlist makes every request fail.
 * @class WebFetchTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new WebFetchTool({ allowlist: ["docs.example.com"] });
 * const output = await tool.execute({ url: "https://docs.example.com/api" }, context);
 * ```
 */
export class WebFetchTool extends Tool {
  /**
   * @description Tool name, `web_fetch`
   */
  readonly name = "web_fetch";

  /**
   * @description Model-facing description of the fetch tool
   */
  readonly description =
    "Fetch an allowlisted http(s) URL and return its status, content type and text body.";

  /**
   * @description JSON schema requiring `url` plus an optional `method`
   */
  readonly parameters = WEB_FETCH_PARAMETERS;

  private readonly allowlist: readonly string[];
  private readonly timeoutMs: number;
  private readonly maxBytes: number;

  /**
   * @description Create a fetch tool with a host policy and limits
   * @param {WebFetchToolConfig} [config] - allowlist, timeout, and body limit;
   * defaults are empty allowlist, 30 s, and 1 MiB.
   */
  constructor(config: WebFetchToolConfig = {}) {
    super();
    this.allowlist = normalizeStringArray(config.allowlist ?? []);
    this.timeoutMs = config.timeoutMs ?? DEFAULT_WEB_FETCH_CONFIG.timeoutMs;
    this.maxBytes = config.maxBytes ?? DEFAULT_WEB_FETCH_CONFIG.maxBytes;
  }

  /**
   * @description Fetch an allowlisted URL and return its text response
   * @summary `method` defaults to `GET` and is upper-cased. The request is
   * aborted when the configured timeout elapses or the context signal fires;
   * both surface as the same timeout failure. Response metadata includes the
   * final URL, status, content type, and truncation flag.
   * @param {Record<string, any>} args - required `url` and optional `method`.
   * @param {ToolExecutionContext} context - carries the caller's abort signal.
   * @returns {Promise<ToolOutput>} a formatted status/content-type/body report
   * plus response metadata.
   * @throws {HarnessError} when the URL is invalid or not allowlisted, or when
   * the request times out or is cancelled (`ToolTimeoutError`, 504). Other
   * network errors are rethrown unchanged.
   */
  async execute(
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
