/**
 * @module harness-office/backend/tools/office-convert.tool
 * @summary `office_convert` tool: convert a document to another format and
 * save the result in the office output store.
 */
import { basename, extname } from "node:path";
import type {
  OfficeConversionFormat,
  OfficeFileValue,
} from "../../shared/contracts";
import { OfficeValidationError } from "../../shared/errors";
import {
  OUTPUT_FORMATS,
  checkConversionArguments,
  checkParameterNames,
  inputFamily,
} from "../../shared/formats";
import { OfficeToolBase, type OfficeToolOutput } from "./base";

const NAME = "office_convert";

const DESCRIPTION =
  "Convert a Word, Excel, PowerPoint, or OpenDocument file to another format. The source is never modified; the converted file is returned as a path in the office output store that the caller may copy into the workspace.";

const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  properties: {
    input: {
      type: "string",
      description:
        "Path to doc, docx, odt, xls, xlsx, ods, ppt, pptx, or odp, inside the workspace; not modified.",
    },
    format: {
      type: "string",
      enum: OUTPUT_FORMATS,
      description:
        "Word: pdf, docx, odt, txt. Excel: pdf, xlsx, ods, csv. PowerPoint: pdf, pptx, odp.",
    },
    sheet: {
      type: "string",
      description:
        "Exact worksheet name for CSV only; required when the workbook has several sheets.",
    },
  },
  required: ["input", "format"],
} as const;

const DECLARED: Readonly<Record<string, readonly string[]>> = {
  office_render: ["input", "pages", "sheet", "range", "dpi", "renderer"],
  office_convert: ["input", "format", "sheet"],
  office_recalculate: ["input", "format"],
};

interface ConvertArgs {
  input: string;
  format: OfficeConversionFormat;
  sheet?: string;
}

function normalize(args: Record<string, any>): ConvertArgs {
  const input = args.input;
  if (typeof input !== "string" || input.trim() === "") {
    throw new OfficeValidationError("office_convert requires an input path");
  }
  const format = args.format;
  if (
    typeof format !== "string" ||
    !(OUTPUT_FORMATS as readonly string[]).includes(format)
  ) {
    throw new OfficeValidationError(
      `format must be one of ${OUTPUT_FORMATS.join(", ")}`
    );
  }
  const sheet = args.sheet;
  if (sheet !== undefined && typeof sheet !== "string") {
    throw new OfficeValidationError("sheet must be a worksheet name");
  }
  return {
    input,
    format: format as OfficeConversionFormat,
    ...(sheet === undefined ? {} : { sheet }),
  };
}

function stemOf(path: string): string {
  const name = basename(path);
  const extension = extname(name);
  const stem = extension.length > 0 ? name.slice(0, -extension.length) : name;
  return stem.length > 0 ? stem : "document";
}

/**
 * @description Model-facing `office_convert` tool.
 * @class OfficeConvertTool
 * @extends OfficeToolBase
 */
export class OfficeConvertTool extends OfficeToolBase {
  readonly name = NAME;
  readonly description = DESCRIPTION;
  readonly parameters = PARAMETERS;

  /**
   * @description Convert the source and save the output.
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
      const family = inputFamily("convert", normalized.input);
      checkConversionArguments(
        normalized,
        family as Exclude<typeof family, "pdf">
      );
      const workspace = this.workspaceFor(execution);
      const source = await workspace.read(
        normalized.input,
        this.deps.maxInputBytes,
        execution?.signal
      );
      const owner = this.ownerFor(execution);
      const stem = stemOf(source.path);
      const result = await this.deps.kit.convertTo({
        extension: source.extension,
        bytes: source.bytes,
        format: normalized.format,
        ...(normalized.sheet === undefined ? {} : { sheet: normalized.sheet }),
        owner,
        name: `${stem}.${normalized.format}`,
        signal: execution?.signal,
      });
      const value: OfficeFileValue = {
        operation: "convert",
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
        "convert",
        typeof args?.input === "string" ? args.input : undefined
      );
    }
  }
}
