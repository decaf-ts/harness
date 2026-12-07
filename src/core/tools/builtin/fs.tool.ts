import {
  DEFAULT_FILE_SYSTEM_LIMITS,
  FileSystemService,
  isPathInside,
  type FsEditResult,
} from "../FileSystemService";
import {
  resolveConfiguredSandbox,
  sandboxDenialMarker,
  type SandboxExecutionPolicy,
  type SandboxPolicyResolver,
} from "../SandboxPolicy";
import { HarnessError } from "../../errors";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool";

export {
  DEFAULT_FILE_SYSTEM_LIMITS,
  FileSystemError,
  FileSystemService,
  asFileSystemError,
  isFileSystemError,
  isPathInside,
  resolveWorkspacePath,
} from "../FileSystemService";
export type {
  FsEditFailure,
  FsEditResult,
  FsEditSuccess,
  FsListEntry,
  FsListResult,
  FsMeta,
  FsReadLine,
  FsReadResult,
  FsWriteResult,
} from "../FileSystemService";

/**
 * @description Configuration shared by the filesystem tools
 * @summary `workspaceRoot` is the containment root every path must resolve
 * inside. `maxReadBytes` and `maxWriteBytes` are byte limits (default 1 MiB)
 * enforced before reading or writing.
 * @interface FsToolConfig
 * @category Tools
 */
export interface FsToolConfig {
  workspaceRoot: string;
  maxReadBytes?: number;
  maxWriteBytes?: number;
  /**
   * @description Optional sandbox resolver; when omitted the tool uses the
   * configured `harness-sandbox-policy` singleton from a booted bundle.
   */
  sandbox?: SandboxPolicyResolver;
}

/**
 * @description Default byte limits for the filesystem tools
 * @summary Both limits are 1,048,576 bytes (1 MiB).
 * @const DEFAULT_FS_TOOL_CONFIG
 * @category Tools
 */
export const DEFAULT_FS_TOOL_CONFIG = {
  maxReadBytes: DEFAULT_FILE_SYSTEM_LIMITS.maxReadBytes,
  maxWriteBytes: DEFAULT_FILE_SYSTEM_LIMITS.maxWriteBytes,
};

function serviceFor(config: FsToolConfig): FileSystemService {
  return new FileSystemService({
    workspaceRoot: config.workspaceRoot,
    maxReadBytes: config.maxReadBytes ?? DEFAULT_FS_TOOL_CONFIG.maxReadBytes,
    maxWriteBytes:
      config.maxWriteBytes ?? DEFAULT_FS_TOOL_CONFIG.maxWriteBytes,
  });
}

function policyFor(
  sandbox: SandboxPolicyResolver | undefined,
  workspaceRoot: string,
  context: ToolExecutionContext
): SandboxExecutionPolicy | undefined {
  const resolver = resolveConfiguredSandbox(sandbox);
  if (!resolver) return undefined;
  return resolver.resolve({
    sessionId: context.sessionId,
    workspaceRoot,
  });
}

function assertWriteAllowed(
  policy: SandboxExecutionPolicy | undefined,
  target: string,
  subject: string
): void {
  if (!policy || policy.mode === "danger-full-access") return;
  if (policy.mode === "read-only") {
    throw new HarnessError(
      `${sandboxDenialMarker("read-only")} ${subject} is not writable in read-only mode`,
      "SANDBOX_DENIED",
      403
    );
  }
  const roots = [
    policy.workspaceRoot,
    ...(policy.additionalWritableRoots ?? []),
  ];
  if (!roots.some((root) => isPathInside(root, target))) {
    throw new HarnessError(
      `${sandboxDenialMarker("workspace-write")} ${subject} resolves outside the writable workspace`,
      "SANDBOX_DENIED",
      403
    );
  }
}

const FS_READ_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path"],
  properties: {
    path: {
      type: "string",
      description: "Path relative to the workspace root.",
    },
    offset: {
      type: "number",
      description: "Zero-based first line to return.",
    },
    limit: {
      type: "number",
      description: "Maximum number of lines to return.",
    },
  },
};

const FS_WRITE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "content"],
  properties: {
    path: {
      type: "string",
      description: "Path relative to the workspace root.",
    },
    content: {
      type: "string",
      description: "Full replacement content for the file.",
    },
  },
};

const FS_LIST_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    path: {
      type: "string",
      description: "Directory relative to the workspace root. Defaults to '.'.",
    },
    depth: {
      type: "number",
      description: "Recursion depth below the directory. Defaults to 1.",
    },
  },
};

const FS_META_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path"],
  properties: {
    path: {
      type: "string",
      description: "Path relative to the workspace root.",
    },
  },
};

