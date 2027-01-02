import { Logging } from "@decaf-ts/logging";
import { isRenderableProcess, processGenuiSpec } from "../../shared/genui/guard/process";
import type { GenuiProcessResult } from "../../shared/genui/guard/interfaces";
import type { GenuiSpec } from "../../shared/genui/spec";
import { completeFenceJson } from "../../shared/fence-repair";
import { droppedNodeFailure } from "./genui-diagnostic";
import { collectInlineContentWarnings } from "./inline-content-diagnostic";

const log = Logging.for("HarnessGenuiTools");

/**
 * @description Model-facing render outcome of one `render_ui` call
 * @summary The registry normalizes any non-error return into a `ToolResult`;
 * this class returns the presentation spec through `meta.presentationMeta`, the
 * same shape the client tool-row renderer reads on replay.
 * @interface GenuiToolOutput
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiToolOutput {
  /** Model-facing protocol text. */
  content: string;
  /** Failure flag; only structural failures set it. */
  isError?: boolean;
  /** Tool-row presentation payload and warnings. */
  meta?: Record<string, any>;
}

/**
 * @description Base class for the two GenUI model tools
 * @summary Mirrors the harness `Tool` contract structurally: the plugin package
 * does not depend on the harness module graph, and `ToolRegistry.register`
 * validates the same members at runtime.
 * @class GenuiToolBase
 * @abstract
 * @category Plugins
 * @memberOf module:harness-genui
 */
export abstract class GenuiToolBase {
  /** Unique model-facing tool name. */
  abstract readonly name: string;
  /** Model-facing description. */
  abstract readonly description: string;
  /** JSON Schema for the accepted arguments. */
  abstract readonly parameters: Record<string, any>;
  /** GenUI tools are read-only local validation and never need approval. */
  readonly requiresApproval = false;

  /**
   * @description Describe this tool for registration
   * @return {Object} the tool definition.
   */
  definition(): {
    name: string;
    description: string;
    parameters: Record<string, any>;
    requiresApproval: boolean;
  } {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Execute the tool body
   * @param {Record<string, any>} args - decoded tool arguments.
   * @return {Promise<GenuiToolOutput>} the model-facing protocol block.
   */
  abstract execute(args: Record<string, any>): Promise<GenuiToolOutput>;
}

function specOf(args: unknown): unknown {
  if (typeof args === "string") return parseSpecJson(args, "bare-string");
  if (typeof args !== "object" || args === null) return undefined;
  const record = args as Record<string, unknown>;
  if ("spec" in record) {
    const s = record.spec;
    if (typeof s === "string") return parseSpecJson(s, "spec-string");
    return unwrapSpec(s, "spec");
  }
  if ("arguments" in record) {
    const a = record.arguments;
    if (typeof a === "string") return parseSpecJson(a, "arguments-string");
    if (typeof a === "object" && a !== null) return unwrapSpec(a, "arguments");
  }
  return undefined;
}

function unwrapSpec(value: unknown, shape: string): unknown {
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if ("spec" in record) {
      const s = record.spec;
      if (typeof s === "string") return parseSpecJson(s, `${shape}/spec-string`);
      return unwrapSpec(s, `${shape}/spec`);
    }
  }
  return value;
}

function parseSpecJson(raw: string, shape: string): unknown {
  try {
    return unwrapSpec(JSON.parse(raw), shape);
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    const pos = /position (\d+)/.exec(detail)?.[1] ?? "?";
    log.warn(
      `The render_ui spec arrived wrapped as ${shape} but its JSON is broken ` +
        `(${raw.length} bytes, error at ${pos}); the bytes were lost in transit`
    );
    return undefined;
  }
}

function validationProtocol(lines: string[]): string {
  return ["[genui-validation]", ...lines, "reply_language=conversation"].join(
    "\n"
  );
}

function formatProcessWarnings(processed: GenuiProcessResult): string[] {
  return processed.warnings.map((warning) => {
    if (warning.kind === "alias" && warning.canonical !== undefined) {
      const separator = warning.path.lastIndexOf(".");
      const canonicalPath = `${
        separator < 0 ? "" : warning.path.slice(0, separator + 1)
      }${warning.canonical}`;
      return warning.message.includes("ignored")
        ? `warning=alias_ignored path=${warning.path} canonical=${canonicalPath}`
        : `warning=alias_normalized path=${warning.path} canonical=${canonicalPath}`;
    }
    if (warning.kind === "unknown-field") {
      return `warning=unknown_field path=${JSON.stringify(
        warning.path
      )} detail=${JSON.stringify(warning.message)}`;
    }
    if (warning.kind === "truncated") {
      return `warning=policy_truncated path=${JSON.stringify(
        warning.path
      )} detail=${JSON.stringify(warning.message)}`;
    }
    return `warning=process detail=${JSON.stringify(warning.message)}`;
  });
}

