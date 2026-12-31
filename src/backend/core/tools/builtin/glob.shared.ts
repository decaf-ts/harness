import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { HarnessError } from "../../../../shared/errors";
import { attachmentPathSessionAccess, isInsideAttachmentRoot } from "../../attachment/paths";
import { realTarget } from "../FileSystemService";
import { childEnvironment, isolatedEnvironment } from "../childEnvironment";
import type { ToolExecutionContext } from "../Tool";
import { attachmentSessionIdsOf, attachmentsRootOf, isPathInside } from "./fs.tool";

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
  /** Root of stored attachments; only the conversation's own read-only view is searchable. */
  attachmentsRoot?: string;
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

export interface AttachmentSearchBoundary {
  workspaceRoot: string;
  attachmentRoot: string;
  realAttachmentRoot: string;
  /** True when the requested path itself is an allowed conversation view. */
  insideAttachmentView: boolean;
}

/**
 * Apply the attachment policy to one search target, checking both its lexical
 * path and its real path. A link to another conversation's view or the raw blob
 * store is refused; a search from the workspace root or an ancestor is allowed
 * but its results stay out of the attachment tree (`insideAttachmentView` false).
 */
export async function attachmentSearchBoundary(
  config: FileSearchToolConfig,
  context: ToolExecutionContext,
  workspaceRoot: string,
  requestedPath: string
): Promise<AttachmentSearchBoundary> {
  const root = resolve(workspaceRoot);
  const attachmentRoot = attachmentsRootOf(
    { workspaceRoot: root, attachmentsRoot: config.attachmentsRoot },
    root
  );
  const allowed = attachmentSessionIdsOf(context);
  const target = resolve(root, requestedPath);
  const realRoot = await realTarget(attachmentRoot).catch(() => attachmentRoot);
  const real = await realTarget(target).catch(() => target);
  const lexical = attachmentPathSessionAccess(attachmentRoot, allowed, target);
  const actual = attachmentPathSessionAccess(realRoot, allowed, real);
  if (lexical.access === "deny" || actual.access === "deny") {
    throw new HarnessError(
      `Attachment path "${requestedPath}" is not readable from this conversation`,
      "SearchPathEscapeError",
      403
    );
  }
  return {
    workspaceRoot: root,
    attachmentRoot,
    realAttachmentRoot: realRoot,
    insideAttachmentView: lexical.access === "own" || actual.access === "own",
  };
}

/**
 * Whether one search result path is inside the attachment tree and must be
 * hidden from a search that started outside an allowed conversation view.
 */
