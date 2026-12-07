/**
 * @module harness-office/shared/formats
 * @summary Office document families, accepted formats, and input-dependent
 * argument rules shared by the office tools and services.
 */
import type {
  OfficeConversionFormat,
  OfficeDocumentExtension,
  OfficeFamily,
  OfficeImageInputExtension,
  OfficeOperation,
  OfficeRecalculationFormat,
  OfficeWorkbookExtension,
} from "./contracts";
import { OfficeValidationError } from "./errors";

/**
 * @description Document family of each supported extension.
 * @const OFFICE_FAMILIES
 */
export const OFFICE_FAMILIES: Readonly<Record<string, OfficeFamily>> = {
  doc: "text",
  docx: "text",
  odt: "text",
  xls: "spreadsheet",
  xlsx: "spreadsheet",
  ods: "spreadsheet",
  ppt: "presentation",
  pptx: "presentation",
  odp: "presentation",
  pdf: "pdf",
};

/**
 * @description Conversion outputs per input family. A PDF is not convertible.
 * @const CONVERSION_OUTPUTS
 */
export const CONVERSION_OUTPUTS: Readonly<
  Record<Exclude<OfficeFamily, "pdf">, readonly OfficeConversionFormat[]>
> = {
  text: ["pdf", "docx", "odt", "txt"],
  spreadsheet: ["pdf", "xlsx", "ods", "csv"],
  presentation: ["pdf", "pptx", "odp"],
};

/**
 * @description Every conversion output format.
 * @const OUTPUT_FORMATS
 */
export const OUTPUT_FORMATS = [
  "pdf",
  "docx",
  "odt",
  "txt",
  "xlsx",
  "ods",
  "csv",
  "pptx",
  "odp",
] as const satisfies readonly OfficeConversionFormat[];

/**
 * @description Every recalculation output format.
 * @const RECALCULATION_FORMATS
 */
export const RECALCULATION_FORMATS = [
  "xlsx",
  "ods",
] as const satisfies readonly OfficeRecalculationFormat[];

/**
 * @description Extensions accepted by format conversion.
 * @const CONVERT_EXTENSIONS
 */
export const CONVERT_EXTENSIONS: readonly OfficeDocumentExtension[] = [
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "odp",
];

/**
 * @description Extensions accepted by image rendering.
 * @const RENDER_EXTENSIONS
 */
export const RENDER_EXTENSIONS: readonly OfficeImageInputExtension[] = [
  ...CONVERT_EXTENSIONS,
  "pdf",
];

/**
 * @description Extensions accepted by workbook recalculation.
 * @const RECALCULATE_EXTENSIONS
 */
export const RECALCULATE_EXTENSIONS: readonly OfficeWorkbookExtension[] = [
  "xls",
  "xlsx",
  "ods",
];

/**
 * @description Lowercase file extension of a path without its dot.
 * @param {string} path - resolved or model-supplied path.
 * @returns {string} the extension, or an empty string when the name has none.
 * @function extensionOf
 */
export function extensionOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/**
 * @description Document family of an extension.
 * @param {string} extension - lowercase extension without the dot.
 * @returns {OfficeFamily | undefined} the family, or `undefined` when unsupported.
 * @function familyOf
 */
export function familyOf(extension: string): OfficeFamily | undefined {
  return OFFICE_FAMILIES[extension];
}

/**
 * @description Select the document family of an input for one operation.
 * @param {OfficeOperation} operation - requested operation.
 * @param {string} path - input path whose extension names the format.
 * @returns {OfficeFamily} the family the operation accepts.
 * @throws {OfficeValidationError} when the operation does not accept this input.
 * @function inputFamily
 */
export function inputFamily(
  operation: OfficeOperation,
  path: string
): OfficeFamily {
  const extension = extensionOf(path);
  const family = familyOf(extension);
  if (operation === "recalculate") {
    if (family !== "spreadsheet") {
      throw new OfficeValidationError(
        `cannot recalculate "${path}": recalculate accepts xls, xlsx, or ods workbooks`
      );
    }
    return family;
  }
  if (family === undefined || (family === "pdf" && operation === "convert")) {
    const accepted =
      operation === "render"
        ? "doc, docx, odt, xls, xlsx, ods, ppt, pptx, odp, or pdf"
        : "doc, docx, odt, xls, xlsx, ods, ppt, pptx, or odp";
    throw new OfficeValidationError(
      `cannot ${operation} "${path}": ${operation} accepts ${accepted} files`
    );
  }
  return family;
}

