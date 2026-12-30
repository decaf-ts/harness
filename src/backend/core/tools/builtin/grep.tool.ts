import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  attachmentSearchBoundary,
  attachmentSearchResultHidden,
  invalidSearchArguments,
  loadPackagedFileSearchBackend,
  resolveSearchTarget,
  type FileSearchBackend,
  type FileSearchToolConfig,
  type GrepSearchMatch,
} from "./glob.shared";

const GREP_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["pattern"],
  properties: {
    pattern: {
      type: "string",
      description: "Ripgrep regular expression matched against file contents.",
    },
    path: {
      type: "string",
      description:
        "File or directory to search relative to the workspace root. Defaults to the workspace root.",
    },
    include: {
      type: "string",
      description:
        'One positive glob filter for the searched files (for example "*.ts" or "*.{js,jsx}"). Not a list; negation is not supported.',
    },
  },
};

function groupMatches(matches: readonly GrepSearchMatch[]): string {
  const byFile = new Map<string, GrepSearchMatch[]>();
  for (const match of matches) {
    const group = byFile.get(match.path);
    if (group) group.push(match);
    else byFile.set(match.path, [match]);
  }
  const sections: string[] = [];
  for (const [path, group] of byFile) {
    sections.push(
      `${path}\n${group.map((match) => `Line ${match.lineNumber}: ${match.line}`).join("\n")}`
    );
  }
  return sections.join("\n\n");
}

/**
 * @description Built-in `grep` tool for workspace content search
 * @summary Resolves the search target against `context.workspaceRoot` when set
 * (falling back to the configured root) and delegates regex matching to the
 * packaged ripgrep backend, grouping matching lines by file.
 * @class GrepTool
 * @extends Tool
 * @category Tools
 */
export class GrepTool extends Tool {
  readonly name = "grep";

  readonly description =
    "Search file contents with a ripgrep regular expression using the packaged ripgrep. Returns matching lines with line numbers grouped by file; honors ignore rules and excludes node_modules and VCS metadata by default.";

  readonly parameters = GREP_PARAMETERS;

  private readonly config: FileSearchToolConfig;
  private backend?: FileSearchBackend;

  /**
   * @description Create a grep tool bound to a workspace
   * @param {FileSearchToolConfig} config - search root, timeouts, and caps.
   */
  constructor(config: FileSearchToolConfig) {
    super();
    this.config = config;
    this.backend = config.backend;
  }

  /**
   * @description Search workspace file contents with a regular expression
   * @summary Validates required arguments, resolves `path` relative to
   * `context.workspaceRoot` (or the configured root), and returns matching
   * lines with numbers grouped by file; truncated results carry a note.
   * @param {Record<string, any>} args - `pattern` (required), optional `path`
   * and `include`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} grouped matches or a validation message.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const pattern = typeof args.pattern === "string" ? args.pattern : "";
    if (pattern.length === 0) {
      return invalidSearchArguments(
        "grep requires a non-empty pattern argument"
      );
    }
    if (typeof args.path === "string" && args.path.trim().length === 0) {
      return invalidSearchArguments(
        "grep path must be a non-empty string when given"
      );
    }
    if (typeof args.include === "string" && args.include.trim().length === 0) {
      return invalidSearchArguments(
        "grep include must be a non-empty glob when given"
      );
    }
    const workspaceRoot = context.workspaceRoot || this.config.workspaceRoot;
    const requestedPath =
      typeof args.path === "string" && args.path.trim().length > 0
        ? args.path
        : ".";
    const boundary = await attachmentSearchBoundary(
      this.config,
      context,
      workspaceRoot,
      requestedPath
    );
    const target = resolveSearchTarget(workspaceRoot, args.path);
    const backend = await this.resolveBackend();
    const result = await backend.grep(
      {
        pattern,
        path: target.path,
        ...(typeof args.include === "string" && args.include.length > 0
          ? { include: args.include }
          : {}),
      },
      {
        cwd: target.cwd,
        signal: context.signal,
        timeoutMs: this.config.timeoutMs,
        graceMs: this.config.graceMs,
        maxOutputBytes: this.config.maxOutputBytes,
        maxMatches: this.config.maxMatches,
        maxLineBytes: this.config.maxLineBytes,
      }
    );
    const matches: GrepSearchMatch[] = [];
    let hiddenCount = 0;
    for (const match of result.matches) {
      if (await attachmentSearchResultHidden(boundary, match.path)) hiddenCount += 1;
      else matches.push(match);
    }
    const total = Math.max(matches.length, result.total - hiddenCount);
    const meta = {
      root: result.root ?? target.path,
      total,
      shown: matches.length,
      truncated: result.truncated,
      workspace: context.workspaceRoot,
    };
    if (matches.length === 0) {
      return { content: "No matches found", meta };
    }
    const noun = total === 1 ? "match" : "matches";
    const header = result.truncated
      ? `Found ${matches.length} of ${total} matches`
      : `Found ${total} ${noun}`;
    const body = groupMatches(matches);
    if (!result.truncated) {
      return { content: `${header}\n\n${body}`, meta };
    }
    return {
      content: `${header}\n\n${body}\n\n(Complete result truncated; narrow the pattern, path, or include to see more.)`,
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