export async function attachmentSearchResultHidden(
  boundary: AttachmentSearchBoundary,
  path: string
): Promise<boolean> {
  if (boundary.insideAttachmentView) return false;
  const full = resolve(boundary.workspaceRoot, path);
  if (
    isInsideAttachmentRoot(boundary.attachmentRoot, full) ||
    isInsideAttachmentRoot(boundary.realAttachmentRoot, full)
  ) {
    return true;
  }
  const real = await realTarget(full).catch(() => full);
  return (
    isInsideAttachmentRoot(boundary.attachmentRoot, real) ||
    isInsideAttachmentRoot(boundary.realAttachmentRoot, real)
  );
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

interface SearchModuleLike {
  runManagedProcess?: (spec: Record<string, unknown>) => Promise<{
    exitCode: number | null;
    stdout: string;
    stderr: string;
    stdoutTruncated: boolean;
  }>;
  ensureRipgrepBinary?: (options?: Record<string, unknown>) => Promise<string>;
  buildGlobCommand?: (input: any, options: any) => string[];
  buildGrepCommand?: (input: any, options: any) => string[];
  readIgnoreGlobs?: (files: string[]) => string[];
  parseGrepJson?: (stdout: string) => Array<{ path: string; lineNumber: number; line: string }>;
  previewLine?: (line: string, maxBytes: number) => string;
  sortGlobPaths?: (paths: string[]) => string[];
  sortGrepMatches?: (matches: any[]) => any[];
  toWorkdirRelative?: (path: string, cwd: string) => string;
  DEFAULT_SEARCH_TIMEOUT_MS?: number;
  DEFAULT_SEARCH_GRACE_MS?: number;
  DEFAULT_SEARCH_MAX_OUTPUT_BYTES?: number;
  DEFAULT_SEARCH_MAX_RESULTS?: number;
  DEFAULT_SEARCH_MAX_MATCHES?: number;
  DEFAULT_SEARCH_MAX_LINE_BYTES?: number;
  ProcessTimeoutError?: new (...args: any[]) => Error;
  ProcessCancelledError?: new (...args: any[]) => Error;
  ProcessSpawnError?: new (...args: any[]) => Error;
  [key: string]: unknown;
}

function searchError(
  module: SearchModuleLike,
  name: string,
  message: string
): Error {
  const Constructor = module[name];
  return typeof Constructor === "function"
    ? new (Constructor as new (message: string) => Error)(message)
    : new HarnessError(message, name, 500);
}

function positive(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

const GLOB_META = /[*?[\]{}\\]/;

function toCommandGlob(raw: string): string | undefined {
  let value = raw.replace(/\s+$/, "");
  if (value.length === 0) return undefined;
  let negated = false;
  if (value.startsWith("\\#") || value.startsWith("\\!")) value = value.slice(1);
  else if (value.startsWith("#")) return undefined;
  else if (value.startsWith("!")) {
    negated = true;
    value = value.slice(1);
  }
  if (value.length === 0) return undefined;
  let suffix = "";
  if (value.endsWith("/")) {
    value = value.slice(0, -1);
    suffix = "/**";
  }
  if (value.startsWith("/")) value = value.slice(1);
  if (value.length === 0) return undefined;
  const glob =
    value.startsWith("**/") || value.includes("/")
      ? `/${value}${suffix}`
      : GLOB_META.test(value)
        ? `**/${value}${suffix}`
        : `/${value}${suffix}`;
  return negated ? glob : `!${glob}`;
}

function readIgnoreGlobs(files: readonly string[]): string[] {
  const globs: string[] = [];
  for (const file of files) {
    let contents: string;
    try {
      contents = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of contents.split(/\r?\n/)) {
      const glob = toCommandGlob(line);
      if (glob !== undefined) globs.push(glob);
    }
  }
  return globs;
}

/**
 * Packaged ripgrep helpers run a runner that spreads its env over
 * `process.env`; this backend gives it the isolated environment of the
 * command builder instead.
 */
function envBoundSearchBackend(module: SearchModuleLike): FileSearchBackend {
  const timeoutDefault = module.DEFAULT_SEARCH_TIMEOUT_MS ?? 30_000;
  const graceDefault = module.DEFAULT_SEARCH_GRACE_MS ?? 3_000;
  const outputDefault = module.DEFAULT_SEARCH_MAX_OUTPUT_BYTES ?? 20_000_000;
  const resultsDefault = module.DEFAULT_SEARCH_MAX_RESULTS ?? 1000;
  const matchesDefault = module.DEFAULT_SEARCH_MAX_MATCHES ?? 250;
  const lineDefault = module.DEFAULT_SEARCH_MAX_LINE_BYTES ?? 2000;

  const execute = async (
    argv: string[],
    cwd: string,
    options: SearchBackendRunOptions = {}
  ) => {
    const env = isolatedEnvironment();
    const binary = await module.ensureRipgrepBinary!({
      cwd,
      env: childEnvironment(),
    });
    const timeoutMs = positive(options.timeoutMs, timeoutDefault);
    const graceMs = positive(options.graceMs, graceDefault);
    const maxOutputBytes = positive(options.maxOutputBytes, outputDefault);
    try {
      const result = await module.runManagedProcess!({
        argv: [binary, ...argv],
        cwd,
        timeoutMs,
        graceMs,
        maxOutputBytes,
        signal: options.signal,
        stdin: "ignore",
        env,
      });
      if (result.stdoutTruncated) {
        throw searchError(
          module,
          "SearchOutputOverflowError",
          `ripgrep produced more than ${maxOutputBytes} bytes of output; narrow the pattern, path, or include`
        );
      }
      if (result.exitCode !== 0 && result.exitCode !== 1) {
        const stderr = result.stderr.trim();
        const detail = stderr.length > 0 ? `: ${stderr}` : "";
        throw searchError(
          module,
          /regex parse error|error parsing glob|unclosed|unrecognized/i.test(stderr)
            ? "SearchInvalidPatternError"
            : "SearchExecutionError",
          /regex parse error|error parsing glob|unclosed|unrecognized/i.test(stderr)
            ? `ripgrep rejected the search pattern${detail}`
            : `ripgrep exited with code ${String(result.exitCode)}${detail}`
        );
      }
      return result;
    } catch (error: unknown) {
      if (error instanceof HarnessError) throw error;
      if (module.ProcessTimeoutError && error instanceof module.ProcessTimeoutError) {
        throw searchError(
          module,
          "SearchTimeoutError",
          `ripgrep search timed out after ${timeoutMs}ms`
        );
      }
      if (module.ProcessCancelledError && error instanceof module.ProcessCancelledError) {
        throw searchError(
          module,
          "SearchAbortedError",
          "ripgrep search was cancelled before completion"
        );
      }
      if (module.ProcessSpawnError && error instanceof module.ProcessSpawnError) {
        throw searchError(
          module,
          "SearchBinaryMissingError",
          `failed to start the packaged ripgrep executable: ${error.message}`
        );
      }
      throw error;
    }
  };

  const ignoreFilesFor = (cwd: string, input: { noIgnore?: boolean }) =>
    input.noIgnore
      ? []
      : [".gitignore", ".ignore"]
          .map((name) => join(cwd, name))
          .filter((file) => existsSync(file));

  return {
    async glob(input, options = {}) {
      const cwd = resolve(options.cwd ?? process.cwd());
      const ignoreFiles = ignoreFilesFor(cwd, input as any);
      const argv = module.buildGlobCommand!(input, {
        ignoreFiles,
        ignoreGlobs: readIgnoreGlobs(ignoreFiles),
      });
      const result = await execute(argv, cwd, options);
      const root =
        typeof input.path === "string" && input.path.trim().length > 0
          ? input.path
          : ".";
      if (result.exitCode === 1) {
        return { root, paths: [], total: 0, truncated: false };
      }
      const paths = module.sortGlobPaths!([
        ...new Set(
          result.stdout
            .split("\n")
            .filter((line) => line.length > 0)
            .map((line) => module.toWorkdirRelative!(line, cwd))
        ),
      ]);
      const maxResults = positive(options.maxResults, resultsDefault);
      return {
        root,
        paths: paths.slice(0, maxResults),
        total: paths.length,
        truncated: paths.length > maxResults,
      };
    },
    async grep(input, options = {}) {
      const cwd = resolve(options.cwd ?? process.cwd());
      const ignoreFiles = ignoreFilesFor(cwd, input as any);
      const argv = module.buildGrepCommand!(input, {
        ignoreFiles,
        ignoreGlobs: readIgnoreGlobs(ignoreFiles),
      });
      const result = await execute(argv, cwd, options);
      const root =
        typeof input.path === "string" && input.path.trim().length > 0
          ? input.path
          : ".";
      if (result.exitCode === 1) {
        return { root, matches: [], total: 0, truncated: false };
      }
      const maxMatches = positive(options.maxMatches, matchesDefault);
      const maxLineBytes = positive(options.maxLineBytes, lineDefault);
      const parsed = module.sortGrepMatches!(
        module.parseGrepJson!(result.stdout).map((match) => ({
          ...match,
          path: module.toWorkdirRelative!(match.path, cwd),
        }))
      );
      return {
        root,
        matches: parsed.slice(0, maxMatches).map((match) => ({
          ...match,
          line: module.previewLine!(match.line, maxLineBytes),
        })),
        total: parsed.length,
        truncated: parsed.length > maxMatches,
      };
    },
  };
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
  const required = [
    "runManagedProcess",
    "ensureRipgrepBinary",
    "buildGlobCommand",
    "buildGrepCommand",
    "parseGrepJson",
    "previewLine",
    "sortGlobPaths",
    "sortGrepMatches",
    "toWorkdirRelative",
  ];
  const missing = required.filter((name) => typeof module[name] !== "function");
  if (missing.length > 0) {
    throw new HarnessError(
      `${specifier} does not export the filesystem search helpers (${missing.join(", ")})`,
      "SearchBackendUnavailableError",
      500
    );
  }
  const backend = envBoundSearchBackend(module as SearchModuleLike);
  if (isFileSearchBackend(backend)) return backend;
  throw new HarnessError(
    `${specifier} does not export a filesystem search backend`,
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
