import { relative, resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
import { isPathInside } from "./fs.tool";

export interface GlobSearchRequest {
  pattern: string;
  path?: string;
}

export interface GrepSearchRequest {
  pattern: string;
  path?: string;
  include?: string;
}

export interface GlobSearchResponse {
  root: string;
  paths: string[];
  total: number;
  truncated: boolean;
}

export interface GrepSearchMatch {
  path: string;
  lineNumber: number;
  line: string;
}

export interface GrepSearchResponse {
  root?: string;
  matches: GrepSearchMatch[];
  total: number;
  truncated: boolean;
}

export interface SearchBackendRunOptions {
  cwd?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  graceMs?: number;
  maxOutputBytes?: number;
  maxResults?: number;
  maxMatches?: number;
  maxLineBytes?: number;
}

export interface FileSearchBackend {
  glob(
    input: GlobSearchRequest,
    options?: SearchBackendRunOptions
  ): Promise<GlobSearchResponse>;
  grep(
    input: GrepSearchRequest,
    options?: SearchBackendRunOptions
  ): Promise<GrepSearchResponse>;
}

export interface FileSearchToolConfig {
  workspaceRoot: string;
  backend?: FileSearchBackend;
  timeoutMs?: number;
  graceMs?: number;
  maxOutputBytes?: number;
  maxResults?: number;
  maxMatches?: number;
  maxLineBytes?: number;
}

export interface ResolvedSearchTarget {
  workspaceRoot: string;
  cwd: string;
  path: string;
}

export function resolveSearchTarget(
  workspaceRoot: string,
  requested?: unknown
): ResolvedSearchTarget {
  const root = resolve(workspaceRoot);
  const request =
    typeof requested === "string" && requested.trim().length > 0
      ? requested
      : ".";
  const target = resolve(root, request);
  if (!isPathInside(root, target)) {
    throw new HarnessError(
      `Search path "${request}" escapes the workspace root "${root}"`,
      "SearchPathEscapeError",
      403
    );
  }
  const path = relative(root, target);
  return {
    workspaceRoot: root,
    cwd: root,
    path: path.length === 0 ? "." : path,
  };
}

function isFileSearchBackend(value: unknown): value is FileSearchBackend {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { glob?: unknown; grep?: unknown };
  return (
    typeof candidate.glob === "function" &&
    typeof candidate.grep === "function"
  );
}

export async function loadPackagedFileSearchBackend(): Promise<FileSearchBackend> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged filesystem search backend from ${specifier}: ${detail}`,
      "SearchBackendUnavailableError",
      500
    );
  }
  const factory = module.createRipgrepSearch;
  if (typeof factory === "function") {
    const candidate = (factory as () => unknown)();
    if (isFileSearchBackend(candidate)) return candidate;
  }
  const Constructor = module.RipgrepSearch;
  if (typeof Constructor === "function") {
    const candidate = new (Constructor as new () => unknown)();
    if (isFileSearchBackend(candidate)) return candidate;
  }
  throw new HarnessError(
    `${specifier} does not export a filesystem search backend (createRipgrepSearch or RipgrepSearch)`,
    "SearchBackendUnavailableError",
    500
  );
}

export function invalidSearchArguments(message: string): {
  content: string;
  isError: true;
  error: { name: string; code: string; message: string };
} {
  return {
    content: message,
    isError: true,
    error: { name: "ToolArgsError", code: "INVALID_ARGS", message },
  };
}
