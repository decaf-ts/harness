import {
  DEFAULT_FILE_SYSTEM_LIMITS,
  FileSystemService,
  type FsEditResult,
} from "../FileSystemService";
import { assertAttachmentWritable } from "./fs.tool";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type { SandboxPolicyResolver } from "../SandboxPolicy";
import { assertSandboxWrite } from "../sandboxWrite";
import { sessionSecrets } from "../../interaction/SessionSecretService";

/**
 * @description Configuration for {@link StrReplaceTool}
 * @summary `workspaceRoot` is the default containment root used when the tool
 * context carries no workspace root; `maxReadBytes` and `maxWriteBytes` bound
 * the file size accepted by the per-call {@link FileSystemService}.
 * @interface StrReplaceToolConfig
 * @category Tools
 */
export interface StrReplaceToolConfig {
  workspaceRoot: string;
  maxReadBytes?: number;
  maxWriteBytes?: number;
  /** Root of stored attachments; their read-only views never accept writes. */
  attachmentsRoot?: string;
  /**
   * @description Optional sandbox resolver; when omitted the tool uses the
   * configured `harness-sandbox-policy` singleton from a booted bundle.
   */
  sandbox?: SandboxPolicyResolver;
}

const STR_REPLACE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "old_str"],
  properties: {
    path: {
      type: "string",
      description: "Path relative to the workspace root.",
    },
    old_str: {
      type: "string",
      description:
        "Exact text to replace. It must occur exactly once unless replace_all is true.",
    },
    new_str: {
      type: "string",
      description: "Replacement text. Defaults to an empty string (delete).",
    },
    replace_all: {
      type: "boolean",
      description:
        "Replace every occurrence instead of requiring a unique match.",
    },
  },
};

function failureOutput(
  result: Extract<FsEditResult, { ok: false }>,
  workspace: string
): ToolOutput {
  return {
    content: result.message,
    isError: true,
    error: {
      name: "StrReplaceError",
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
 * @description Built-in `str_replace` tool for exact-text file edits
 * @summary Resolves the target against `context.workspaceRoot` when set
 * (falling back to the configured root), delegates the edit to a per-call
 * {@link FileSystemService}, and replaces one unique `old_str` occurrence or
 * every occurrence when `replace_all` is true. A missing or ambiguous match
 * returns a structured failure and leaves the file unchanged. Requires guard
 * approval because it mutates files.
 * @class StrReplaceTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new StrReplaceTool({ workspaceRoot: "/repo" });
 * await tool.execute(
 *   { path: "src/index.ts", old_str: "old", new_str: "new" },
 *   context
 * );
 * ```
 */
export class StrReplaceTool extends Tool {
  readonly name = "str_replace";

  readonly description =
    "Replace exact text in a workspace file. Reports how many replacements were made. A missing or ambiguous match fails with a structured error and leaves the file unchanged.";

  readonly parameters = STR_REPLACE_PARAMETERS;

  override readonly requiresApproval = true;

  private readonly config: StrReplaceToolConfig;

  /**
   * @description Create a string-replace tool bound to a workspace
   * @param {StrReplaceToolConfig} config - default workspace root and byte limits.
   */
  constructor(config: StrReplaceToolConfig) {
    super();
    this.config = config;
  }

  /**
   * @description Replace exact text inside one workspace file
   * @summary Builds a {@link FileSystemService} rooted at
   * `context.workspaceRoot` (or the configured root) for this call, then
   * applies `old_str`/`new_str` with optional `replace_all`.
   * @param {Record<string, any>} args - required `path` and `old_str`; optional
   * `new_str` (defaults to empty) and `replace_all`.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} replacement counts and byte counts on
   * success, or a structured `StrReplaceError` failure.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const workspaceRoot = context.workspaceRoot || this.config.workspaceRoot;
    const service = new FileSystemService({
      workspaceRoot,
      maxReadBytes:
        this.config.maxReadBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxReadBytes,
      maxWriteBytes:
        this.config.maxWriteBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxWriteBytes,
    });
    const requested = String(args.path ?? "");
    const target = service.resolve(requested);
    await assertAttachmentWritable(
      { workspaceRoot, attachmentsRoot: this.config.attachmentsRoot },
      workspaceRoot,
      requested,
      target
    );
    const checked = await assertSandboxWrite(
      this.config.sandbox,
      {
        sessionId: context.sessionId,
        workspaceRoot: service.workspaceRoot,
      },
      [{ path: target, subject: `"${requested}"` }],
      context.writeGrant
    );
    await sessionSecrets().assertUnmasked(
      context.sessionId,
      checked ?? service.resolve(requested),
      String(args.new_str ?? "")
    );
    const files = checked ? service.exactly(checked) : service;
    const result = await files.edit(checked ?? requested, {
      oldText: typeof args.old_str === "string" ? args.old_str : "",
      newText: typeof args.new_str === "string" ? args.new_str : "",
      replaceAll: args.replace_all === true,
    });
    if (!result.ok) {
      return failureOutput(result, workspaceRoot);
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
        workspace: workspaceRoot,
      },
    };
  }
}