/**
 * @description Validate render selections that the tool schema cannot express.
 * @param {object} args - schema-validated call arguments.
 * @param {OfficeFamily} family - input family selected by {@link inputFamily}.
 * @throws {OfficeValidationError} when a selection is misplaced or malformed.
 * @function checkRenderArguments
 */
export function checkRenderArguments(
  args: {
    pages?: readonly number[];
    sheet?: string;
    range?: string;
    dpi?: number;
    renderer?: string;
  },
  family: OfficeFamily
): void {
  if (args.pages !== undefined) {
    if (family === "spreadsheet") {
      throw new OfficeValidationError(
        "pages does not apply to spreadsheets; select sheet and range instead"
      );
    }
    if (
      args.pages.length === 0 ||
      args.pages.some((page) => !Number.isSafeInteger(page) || page < 1) ||
      new Set(args.pages).size !== args.pages.length
    ) {
      throw new OfficeValidationError("pages must list distinct one-based page numbers");
    }
  }
  if (family !== "spreadsheet" && args.sheet !== undefined) {
    throw new OfficeValidationError("sheet applies only to spreadsheets");
  }
  if (args.range !== undefined && args.sheet === undefined) {
    throw new OfficeValidationError("range requires sheet");
  }
  if (args.sheet !== undefined && args.sheet.trim() === "") {
    throw new OfficeValidationError("sheet must be an exact worksheet name");
  }
  if (
    args.dpi !== undefined &&
    (!Number.isSafeInteger(args.dpi) || args.dpi < 24 || args.dpi > 600)
  ) {
    throw new OfficeValidationError("dpi must be an integer from 24 to 600");
  }
  if (args.renderer === "poppler" && family !== "pdf") {
    throw new OfficeValidationError(
      "renderer poppler renders only pdf; omit renderer or choose libreoffice"
    );
  }
}

/**
 * @description Validate conversion formats and worksheet selection.
 * @param {object} args - schema-validated conversion arguments.
 * @param {Exclude<OfficeFamily, "pdf">} family - input family.
 * @throws {OfficeValidationError} when the format or sheet is invalid.
 * @function checkConversionArguments
 */
export function checkConversionArguments(
  args: { input: string; format: string; sheet?: string },
  family: Exclude<OfficeFamily, "pdf">
): void {
  const accepted = CONVERSION_OUTPUTS[family];
  if (!(accepted as readonly string[]).includes(args.format)) {
    throw new OfficeValidationError(
      `cannot convert "${args.input}" to ${args.format}: this file converts to ${accepted.join(", ")}`
    );
  }
  if (args.sheet !== undefined && args.format !== "csv") {
    throw new OfficeValidationError("sheet applies only to CSV conversion");
  }
  if (args.sheet !== undefined && args.sheet.trim() === "") {
    throw new OfficeValidationError("sheet must be an exact worksheet name");
  }
}

/**
 * @description Validate a recalculation format.
 * @param {object} args - schema-validated recalculation arguments.
 * @throws {OfficeValidationError} when the format is not a workbook output.
 * @function checkRecalculationArguments
 */
export function checkRecalculationArguments(args: {
  input: string;
  format: string;
}): void {
  if (!(RECALCULATION_FORMATS as readonly string[]).includes(args.format)) {
    throw new OfficeValidationError(
      `cannot recalculate "${args.input}" to ${args.format}: recalculate writes ${RECALCULATION_FORMATS.join(" or ")}`
    );
  }
}

/**
 * @description Reject argument keys the called tool does not declare.
 * @param {string} tool - called tool name.
 * @param {object} args - call arguments.
 * @param {Object} declared - parameter
 * names of every office tool.
 * @throws {OfficeValidationError} naming the undeclared key and its owners.
 * @function checkParameterNames
 */
export function checkParameterNames(
  tool: string,
  args: Record<string, unknown>,
  declared: Readonly<Record<string, readonly string[]>>
): void {
  for (const key of Object.keys(args)) {
    if ((declared[tool] ?? []).includes(key)) continue;
    const owners = Object.keys(declared).filter((other) =>
      declared[other].includes(key)
    );
    throw new OfficeValidationError(
      owners.length === 0
        ? `${tool} does not accept ${key}`
        : `${key} applies only to ${owners.join(" or ")}`
    );
  }
}
