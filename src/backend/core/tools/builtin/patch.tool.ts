import { HarnessError } from "../../../../shared/errors";
import { resolve } from "node:path";
import type { SandboxPolicyResolver } from "../SandboxPolicy";
import { assertAttachmentWritable } from "./fs.tool";
import {
  assertSandboxWrite,
  type SandboxWriteTarget,
} from "../sandboxWrite";
import { sessionSecrets } from "../../interaction/SessionSecretService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type {
  ObservationPolicy,
  ObservationTarget,
  PatchTargetMode,
} from "../ObservationPolicy";

/**
 * @description One file mutated by the packaged patch engine
 * @interface PatchEngineFile
 * @category Tools
 */
export interface PatchEngineFile {
  kind: "add" | "update" | "delete";
  path: string;
  relativePath: string;
  destination?: string;
  relativeDestination?: string;
  bytes?: number;
}

/**
 * @description Successful engine application
 * @interface PatchEngineSuccess
 * @category Tools
 */
export interface PatchEngineSuccess {
  ok: true;
  files: PatchEngineFile[];
}

/**
 * @description Structured engine failure; no file was changed
 * @interface PatchEngineFailure
 * @category Tools
 */
export interface PatchEngineFailure {
  ok: false;
  code: string;
  message: string;
  lineNumber?: number;
  path?: string;
  hunkLineNumber?: number;
  stage?: "context" | "oldLines";
  pattern?: string[];
}

/**
 * @description Result of applying a patch through an engine
 * @typedef PatchEngineResult
 * @category Tools
 */
export type PatchEngineResult = PatchEngineSuccess | PatchEngineFailure;

/**
 * @description Structural contract for the patch parser/applier backend
 * @summary Kept structural so the harness tool never imports the packaged
 * parser at type time; the default backend is resolved dynamically from
 * `@decaf-ts/integrations` and tests may inject one directly. `parse` must throw
 * a structured parse error (carrying `lineNumber`) for malformed input so the
 * tool can report syntax failures before any observation check.
 * @interface PatchEngine
 * @category Tools
 */
export interface PatchEngine {
  parse(patch: string): unknown;
  apply(
    root: string,
    patch: string,
    options?: { maxBytes?: number; signal?: AbortSignal }
  ): Promise<PatchEngineResult>;
}

/**
 * @description Configuration for {@link PatchTool}
 * @interface PatchToolConfig
 * @category Tools
 */
export interface PatchToolConfig {
  workspaceRoot: string;
  maxBytes?: number;
  engine?: PatchEngine;
  observationPolicy?: ObservationPolicy;
  /** Root of stored attachments; their read-only views never accept writes. */
  attachmentsRoot?: string;
  /**
   * @description Optional sandbox resolver; when omitted the tool uses the
   * configured `harness-sandbox-policy` singleton from a booted bundle.
   */
  sandbox?: SandboxPolicyResolver;
}

function normalizePatchPath(raw: string): string {
  let value = raw;
  const tab = value.indexOf("\t");
  if (tab >= 0) value = value.slice(0, tab);
  value = value.trim();
  if (value === "/dev/null") return value;
  if (value.startsWith("a/") || value.startsWith("b/")) {
    value = value.slice(2);
  }
  return value;
}

/**
 * @description Extract the paths an edit-family patch would touch
 * @summary Lightweight line scan for both the Codex-style structured headers
 * and unified `---`/`+++` pairs. Used by the observed-state policy to require a
 * prior read without importing the parser. Only called after the patch parses.
 * @param {string} input - the patch text.
 * @returns {ObservationTarget[]} unique targets with their required mode.
 * @function describePatchTargets
 * @category Tools
 */
export function describePatchTargets(input: string): ObservationTarget[] {
  const targets: ObservationTarget[] = [];
  const seen = new Set<string>();
  const push = (path: string, mode: PatchTargetMode): void => {
    if (!path) return;
    const key = `${mode}:${path}`;
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ path, mode });
  };
  const lines = input
    .replace(/\r\n/gu, "\n")
    .replace(/\r/gu, "\n")
    .split("\n");
  const ADD = "*** Add File: ";
  const DELETE = "*** Delete File: ";
  const UPDATE = "*** Update File: ";
  const MOVE = "*** Move to: ";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const trimmed = line.replace(/\s+$/u, "");
    if (trimmed.startsWith(ADD)) {
      push(trimmed.slice(ADD.length), "create");
    } else if (trimmed.startsWith(DELETE)) {
      push(trimmed.slice(DELETE.length), "observe");
    } else if (trimmed.startsWith(UPDATE)) {
      push(trimmed.slice(UPDATE.length), "observe");
    } else if (trimmed.startsWith(MOVE)) {
      push(trimmed.slice(MOVE.length), "optional");
    } else if (
      line.startsWith("--- ") &&
      (lines[index + 1] ?? "").startsWith("+++ ")
    ) {
      const oldPath = normalizePatchPath(line.slice(4));
      const newPath = normalizePatchPath((lines[index + 1] as string).slice(4));
      if (oldPath === "/dev/null") push(newPath, "create");
      else if (newPath === "/dev/null") push(oldPath, "observe");
      else {
        push(oldPath, "observe");
        if (newPath !== oldPath) push(newPath, "optional");
      }
      index += 1;
    }
  }
  return targets;
}