const FS_EDIT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "old_string"],
  properties: {
    path: {
      type: "string",
      description: "Path relative to the workspace root.",
    },
    old_string: {
      type: "string",
      description: "Exact text to replace. Must be unique unless replace_all.",
    },
    new_string: {
      type: "string",
      description: "Replacement text. Defaults to an empty string (delete).",
    },
    replace_all: {
      type: "boolean",
      description: "Replace every occurrence instead of requiring a unique match.",
    },
  },
};

/**
 * @description Build the structured failure for a rejected edit
 * @summary Returns a {@link ToolOutput} marked `isError` with a stable `code`
 * and the replacement count, so callers see a machine-readable failure instead
 * of a thrown exception when the match is missing or ambiguous.
 * @function editFailureOutput
 * @category Tools
 */
function editFailureOutput(
  result: Extract<FsEditResult, { ok: false }>,
  workspace: string
): ToolOutput {
  return {
    content: result.message,
    isError: true,
    error: {
      name: "FileSystemEditError",
      code: result.code,
      message: result.message,
    },
    meta: {
      path: result.path,
      relativePath: result.relativePath,
      replacements: result.replacements,
      occurrences: result.replacements,
      lines: result.lines,
      code: result.code,
      workspace,
    },
  };
}

/**
 * @description Built-in `fs_read` tool for workspace-rooted text files
 * @summary Reads a UTF-8 file, verifies containment both lexically and through
 * `realpath`, and returns selected lines prefixed with 1-based line numbers
 * (`<n>|<text>`). Supports zero-based `offset` and a positive `limit`; both are
 * ignored when not positive integers. Read size is capped by `maxReadBytes`.
 * @class FsReadTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new FsReadTool({ workspaceRoot: "/repo" });
 * const output = await tool.execute({ path: "README.md", limit: 10 }, context);
 * ```
 */
export class FsReadTool extends Tool {
  /**
   * @description Tool name, `fs_read`
   */
  readonly name = "fs_read";

  /**
   * @description Model-facing description of the read tool
   */
  readonly description =
    "Read a UTF-8 text file rooted in the workspace. Returns numbered lines and rejects paths that escape the workspace root.";

  /**
   * @description JSON schema accepting `path`, optional `offset`, and optional
   * `limit`
   */
  readonly parameters = FS_READ_PARAMETERS;

  private readonly service: FileSystemService;

  /**
   * @description Create a read tool bound to a workspace
   * @param {FsToolConfig} config - the workspace root and optional byte limits.
   */
  constructor(config: FsToolConfig) {
    super();
    this.service = serviceFor(config);
  }

  /**
   * @description Read a workspace text file and return numbered lines
   * @summary Resolves and contains the path, rejects binaries and directories,
   * enforces the read byte/line limits, and returns `meta` with the absolute
   * path, byte size, selected line count, truncation flags, and workspace root.
   * @param {Record<string, any>} args - `path` (required), `offset`, and `limit`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} numbered lines plus file metadata.
   * @throws {HarnessError} when the path escapes the workspace, is not a file,
   * is binary, or cannot be read.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const result = await this.service.read(String(args.path ?? ""), {
      offset: args.offset,
      limit: args.limit,
    });
    return {
      content: result.content,
      meta: {
        path: result.path,
        relativePath: result.relativePath,
        bytes: result.bytes,
        totalBytes: result.totalBytes,
        lines: result.lines.length,
        totalLines: result.totalLines,
        offset: result.offset,
        truncated: result.truncated,
        truncatedByLines: result.truncatedByLines,
        truncatedByBytes: result.truncatedByBytes,
        truncatedByLineLength: result.truncatedByLineLength,
        binary: false,
        workspace: context.workspaceRoot,
      },
    };
  }
}

/**
 * @description Built-in `fs_write` tool for full-file workspace writes
 * @summary Replaces a file's contents, creating parent directories recursively.
 * Containment is enforced lexically before the write and against `realpath` for
 * both the parent and the target afterwards. Writes are capped by
 * `maxWriteBytes` and this tool requires approval in the guard pipeline.
 * @class FsWriteTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new FsWriteTool({ workspaceRoot: "/repo" });
 * await tool.execute({ path: "notes/todo.md", content: "# Todo\n" }, context);
 * ```
 */
export class FsWriteTool extends Tool {
  /**
   * @description Tool name, `fs_write`
   */
  readonly name = "fs_write";

  /**
   * @description Model-facing description of the write tool
   */
  readonly description =
    "Write a UTF-8 text file rooted in the workspace. Creates parent directories and rejects paths that escape the workspace root.";

  /**
   * @description JSON schema accepting `path` and full replacement `content`
   */
  readonly parameters = FS_WRITE_PARAMETERS;

  /**
   * @description Write operations always require guard approval
   */
  override readonly requiresApproval = true;

  private readonly service: FileSystemService;
  private readonly sandbox: SandboxPolicyResolver | undefined;

