import {
  DEFAULT_FILE_SYSTEM_LIMITS,
  FileSystemService,
  type FsEditResult,
} from "../FileSystemService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";

export interface StrReplaceToolConfig {
  workspaceRoot: string;
  maxReadBytes?: number;
  maxWriteBytes?: number;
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

export class StrReplaceTool extends Tool {
  readonly name = "str_replace";

  readonly description =
    "Replace exact text in a workspace file. Reports how many replacements were made. A missing or ambiguous match fails with a structured error and leaves the file unchanged.";

  readonly parameters = STR_REPLACE_PARAMETERS;

  override readonly requiresApproval = true;

  private readonly service: FileSystemService;

  constructor(config: StrReplaceToolConfig) {
    super();
    this.service = new FileSystemService({
      workspaceRoot: config.workspaceRoot,
      maxReadBytes:
        config.maxReadBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxReadBytes,
      maxWriteBytes:
        config.maxWriteBytes ?? DEFAULT_FILE_SYSTEM_LIMITS.maxWriteBytes,
    });
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const result = await this.service.edit(String(args.path ?? ""), {
      oldText: typeof args.old_str === "string" ? args.old_str : "",
      newText: typeof args.new_str === "string" ? args.new_str : "",
      replaceAll: args.replace_all === true,
    });
    if (!result.ok) {
      return failureOutput(result, context.workspaceRoot);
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