function formatInlineContentWarnings(spec: GenuiSpec): string[] {
  return collectInlineContentWarnings(spec).map(
    (warning) =>
      `warning=block_markdown path=${warning.path} kind=${warning.kind} replacement=${warning.replacement}`
  );
}

function formatProcessFailure(
  processed: GenuiProcessResult
): string | undefined {
  const chartErrors = processed.errors.filter((error) =>
    /(?:variant is unsupported|kind must be bars, line, or donut|requires data or series|(?:data|series) is required for|(?:\.data|\.series)(?:\[\d+\])?(?:\.(?:data|label|value|color))? must|series is only supported for bars)/.test(
      error
    )
  );
  return chartErrors.length === 0
    ? undefined
    : validationProtocol([
        "status=invalid",
        "error=invalid_chart_fields",
        ...chartErrors.map((error) => `diagnostic=${JSON.stringify(error)}`),
        "next=fix_and_revalidate",
      ]);
}

function processRenderableValue(value: unknown): GenuiProcessResult {
  return processGenuiSpec(value);
}

const RENDER_UI_PARAMETERS: Record<string, unknown> = {
  type: "object",
  properties: {
    spec: {
      type: "object",
      description: [
        "Render a GenUI spec in the tool row.",
        "Use the component vocabulary and fields in the genui skill or system prompt reference.",
        "Deep-validated and repaired by the renderer. Pass the spec as a JSON OBJECT — never as a serialized JSON string.",
      ].join(" "),
      properties: {
        title: {
          type: "string",
          description: "Short title shown as the card banner.",
        },
        gap: {
          type: "number",
          description: "Vertical gap between root items in px.",
        },
        panel: {
          type: "boolean",
          description:
            "Panel-only: renders into the session panel dock instead of the message flow.",
        },
        items: {
          type: "array",
          description: "Root component list (white-listed vocabulary).",
          items: { type: "object" },
        },
      },
    },
  },
  required: ["spec"],
  additionalProperties: false,
};

/**
 * @description The `render_ui` tool
 * @summary Model-facing channel that renders a GenUI spec in the conversation
 * tool row. The repaired spec travels through `meta.presentationMeta`; the
 * client tool-row renderer reads it from the persisted result. Invalid JSON
 * returns a protocol block instead of throwing so the model can retry.
 * @class RenderUiTool
 * @extends GenuiToolBase
 * @category Plugins
 * @memberOf module:harness-genui
 */
export class RenderUiTool extends GenuiToolBase {
  readonly name = "render_ui";
  readonly description =
    "Render an interactive UI card in the conversation tool row by passing a GenUI spec (a white-listed component tree; see the genui skill or the system prompt reference). " +
    "Use it for a standalone UI in the tool result; use a decaf-ui fence for inline reply content, or panel:true for the session panel. Both channels preserve interaction state; choose by placement. Follow the current usage preference and user request. " +
    'The card is interactive client-side (tabs, buttons, inputs, switches); components carrying an "action" field send [genui-action] back to you when the user interacts, and you should re-render the updated UI.';
  readonly parameters = RENDER_UI_PARAMETERS;

  async execute(args: Record<string, any>): Promise<GenuiToolOutput> {
    const processed = processRenderableValue(specOf(args));
    if (processed.spec === null) {
      return {
        content: [
          "[genui-render]",
          "status=invalid",
          "error=invalid_spec",
          "required=items",
          "next=fix_and_retry",
          "reply_language=conversation",
        ].join("\n"),
      };
    }
    if (!isRenderableProcess(processed)) {
      return {
        content: validationProtocol([
          "status=invalid",
          "error=invalid_spec",
          ...processed.errors.map((error) => `diagnostic=${JSON.stringify(error)}`),
          "next=fix_and_revalidate",
        ]),
        isError: false,
        meta: { presentationMeta: null },
      };
    }
    const spec = processed.spec;
    const warnings = formatProcessWarnings(processed);
    return {
      content: [
        "[genui-render]",
        "status=rendered",
        ...(spec.title === undefined ? [] : [`title=${JSON.stringify(spec.title)}`]),
        `rendered=${processed.renderedCount}`,
        "action_feedback=[genui-action]",
        ...warnings,
        "reply_language=conversation",
      ].join("\n"),
      meta: { presentationMeta: spec },
    };
  }
}

