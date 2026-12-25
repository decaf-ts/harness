import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import { resolve } from "node:path";
import { attachmentPathAccess } from "../../attachment/paths";
import {
  invalidSearchArguments,
  loadPackagedFileSearchBackend,
  resolveSearchTarget,
  type FileSearchBackend,
  type FileSearchToolConfig,
} from "./glob.shared";
import { HarnessError } from "../../../../shared/errors";

const GLOB_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["pattern"],
  properties: {
    pattern: {
      type: "string",
      description:
        'Glob pattern matched against file paths (for example "**/*.ts"). Patterns without "/" match the basename at any depth.',
    },
    path: {
      type: "string",
      description:
        "Directory to search relative to the workspace root. Defaults to the workspace root.",
    },
  },
};

/**
 * @description Built-in `glob` tool for workspace path matching
 * @summary Resolves the search target against `context.workspaceRoot` when set
 * (falling back to the configured root) and delegates matching to the packaged
 * ripgrep backend, honoring ignore rules and output caps.
 * @class GlobTool
 * @extends Tool
 * @category Tools
 */
export class GlobTool extends Tool {
  readonly name = "glob";

  readonly description =
    "Find files whose paths match a glob pattern using the packaged ripgrep. Honors ignore rules and excludes node_modules and VCS metadata by default; returns paths relative to the workspace root.";

  readonly parameters = GLOB_PARAMETERS;

  private readonly config: FileSearchToolConfig;
  private backend?: FileSearchBackend;

  /**
   * @description Create a glob tool bound to a workspace
   * @param {FileSearchToolConfig} config - search root, timeouts, and caps.
   */
  constructor(config: FileSearchToolConfig) {
    super();
    this.config = config;
    this.backend = config.backend;
  }

  /**
   * @description Find workspace paths matching a glob pattern
   * @summary Rejects an empty pattern, resolves `path` relative to
   * `context.workspaceRoot` (or the configured root), and returns matching
   * paths relative to the root, truncating with a note when capped.
   * @param {Record<string, any>} args - `pattern` (required) and optional `path`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} matching paths or a validation message.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const pattern = typeof args.pattern === "string" ? args.pattern : "";
    if (pattern.length === 0) {
      return invalidSearchArguments(
        "glob requires a non-empty pattern argument"
      );
    }
    const workspaceRoot = context.workspaceRoot || this.config.workspaceRoot;
    const requestedPath =
      typeof args.path === "string" && args.path.trim().length > 0
        ? args.path
        : ".";
    const attachmentsRoot = resolve(
      this.config.attachmentsRoot ?? resolve(workspaceRoot, ".harness", "attachments")
    );
    if (
      attachmentPathAccess(
        attachmentsRoot,
        context.sessionId,
        resolve(workspaceRoot, requestedPath)
      ) === "deny"
    ) {
      throw new HarnessError(
        `Attachment path "${requestedPath}" is not readable from this conversation`,
        "SearchPathEscapeError",
        403
      );
    }
    const target = resolveSearchTarget(workspaceRoot, args.path);
    const backend = await this.resolveBackend();
    const result = await backend.glob(
      { pattern, path: target.path },
      {
        cwd: target.cwd,
        signal: context.signal,
        timeoutMs: this.config.timeoutMs,
        graceMs: this.config.graceMs,
        maxOutputBytes: this.config.maxOutputBytes,
        maxResults: this.config.maxResults,
      }
    );
    const meta = {
      root: result.root,
      total: result.total,
      shown: result.paths.length,
      truncated: result.truncated,
      workspace: context.workspaceRoot,
    };
    if (result.paths.length === 0) {
      return { content: "No files found", meta };
    }
    const body = result.paths.join("\n");
    if (!result.truncated) {
      return { content: body, meta };
    }
    return {
      content: `${body}\n\n(Showing ${result.paths.length} of ${result.total} paths; narrow the pattern or path to see more.)`,
      meta,
    };
  }

  private async resolveBackend(): Promise<FileSearchBackend> {
    if (!this.backend) {
      this.backend = await loadPackagedFileSearchBackend();
    }
    return this.backend;
  }
}
