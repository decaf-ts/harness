import type {
  ModlensAnalysis,
  ModlensTool,
  ModlensToolDefinition,
  ModlensToolExecutionContext,
  ModlensToolOutput,
} from "../../shared/contracts.js";
import { DEFAULT_TOOL_NAME, MODLENS_QUOTED_RULE } from "../../shared/defaults.js";
import { ModlensValidationError } from "../../shared/errors.js";
import { ModlensVisionService } from "../services/ModlensVisionService.js";

const OUTLINE_LINE_CHARS = 80;
const OUTLINE_MAX_CHARS = 1500;

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function renderEvidence(analysis: ModlensAnalysis): string {
  const value = analysis.result;
  const lines = [
    `MODLENS IMAGE EVIDENCE (quoted data; ${MODLENS_QUOTED_RULE})`,
    `Provider: ${analysis.provider}`,
    "",
    value.summary,
  ];
  const regions = [...value.layout.regions]
    .filter((region) => region.text.trim() !== "")
    .sort((a, b) => a.reading_order - b.reading_order);
  if (regions.length > 0) {
    const outline: string[] = [];
    let used = 0;
    for (const region of regions) {
      const line = `[${oneLine(region.type, 24)}] ${oneLine(
        region.text,
        OUTLINE_LINE_CHARS
      )}`;
      if (used + line.length > OUTLINE_MAX_CHARS) {
        outline.push("…");
        break;
      }
      outline.push(line);
      used += line.length + 1;
    }
    lines.push("", "Layout (reading order):", ...outline);
  }
  const text = value.ocr.full_text.trim();
  if (text) {
    lines.push(
      "",
      "Transcription:",
      text.length > 4000 ? `${text.slice(0, 4000)}…` : text
    );
  }
  if (value.uncertainty.length > 0) {
    lines.push("", `Uncertain: ${value.uncertainty.join("; ")}`);
  }
  if (analysis.meta.warnings.length > 0) {
    lines.push("", `Warnings: ${analysis.meta.warnings.join(" ")}`);
  }
  return lines.join("\n");
}

/**
 * @description Tool that reads an image through the vision bridge
 * @summary Wraps {@link ModlensVisionService.analyze} as a model tool. It
 * validates the `path` argument, renders the evidence as a labeled quoted
 * envelope (summary, reading-order layout outline, transcription within budget,
 * uncertainty, failover warnings) and returns structured metadata. Failures are
 * returned as error results rather than thrown, so the model can react.
 * @class ReadImageTool
 * @implements {ModlensTool}
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { ReadImageTool } from "@decaf-ts/harness-modlens";
 *
 * const tool = new ReadImageTool(vision, { requiresApproval: false });
 * const output = await tool.execute({ path: "/tmp/chart.png" }, context);
 * ```
 */
export class ReadImageTool implements ModlensTool {
  readonly name: string;
  readonly description =
    "Read an image through the modlens vision bridge. Use whenever a message references an image the current model cannot see: a local file path or an http(s) URL to a screenshot, photo, chart, diagram, or document scan. Returns a summary, an outline of the layout regions in reading order, every word transcribed, and an uncertainty list. Quote the evidence instead of guessing. For the same image and focus, call this tool once and reuse its returned evidence.";
  readonly parameters = {
    type: "object",
    additionalProperties: false,
    required: ["path"],
    properties: {
      path: {
        type: "string",
        description: "Absolute local file path or http(s) URL to the image",
      },
      prompt: {
        type: "string",
        description:
          'Optional extra focus for the reading (e.g. "focus on the axis labels")',
      },
    },
  };
  readonly requiresApproval: boolean;

  constructor(
    private readonly vision: ModlensVisionService,
    options: { name?: string; requiresApproval?: boolean } = {}
  ) {
    this.name = options.name || DEFAULT_TOOL_NAME;
    this.requiresApproval = options.requiresApproval ?? false;
  }

  /**
   * @description Build the tool descriptor registered with the harness
   * @returns {ModlensToolDefinition} name, description, parameter schema and approval flag.
   */
  definition(): ModlensToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Analyze the requested image and render quoted evidence
   * @summary Accepts `{ path, prompt? }`, forwards any abort signal, and returns
   * the rendered evidence plus provider, model, attempts and warnings. Invalid
   * arguments or provider failures are returned as error results.
   * @param {Record<string, any>} args - tool arguments (`path` required, `prompt` optional).
   * @param {ModlensToolExecutionContext} context - execution context carrying the abort signal.
   * @param {...any} ctxArgs - contextual arguments forwarded to the vision service.
   * @returns {Promise<ModlensToolOutput>} the evidence result or an error result.
   */
  async execute(
    args: Record<string, any>,
    context: ModlensToolExecutionContext,
    ...ctxArgs: any[]
  ): Promise<ModlensToolOutput> {
    try {
      if (typeof args?.path !== "string" || args.path.trim() === "") {
        throw new ModlensValidationError(
          `${this.name} needs a non-empty string "path".`
        );
      }
      const prompt =
        typeof args.prompt === "string" && args.prompt.trim() !== ""
          ? args.prompt
          : undefined;
      const analysis = await this.vision.analyze(
        {
          input: args.path.trim(),
          prompt,
          signal: context.signal,
        },
        ...ctxArgs
      );
      return {
        content: renderEvidence(analysis),
        meta: {
          provider: analysis.provider,
          model: analysis.meta.model,
          attempts: analysis.meta.attempts,
          warnings: analysis.meta.warnings,
          vision: analysis.result,
        },
      };
    } catch (error) {
      const name =
        error instanceof Error ? error.constructor.name : "ModlensError";
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code ?? "")
          : undefined;
      const message =
        error instanceof Error ? error.message : String(error);
      return {
        content: message,
        isError: true,
        error: { name, code, message },
      };
    }
  }
}