/** Canonical name of the GenUI validator model tool. */
export const GENUI_VALIDATE_TOOL_NAME = "validate_decaf_ui";
/** Legacy GenUI validator tool name kept registered as a deprecated alias for one release. */
export const GENUI_VALIDATE_TOOL_LEGACY_NAME = "validate_dsh_ui";
const VALIDATE_LEGACY_PREFIX =
  "Deprecated alias of validate_decaf_ui; kept for one release.";

const VALIDATE_DESCRIPTION =
  "Validate the JSON body of a ```decaf-ui fence BEFORE emitting it — use for non-trivial specs (≥3 nodes or containing a table); skip for trivial ones (≤2 nodes). " +
  'Pass the exact JSON text you are about to put inside the fence as the "spec" argument (a string). ' +
  "Returns a [genui-validation] protocol block with status, diagnostics, next action, and reply_language=conversation. " +
  "When invalid JSON is repairable, repaired_json contains the fixed body; emit it only with next=emit_repaired_fence. " +
  "With next=emit_fence, MUST copy validated_json verbatim into the fence; MUST NOT re-author the checked JSON. " +
  "A warning=unknown_field requires fixing the indicated path and another validation call. " +
  "A warning=block_markdown requires the indicated replacement node and another validation call.";

const VALIDATE_PARAMETERS: Record<string, unknown> = {
  type: "object",
  properties: {
    spec: {
      oneOf: [
        { type: "string", description: "The exact JSON text of the fence body." },
        {
          type: "object",
          description: "The spec object (serialized before validation).",
        },
      ],
      description:
        "The decaf-ui fence body to validate: pass the JSON as a string for an exact check, or as the spec object.",
    },
  },
  required: ["spec"],
  additionalProperties: false,
};

function fenceTextOf(args: unknown): string | null {
  if (typeof args === "string") return args;
  if (typeof args !== "object" || args === null) return null;
  const record = args as Record<string, unknown>;
  const s =
    "spec" in record ? record.spec : "arguments" in record ? record.arguments : undefined;
  if (typeof s === "string") return s;
  if (typeof s === "object" && s !== null) return JSON.stringify(s);
  return null;
}

function bracketCounts(raw: string): {
  "{": number;
  "}": number;
  "[": number;
  "]": number;
} {
  const counts = { "{": 0, "}": 0, "[": 0, "]": 0 };
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString) {
      if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") counts["{"] += 1;
    else if (ch === "}") counts["}"] += 1;
    else if (ch === "[") counts["["] += 1;
    else if (ch === "]") counts["]"] += 1;
  }
  return counts;
}

function bracketDiagnostic(raw: string): string[] {
  const c = bracketCounts(raw);
  const fields = [
    `braces_open=${c["{"]}`,
    `braces_close=${c["}"]}`,
    `brackets_open=${c["["]}`,
    `brackets_close=${c["]"]}`,
  ];
  if (c["{"] !== c["}"]) {
    const d = c["{"] - c["}"];
    fields.push(`brace_delta=${d}`, `brace_action=${d > 0 ? `add:${d}` : `remove:${-d}`}`);
  }
  if (c["["] !== c["]"]) {
    const d = c["["] - c["]"];
    fields.push(
      `bracket_delta=${d}`,
      `bracket_action=${d > 0 ? `add:${d}` : `remove:${-d}`}`
    );
  }
  return fields;
}

const COMMON_CAUSES =
  "likely_causes=unbalanced_delimiters,unescaped_quote,trailing_comma,unterminated_string,unescaped_backslash";

/**
 * @description The `validate_decaf_ui` tool (with the deprecated `validate_dsh_ui` alias)
 * @summary Pure local pre-flight validation for the ```decaf-ui fence channel. It
 * parses the body, runs the shared guard, and reports where the spec breaks so
 * the model can repair before emitting. No LLM, network, or DOM access. The
 * legacy `validate_dsh_ui` name is a second instance of this class whose
 * description carries the deprecation prefix and otherwise behaves identically.
 * @class ValidateGenuiTool
 * @extends GenuiToolBase
 * @category Plugins
 * @memberOf module:harness-genui
 */