  /**
   * @description Create a write tool bound to a workspace
   * @param {FsToolConfig} config - the workspace root and optional byte limits.
   */
  constructor(config: FsToolConfig) {
    super();
    this.service = serviceFor(config);
    this.sandbox = config.sandbox;
  }

  /**
   * @description Write full content to a workspace file
   * @summary Missing or non-string `content` is treated as an empty string.
   * Applies the resolved sandbox policy first (read-only denies every write;
   * workspace-write requires the target inside a writable root), then creates
   * the parent directory, verifies real-path containment, writes the file
   * atomically as UTF-8, and returns the byte count and workspace-relative path.
   * @param {Record<string, any>} args - `path` (required) and `content`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} a confirmation plus path/byte metadata.
   * @throws {HarnessError} when the sandbox denies the write, the path escapes
   * the workspace, or the content exceeds the configured write limit.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const requested = String(args.path ?? "");
    const target = this.service.resolve(requested);
    assertWriteAllowed(
      policyFor(this.sandbox, this.service.workspaceRoot, context),
      target,
      `"${requested}"`
    );
    const content = typeof args.content === "string" ? args.content : "";
    const result = await this.service.write(requested, content);
    return {
      content: `Wrote ${result.bytes} byte(s) to ${result.relativePath}`,
      meta: {
        path: result.path,
        relativePath: result.relativePath,
        bytes: result.bytes,
        workspace: context.workspaceRoot,
      },
    };
  }
}

export class FsListTool extends Tool {
  readonly name = "fs_list";

  readonly description =
    "List files and directories rooted in the workspace. Bounded by a maximum entry count and rejects paths that escape the workspace root.";

  readonly parameters = FS_LIST_PARAMETERS;

  private readonly service: FileSystemService;

  constructor(config: FsToolConfig) {
    super();
    this.service = serviceFor(config);
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const result = await this.service.list(String(args.path ?? "."), {
      depth: args.depth,
    });
    const content = result.entries
      .map((entry) => {
        const marker =
          entry.type === "directory"
            ? "d"
            : entry.type === "file"
              ? "f"
              : entry.type === "symlink"
                ? "l"
                : "?";
        return `${marker}\t${entry.relativePath}`;
      })
      .join("\n");
    return {
      content,
      meta: {
        path: result.path,
        relativePath: result.relativePath,
        depth: result.depth,
        entries: result.entries.length,
        truncated: result.truncated,
        workspace: context.workspaceRoot,
      },
    };
  }
}

export class FsMetaTool extends Tool {
  readonly name = "fs_meta";

  readonly description =
    "Return metadata for a workspace path: type, size, modification time, and whether a file is binary. Rejects paths that escape the workspace root.";

  readonly parameters = FS_META_PARAMETERS;

  private readonly service: FileSystemService;

  constructor(config: FsToolConfig) {
    super();
    this.service = serviceFor(config);
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const meta = await this.service.meta(String(args.path ?? ""));
    return {
      content: JSON.stringify({
        path: meta.relativePath,
        type: meta.type,
        size: meta.size,
        mtimeMs: meta.mtimeMs,
        binary: meta.binary,
      }),
      meta: {
        path: meta.path,
        relativePath: meta.relativePath,
        type: meta.type,
        size: meta.size,
        mtimeMs: meta.mtimeMs,
        binary: meta.binary,
        workspace: context.workspaceRoot,
      },
    };
  }
}

export class FsEditTool extends Tool {
  readonly name = "fs_edit";

  readonly description =
    "Replace exact text in a workspace file. Reports the replacement count. A missing or ambiguous match fails with a structured error and leaves the file unchanged.";

  readonly parameters = FS_EDIT_PARAMETERS;

  override readonly requiresApproval = true;

  private readonly service: FileSystemService;
  private readonly sandbox: SandboxPolicyResolver | undefined;

  constructor(config: FsToolConfig) {
    super();
    this.service = serviceFor(config);
    this.sandbox = config.sandbox;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const requested = String(args.path ?? "");
    const target = this.service.resolve(requested);
    assertWriteAllowed(
      policyFor(this.sandbox, this.service.workspaceRoot, context),
      target,
      `"${requested}"`
    );
    const result = await this.service.edit(requested, {
      oldText:
        typeof args.old_string === "string" ? args.old_string : "",
      newText:
        typeof args.new_string === "string" ? args.new_string : "",
      replaceAll: args.replace_all === true,
    });
    if (!result.ok) {
      return editFailureOutput(result, context.workspaceRoot);
    }
    return {
      content: `Replaced ${result.replacements} occurrence(s) in ${result.relativePath}`,
      meta: {
        path: result.path,
        relativePath: result.relativePath,
        replacements: result.replacements,
        occurrences: result.occurrences,
        bytesBefore: result.bytesBefore,
        bytesAfter: result.bytesAfter,
        workspace: context.workspaceRoot,
      },
    };
  }
}
