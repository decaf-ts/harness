/**
 * @module harness-office/backend/tools/office-recalculate.tool
 * @summary `office_recalculate` tool: recalculate every formula of a workbook
 * and save the refreshed workbook in the office output store.
 */
import { basename, extname } from "node:path";
import type {
  OfficeFileValue,
  OfficeRecalculationFormat,
} from "../../shared/contracts";
import { OfficeValidationError } from "../../shared/errors";
import {
  RECALCULATION_FORMATS,
  checkParameterNames,
  checkRecalculationArguments,
  inputFamily,
} from "../../shared/formats";
import { OfficeToolBase, type OfficeToolOutput } from "./base";

const NAME = "office_recalculate";

const DESCRIPTION =
  "Recalculate every formula of an xls, xlsx, or ods workbook and save formulas with refreshed cached results. The source is never modified; the output workbook is returned as a path in the office output store.";

const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  properties: {
    input: {
      type: "string",
      description: "Path to an xls, xlsx, or ods workbook inside the workspace; not modified.",
    },
    format: {
      type: "string",
      enum: RECALCULATION_FORMATS,
      description: "Output workbook format.",
    },
  },
  required: ["input", "format"],
} as const;

const DECLARED: Readonly<Record<string, readonly string[]>> = {
  office_render: ["input", "pages", "sheet", "range", "dpi", "renderer"],
  office_convert: ["input", "format", "sheet"],
  office_recalculate: ["input", "format"],
};

interface RecalculateArgs {
  input: string;
  format: OfficeRecalculationFormat;
}

function normalize(args: Record<string, any>): RecalculateArgs {
  const input = args.input;
  if (typeof input !== "string" || input.trim() === "") {
    throw new OfficeValidationError("office_recalculate requires an input path");
  }
  const format = args.format;
  if (
    typeof format !== "string" ||
    !(RECALCULATION_FORMATS as readonly string[]).includes(format)
  ) {
    throw new OfficeValidationError(
      `format must be one of ${RECALCULATION_FORMATS.join(", ")}`
    );
  }
  return { input, format: format as OfficeRecalculationFormat };
}

function stemOf(path: string): string {
  const name = basename(path);
  const extension = extname(name);
  const stem = extension.length > 0 ? name.slice(0, -extension.length) : name;
  return stem.length > 0 ? stem : "workbook";
}

/**
 * @description Model-facing `office_recalculate` tool.
 * @class OfficeRecalculateTool
 * @extends OfficeToolBase
 */
export class OfficeRecalculateTool extends OfficeToolBase {
  readonly name = NAME;
  readonly description = DESCRIPTION;
  readonly parameters = PARAMETERS;

  /**
   * @description Recalculate the workbook and save the output.
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {object} [execution] - per-call context.
   * @returns {Promise<OfficeToolOutput>} the structured file result.
   */
  async execute(
    args: Record<string, any>,
    execution?: {
      sessionId?: string;
      workspaceRoot?: string;
      workingDirectory?: string;
      signal?: AbortSignal;
    }
  ): Promise<OfficeToolOutput> {
    try {
      checkParameterNames(NAME, args, DECLARED);
      const normalized = normalize(args);
      inputFamily("recalculate", normalized.input);
      checkRecalculationArguments(normalized);
      const workspace = this.workspaceFor(execution);
      const source = await workspace.read(
        normalized.input,
        this.deps.maxInputBytes,
        execution?.signal
      );
      const owner = this.ownerFor(execution);
      const stem = stemOf(source.path);
      const result = await this.deps.kit.recalculate({
        extension: source.extension as "xls" | "xlsx" | "ods",
        bytes: source.bytes,
        format: normalized.format,
        owner,
        name: `${stem}.${normalized.format}`,
        signal: execution?.signal,
      });
      const value: OfficeFileValue = {
        operation: "recalculate",
        path: source.path,
        file: result.path,
        format: normalized.format,
        bytes: result.bytes,
        ...(result.pageCount === undefined ? {} : { pageCount: result.pageCount }),
        missingFonts: result.missingFonts,
      };
      return this.ok(value);
    } catch (error: unknown) {
      return this.fail(
        error,
        "recalculate",
        typeof args?.input === "string" ? args.input : undefined
      );
    }
  }
}