export class ValidateGenuiTool extends GenuiToolBase {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, any>;

  constructor(
    private readonly fenceEnabled = true,
    name: string = GENUI_VALIDATE_TOOL_NAME
  ) {
    super();
    this.name = name;
    this.description =
      name === GENUI_VALIDATE_TOOL_LEGACY_NAME
        ? `${VALIDATE_LEGACY_PREFIX} ${VALIDATE_DESCRIPTION}`
        : VALIDATE_DESCRIPTION;
    this.parameters = VALIDATE_PARAMETERS;
  }

  async execute(args: Record<string, any>): Promise<GenuiToolOutput> {
    const raw = fenceTextOf(args);
    if (raw === null || raw.trim() === "") {
      return {
        content: validationProtocol([
          "status=invalid",
          "error=missing_spec",
          "next=provide_spec",
        ]),
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      const repaired = completeFenceJson(raw);
      if (repaired?.unconsumedText !== undefined) {
        return {
          content: validationProtocol([
            "status=invalid",
            "error=unconsumed_content",
            ...bracketDiagnostic(raw),
            "required=close_fence_before_following_content",
            "preserve_unconsumed_content=true",
            "next=fix_and_revalidate",
          ]),
        };
      }
      if (repaired !== null) {
        const repairedValue = JSON.parse(repaired.text) as unknown;
        const processed = processRenderableValue(repairedValue);
        const chartFailure = formatProcessFailure(processed);
        if (chartFailure !== undefined) return { content: chartFailure };
        if (processed.spec !== null && processed.errors.length === 0) {
          const warnings = formatProcessWarnings(processed);
          const inlineWarnings = formatInlineContentWarnings(processed.spec);
          const requiresCorrection =
            inlineWarnings.length > 0 ||
            processed.warnings.some((warning) => warning.kind === "unknown-field");
          return {
            content: `${validationProtocol([
              "status=invalid",
              "error=invalid_json",
              `detail=${JSON.stringify(detail)}`,
              ...bracketDiagnostic(raw),
              ...warnings,
              ...inlineWarnings,
              "repair=applied",
              `repair_count=${repaired.repairs}`,
              requiresCorrection
                ? "next=fix_and_revalidate"
                : "next=emit_repaired_fence",
            ])}\nrepaired_json:\n\`\`\`\n${repaired.text}\n\`\`\``,
          };
        }
      }
      return {
        content: validationProtocol([
          "status=invalid",
          "error=invalid_json",
          `detail=${JSON.stringify(detail)}`,
          ...bracketDiagnostic(raw),
          "repair=failed",
          COMMON_CAUSES,
          "next=fix_and_revalidate",
        ]),
      };
    }
    const processed = processRenderableValue(parsed);
    const chartFailure = formatProcessFailure(processed);
    if (chartFailure !== undefined) return { content: chartFailure };
    if (processed.spec === null || processed.errors.length > 0) {
      const dropped = droppedNodeFailure(processed, parsed);
      return {
        content:
          dropped === undefined
            ? validationProtocol([
                "status=invalid",
                "error=invalid_spec",
                ...(processed.errors.length === 0
                  ? ["required=items", "node_types=whitelist"]
                  : processed.errors.map((error) => `diagnostic=${JSON.stringify(error)}`)),
                "next=fix_and_revalidate",
              ])
            : validationProtocol([
                "status=invalid",
                ...dropped,
                "next=fix_and_revalidate",
              ]),
      };
    }
    const warnings = formatProcessWarnings(processed);
    const inlineWarnings = formatInlineContentWarnings(processed.spec);
    const requiresCorrection =
      inlineWarnings.length > 0 ||
      processed.warnings.some((warning) => warning.kind === "unknown-field");
    const verdict = validationProtocol([
      "status=valid",
      `rendered=${processed.renderedCount}`,
      ...warnings,
      ...inlineWarnings,
      requiresCorrection ? "next=fix_and_revalidate" : "next=emit_fence",
    ]);
    return {
      content:
        !requiresCorrection && this.fenceEnabled
          ? `${verdict}\nvalidated_json:\n\`\`\`\n${JSON.stringify(
              processed.spec
            )}\n\`\`\``
          : verdict,
    };
  }
}