/**
 * @description Load the patch parser/applier from the installed integrations package
 * @summary Dynamically imports `@decaf-ts/integrations` so the harness build does
 * not require the newer module at type time; a missing export surfaces as a
 * structured tool failure rather than a crash.
 * @returns {Promise<PatchEngine>} the engine facade.
 * @throws {HarnessError} when the package or its patch exports are absent.
 * @function loadPackagedPatchEngine
 * @category Tools
 */
export async function loadPackagedPatchEngine(): Promise<PatchEngine> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged patch engine from ${specifier}: ${detail}`,
      "PatchEngineUnavailableError",
      500
    );
  }
  const parse = module.parsePatch;
  const apply = module.applyPatchFile;
  if (typeof parse !== "function" || typeof apply !== "function") {
    throw new HarnessError(
      `${specifier} does not export the patch engine (parsePatch, applyPatchFile)`,
      "PatchEngineUnavailableError",
      500
    );
  }
  return {
    parse: (patch) => (parse as (patch: string) => unknown)(patch),
    apply: (root, patch, options) =>
      (
        apply as (
          root: string,
          patch: string,
          options?: { maxBytes?: number; signal?: AbortSignal }
        ) => Promise<PatchEngineResult>
      )(root, patch, options),
  };
}

const PATCH_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["input"],
  properties: {
    input: {
      type: "string",
      description:
        "Patch text. Start with '*** Begin Patch' and end with '*** End Patch', " +
        "or provide a unified diff with '---'/'+++' file headers and '@@' hunks. " +
        "Paths are relative to the workspace root.",
    },
  },
};

/**
 * @description Every path the parsed patch writes, moves or deletes
 * @summary Read from the operations the engine itself parsed, never from a
 * second scan of the text. Returns `undefined` for an unknown shape.
 */
function patchWriteTargets(
  parsed: unknown,
  workspaceRoot: string
): SandboxWriteTarget[] | undefined {
  if (!Array.isArray(parsed)) return undefined;
  const targets: SandboxWriteTarget[] = [];
  for (const operation of parsed as Array<{
    path?: unknown;
    moveTo?: unknown;
  }>) {
    if (typeof operation?.path !== "string") return undefined;
    for (const path of [operation.path, operation.moveTo]) {
      if (typeof path !== "string") continue;
      targets.push({
        path: resolve(workspaceRoot, path),
        subject: `"${path}"`,
      });
    }
  }
  return targets;
}

function failureOutput(result: PatchEngineFailure): ToolOutput {
  return {
    content: result.message,
    isError: true,
    error: {
      name: "PatchApplyError",
      code: result.code,
      message: result.message,
    },
    meta: {
      code: result.code,
      lineNumber: result.lineNumber,
      path: result.path,
      hunkLineNumber: result.hunkLineNumber,
      stage: result.stage,
      pattern: result.pattern,
    },
  };
}

function syntaxFailure(error: unknown): PatchEngineFailure | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as {
    name?: unknown;
    message?: unknown;
    lineNumber?: unknown;
  };
  const isParseError =
    candidate.name === "PatchParseError" ||
    typeof candidate.lineNumber === "number";
  if (!isParseError || typeof candidate.message !== "string") return undefined;
  return {
    ok: false,
    code: "PATCH_SYNTAX",
    message: candidate.message,
    ...(typeof candidate.lineNumber === "number"
      ? { lineNumber: candidate.lineNumber }
      : {}),
  };
}

/**
 * @description Built-in `apply_patch` tool for atomic multi-file edits
 * @summary Parses and applies a structured or unified patch across workspace
 * files. The whole patch is validated and its results computed before any write,
 * so a syntax error or unmatched hunk leaves every target unchanged. Applies
 * through the packaged `@decaf-ts/integrations` engine by default; tests may
 * inject an engine. When an {@link ObservationPolicy} is supplied, an update or
 * delete of a file that was not read (or changed since it was read) is refused
 * before the patch is applied. Requires guard approval because it mutates files.
 * @class PatchTool
 * @extends Tool
 * @category Tools
 * @example
 * ```typescript
 * const tool = new PatchTool({ workspaceRoot: "/repo" });
 * await tool.execute({ input: patchText }, context);
 * ```
 */
export class PatchTool extends Tool {
  /**
   * @description Tool name, `apply_patch`
   */
  readonly name = "apply_patch";

  /**
   * @description Model-facing description of the patch tool
   */
  readonly description =
    "Apply a structured (*** Begin Patch) or unified patch to create, update, move, or delete workspace text files. The whole patch is checked before any change, so a rejected patch modifies nothing.";

  /**
   * @description JSON schema accepting the patch `input`
   */
  readonly parameters = PATCH_PARAMETERS;

  /**
   * @description Patch operations always require guard approval
   */
  override readonly requiresApproval = true;

  private readonly workspaceRoot: string;
  private readonly maxBytes: number | undefined;
  private readonly injectedEngine: PatchEngine | undefined;
  private readonly observationPolicy: ObservationPolicy | undefined;
  private readonly attachmentsRoot: string | undefined;
  private engine: PatchEngine | undefined;
  private readonly sandbox: SandboxPolicyResolver | undefined;

  /**
   * @description Create a patch tool bound to a workspace
   * @param {PatchToolConfig} config - workspace root, optional byte cap,
   * optional injected engine, and optional observation policy.
   */
  constructor(config: PatchToolConfig) {
    super();
    this.workspaceRoot = config.workspaceRoot;
    this.maxBytes = config.maxBytes;
    this.injectedEngine = config.engine;
    this.observationPolicy = config.observationPolicy;
    this.attachmentsRoot = config.attachmentsRoot;
    this.sandbox = config.sandbox;
  }

  private async resolveEngine(): Promise<PatchEngine> {
    if (this.injectedEngine) return this.injectedEngine;
    if (!this.engine) this.engine = await loadPackagedPatchEngine();
    return this.engine;
  }

  /**
   * @description Apply a patch to workspace files
   * @param {Record<string, any>} args - `input` (required) patch text.
   * @param {ToolExecutionContext} context - the execution context.
   * @returns {Promise<ToolOutput>} a per-file summary or a structured failure.
   * @throws {HarnessError} with `SANDBOX_DENIED` when the sandbox refuses any
   * target; no file is changed.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const input = typeof args.input === "string" ? args.input : "";
    if (input.trim().length === 0) {
      return failureOutput({
        ok: false,
        code: "PATCH_SYNTAX",
        message: "Patch input is required",
      });
    }
    let engine: PatchEngine;
    try {
      engine = await this.resolveEngine();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: message,
        isError: true,
        error: {
          name: "PatchEngineUnavailableError",
          code: "PATCH_ENGINE_UNAVAILABLE",
          message,
        },
        meta: { code: "PATCH_ENGINE_UNAVAILABLE" },
      };
    }

    let parsed: unknown;
    try {
      parsed = engine.parse(input);
    } catch (error: unknown) {
      const failure = syntaxFailure(error);
      if (failure) return failureOutput(failure);
      throw error;
    }

    const workspaceRoot = context.workspaceRoot || this.workspaceRoot;
    const patchTargets = patchWriteTargets(parsed, workspaceRoot) ?? [];
    for (const target of patchTargets) {
      await assertAttachmentWritable(
        { workspaceRoot, attachmentsRoot: this.attachmentsRoot },
        workspaceRoot,
        target.subject,
        target.path
      );
    }
    await assertSandboxWrite(
      this.sandbox,
      { sessionId: context.sessionId, workspaceRoot },
      patchWriteTargets(parsed, workspaceRoot)
    );
    for (const operation of Array.isArray(parsed) ? parsed : []) {
      for (const target of patchWriteTargets([operation], workspaceRoot) ?? []) {
        await sessionSecrets().assertUnmasked(
          context.sessionId,
          target.path,
          JSON.stringify(operation)
        );
      }
    }

    if (this.observationPolicy) {
      const verdict = await this.observationPolicy.check(
        context.sessionId,
        describePatchTargets(input)
      );
      if (!verdict.ok) {
        return {
          content: verdict.message,
          isError: true,
          error: {
            name: "ObservationError",
            code: verdict.code,
            message: verdict.message,
          },
          meta: { code: verdict.code, path: verdict.path },
        };
      }
    }

    const result = await engine.apply(workspaceRoot, input, {
      maxBytes: this.maxBytes,
      signal: context.signal,
    });
    if (!result.ok) return failureOutput(result);
    const files = result.files ?? [];
    const summary = files
      .map((file) => {
        const target = file.destination ?? file.relativePath;
        return `${file.kind} ${target}`;
      })
      .join(", ");
    return {
      content: `Applied patch to ${files.length} file(s): ${summary}`,
      meta: {
        files: files.map((file) => ({
          kind: file.kind,
          path: file.path,
          relativePath: file.relativePath,
          destination: file.destination,
          relativeDestination: file.relativeDestination,
          bytes: file.bytes,
        })),
        count: files.length,
        workspace: workspaceRoot,
      },
    };
  }
}
