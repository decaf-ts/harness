import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { HarnessError } from "../../errors.js";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../Tool.js";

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
}

/**
 * @description Default byte limits for the filesystem tools
 * @summary Both limits are 1,048,576 bytes (1 MiB).
 * @const DEFAULT_FS_TOOL_CONFIG
 * @category Tools
 */
export const DEFAULT_FS_TOOL_CONFIG = {
  maxReadBytes: 1_048_576,
  maxWriteBytes: 1_048_576,
};

/**
 * @description Whether a target path stays inside a root path
 * @summary Compares resolved paths using a relative calculation, so `..`
 * segments and absolute targets that escape the root are rejected. A target
 * equal to the root is considered inside.
 * @param {string} root - the containment root.
 * @param {string} target - the path to test.
 * @returns {boolean} true when the target is the root or a descendant.
 * @function isPathInside
 * @category Tools
 */
export function isPathInside(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return (
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !isAbsolute(relationship))
  );
}

/**
 * @description Resolve a requested path against the workspace root
 * @summary Rejects empty requests, NUL bytes, and any path that resolves outside
 * the root. Resolution is lexical; symlink escapes are checked separately by the
 * tools against the real path.
 * @param {string} workspaceRoot - the containment root.
 * @param {string} requested - the model-supplied path, usually relative.
 * @returns {string} the absolute target path inside the root.
 * @throws {HarnessError} when the path is missing, contains a NUL byte, or
 * escapes the workspace root.
 * @function resolveWorkspacePath
 * @category Tools
 */
export function resolveWorkspacePath(
  workspaceRoot: string,
  requested: string
): string {
  if (!requested || typeof requested !== "string") {
    throw new HarnessError("A workspace path is required");
  }
  if (requested.includes("\0")) {
    throw new HarnessError("Workspace paths cannot contain NUL bytes");
  }
  const root = resolve(workspaceRoot);
  const target = resolve(root, requested);
  if (!isPathInside(root, target)) {
    throw new HarnessError(
      `Path "${requested}" escapes the workspace root "${root}"`
    );
  }
  return target;
}

async function assertRealPathInside(
  root: string,
  target: string
): Promise<void> {
  const real = await realpath(target).catch(() => undefined);
  if (real && !isPathInside(root, real)) {
    throw new HarnessError(
      `Path "${target}" resolves outside the workspace root "${root}"`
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

  private readonly config: Required<FsToolConfig>;

  /**
   * @description Create a read tool bound to a workspace
   * @param {FsToolConfig} config - the workspace root and optional byte limits.
   */
  constructor(config: FsToolConfig) {
    super();
    this.config = {
      workspaceRoot: config.workspaceRoot,
      maxReadBytes: config.maxReadBytes ?? DEFAULT_FS_TOOL_CONFIG.maxReadBytes,
      maxWriteBytes:
        config.maxWriteBytes ?? DEFAULT_FS_TOOL_CONFIG.maxWriteBytes,
    };
  }

  /**
   * @description Read a workspace text file and return numbered lines
   * @summary Resolves and contains the path, rejects directories, enforces the
   * read byte limit, and returns `meta` with the absolute path, byte size,
   * selected line count, and workspace root.
   * @param {Record<string, any>} args - `path` (required), `offset`, and `limit`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} numbered lines plus file metadata.
   * @throws {HarnessError} when the path escapes the workspace, is not a file, or
   * exceeds the configured read limit.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const root = resolve(this.config.workspaceRoot);
    const target = resolveWorkspacePath(root, String(args.path ?? ""));
    await assertRealPathInside(root, target);
    const info = await stat(target);
    if (!info.isFile()) {
      throw new HarnessError(`"${args.path}" is not a file`);
    }
    if (info.size > this.config.maxReadBytes) {
      throw new HarnessError(
        `File "${args.path}" exceeds the ${this.config.maxReadBytes} byte read limit`
      );
    }
    const raw = await readFile(target, "utf8");
    const offset =
      Number.isInteger(args.offset) && args.offset > 0 ? args.offset : 0;
    const limit =
      Number.isInteger(args.limit) && args.limit > 0
        ? args.limit
        : undefined;
    const lines = raw.split("\n");
    const selected = lines.slice(
      offset,
      limit === undefined ? undefined : offset + limit
    );
    const numbered = selected.map(
      (line, index) => `${offset + index + 1}|${line}`
    );
    return {
      content: numbered.join("\n"),
      meta: {
        path: target,
        bytes: Buffer.byteLength(raw, "utf8"),
        lines: selected.length,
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

  private readonly config: Required<FsToolConfig>;

  /**
   * @description Create a write tool bound to a workspace
   * @param {FsToolConfig} config - the workspace root and optional byte limits.
   */
  constructor(config: FsToolConfig) {
    super();
    this.config = {
      workspaceRoot: config.workspaceRoot,
      maxReadBytes: config.maxReadBytes ?? DEFAULT_FS_TOOL_CONFIG.maxReadBytes,
      maxWriteBytes:
        config.maxWriteBytes ?? DEFAULT_FS_TOOL_CONFIG.maxWriteBytes,
    };
  }

  /**
   * @description Write full content to a workspace file
   * @summary Missing or non-string `content` is treated as an empty string.
   * Creates the parent directory, verifies real-path containment, writes the
   * file as UTF-8, and returns the byte count and workspace-relative path.
   * @param {Record<string, any>} args - `path` (required) and `content`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} a confirmation plus path/byte metadata.
   * @throws {HarnessError} when the path escapes the workspace or the content
   * exceeds the configured write limit.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const root = resolve(this.config.workspaceRoot);
    const target = resolveWorkspacePath(root, String(args.path ?? ""));
    const content = typeof args.content === "string" ? args.content : "";
    const bytes = Buffer.byteLength(content, "utf8");
    if (bytes > this.config.maxWriteBytes) {
      throw new HarnessError(
        `Content exceeds the ${this.config.maxWriteBytes} byte write limit`
      );
    }
    const parent = dirname(target);
    await mkdir(parent, { recursive: true });
    await assertRealPathInside(root, parent);
    await assertRealPathInside(root, target);
    await writeFile(target, content, "utf8");
    return {
      content: `Wrote ${bytes} byte(s) to ${relative(root, target)}`,
      meta: {
        path: target,
        bytes,
        workspace: context.workspaceRoot,
      },
    };
  }
}
