/**
 * @module harness-prompt-studio/shared/spreadsheet
 * @description Pure spreadsheet helpers of Prompt Studio exports: spreadsheet cell neutralisation,
 * CSV serialisation, the minimal XLSX sheet XML parts and safe export file names.
 * @summary A cell a spreadsheet would read as a formula (`=`, `+`, `-`, `@`, a tab or a carriage
 * return at its start) is written with a leading `'` so it is read as text; a cell not starting
 * with one is unchanged. The XLSX writer is a minimal sheet XML: string cells are text cells
 * (`inlineStr`) and number cells are numeric cells (`<v>` without a type); XML 1.0 illegal
 * characters (control characters, U+FFFE, U+FFFF, lone surrogates) are dropped and a text longer
 * than the 32767-character cell limit of Excel is cut with a trailing `…`. CSV starts with a
 * byte-order mark and quotes a field holding `;`, so a spreadsheet in a `;`-separated locale
 * keeps it in one cell. Zipping the parts is the backend's job (`backend/services/xlsx.ts`), so
 * this module stays framework-free.
 */

/** One cell value of an exported table: text, a finite number, or empty. */
export type PromptStudioSpreadsheetCell = string | number | null | undefined;

/** One row of an exported table. */
export type PromptStudioSpreadsheetRow = readonly PromptStudioSpreadsheetCell[];

/** Characters a spreadsheet reads as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Characters outside the safe file-name alphabet. */
const UNSAFE_FILE_CHAR = /[^A-Za-z0-9._-]/g;

/** Longest text one XLSX cell may hold (Excel's cell limit). */
export const PROMPT_STUDIO_XLSX_CELL_MAX = 32767;

/** Visible marker appended to a cell cut at {@link PROMPT_STUDIO_XLSX_CELL_MAX}. */
export const PROMPT_STUDIO_XLSX_CELL_MARKER = "…";

/**
 * @description Neutralise one text cell for CSV and XLSX so a spreadsheet reads it as text
 * @summary A text starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`;
 * any other text stays unchanged.
 * @param {string} value - the text of the cell.
 * @return {string} the text as a spreadsheet reads it as text.
 * @function neutralizeSpreadsheetCell
 */
export function neutralizeSpreadsheetCell(value: string): string {
  const text = value ?? "";
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/**
 * @description Safe stem of an export file name
 * @summary Every character outside `A-Za-z0-9._-` is replaced by `-`, one per character.
 * @param {string} name - the prompt or project name.
 * @return {string} the safe stem.
 * @function promptStudioFileStem
 */
export function promptStudioFileStem(name: string): string {
  return String(name ?? "").replace(UNSAFE_FILE_CHAR, "-");
}

/**
 * @description Local calendar day of a moment as `YYYY-MM-DD`
 * @param {Date} date - the moment.
 * @return {string} the local day key.
 * @function promptStudioLocalDay
 */
export function promptStudioLocalDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * @description Export file name with the safe name and the local date
 * @param {string} name - the prompt or project name.
 * @param {string} suffix - text between the safe name and the date (`""` or `-completions`).
 * @param {string} extension - the file extension without the dot.
 * @param {Date} [date] - the local day of the name; today when absent.
 * @return {string} the file name.
 * @function promptStudioExportFileName
 */
export function promptStudioExportFileName(
  name: string,
  suffix: string,
  extension: string,
  date: Date = new Date()
): string {
  return `${promptStudioFileStem(name)}${suffix}-${promptStudioLocalDay(date)}.${extension}`;
}

/** CSV field: neutralised text, quoted when it holds a delimiter, a quote or a line break. */
function csvField(value: PromptStudioSpreadsheetCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const text = neutralizeSpreadsheetCell(String(value));
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Byte-order mark written at the start of a CSV file so editors read accents correctly. */
const CSV_BOM = "\uFEFF";

/**
 * @description Serialise rows to CSV text
 * @summary Starts with a byte-order mark; one line per row, fields separated by commas, a field
 * quoted when it holds a comma, a semicolon, a quote or a line break (quotes doubled inside); text
 * cells are neutralised so a spreadsheet reads a formula-like text as text, numbers are written
 * as plain decimals.
 * @param {readonly PromptStudioSpreadsheetRow[]} rows - the table rows.
 * @return {string} the CSV text, beginning with a BOM and lines separated by `\n`.
 * @function promptStudioCsv
 */
export function promptStudioCsv(rows: readonly PromptStudioSpreadsheetRow[]): string {
  return `${CSV_BOM}${rows.map((row) => row.map(csvField).join(",")).join("\n")}`;
}

/** Whether a code point is allowed by XML 1.0 (controls, U+FFFE, U+FFFF and lone surrogates are not). */
function isXml10CodePoint(code: number): boolean {
  return (
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0d ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}

/** XML-escaped text without the characters XML 1.0 forbids. */
function xmlText(value: string): string {
  return Array.from(String(value ?? ""))
    .filter((character) => isXml10CodePoint(character.codePointAt(0) as number))
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Cut a cell text to the Excel cell limit, keeping the marker visible and never splitting a surrogate pair. */
function xlsxCellText(value: string): string {
  if (value.length <= PROMPT_STUDIO_XLSX_CELL_MAX) return value;
  let cut = value.slice(0, PROMPT_STUDIO_XLSX_CELL_MAX - PROMPT_STUDIO_XLSX_CELL_MARKER.length);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return `${cut}${PROMPT_STUDIO_XLSX_CELL_MARKER}`;
}

/** XML-escaped attribute value. */
function xmlAttribute(value: string): string {
  return xmlText(value).replace(/"/g, "&quot;");
}

/** Column name of a zero-based column index (`A`, `B`, ..., `AA`). */
function columnName(index: number): string {
  let name = "";
  let current = index;
  while (current >= 0) {
    name = String.fromCharCode(65 + (current % 26)) + name;
    current = Math.floor(current / 26) - 1;
  }
  return name;
}

/**
 * @description Build the XML of one worksheet of the minimal XLSX writer
 * @summary String cells are written as inline text cells (`t="inlineStr"`) after the cell
 * neutralisation; a text longer than 32767 characters is cut with a trailing `…`, and characters
 * XML 1.0 forbids are dropped. Finite number cells are written as numeric cells (`<v>` without a
 * type); empty cells are left out of the row.
 * @param {readonly PromptStudioSpreadsheetRow[]} rows - the table rows.
 * @return {string} the `xl/worksheets/sheet1.xml` document.
 * @function promptStudioWorksheetXml
 */
export function promptStudioWorksheetXml(
  rows: readonly PromptStudioSpreadsheetRow[]
): string {
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
  ];
  rows.forEach((row, rowIndex) => {
    const cells: string[] = [];
    row.forEach((value, columnIndex) => {
      if (value === null || value === undefined || value === "") return;
      const reference = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === "number") {
        if (!Number.isFinite(value)) return;
        cells.push(`<c r="${reference}"><v>${value}</v></c>`);
        return;
      }
      const text = xmlText(xlsxCellText(neutralizeSpreadsheetCell(String(value))));
      cells.push(
        `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`
      );
    });
    parts.push(`<row r="${rowIndex + 1}">${cells.join("")}</row>`);
  });
  parts.push("</sheetData></worksheet>");
  return parts.join("");
}

/** Sheet name safe for a workbook: at most 31 characters and no reserved character. */
function sheetName(value: string): string {
  const clean = String(value ?? "").replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet1";
  return xmlAttribute(clean);
}

/**
 * @description Build the minimal XLSX package parts of one sheet
 * @summary Returns every file of the package as text except the zip container: content types,
 * relationships, the workbook and the worksheet XML. The caller zips them with `fflate`.
 * @param {readonly PromptStudioSpreadsheetRow[]} rows - the table rows.
 * @param {string} [name] - the sheet name; `Sheet1` when absent.
 * @return {Readonly<Record<string, string>>} the package parts by path.
 * @function promptStudioXlsxParts
 */
export function promptStudioXlsxParts(
  rows: readonly PromptStudioSpreadsheetRow[],
  name = "Sheet1"
): Readonly<Record<string, string>> {
  return {
    "[Content_Types].xml": [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
      "</Types>",
    ].join(""),
    "_rels/.rels": [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
      "</Relationships>",
    ].join(""),
    "xl/workbook.xml": [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      `<sheets><sheet name="${sheetName(name)}" sheetId="1" r:id="rId1"/></sheets>`,
      "</workbook>",
    ].join(""),
    "xl/_rels/workbook.xml.rels": [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
      "</Relationships>",
    ].join(""),
    "xl/worksheets/sheet1.xml": promptStudioWorksheetXml(rows),
  };
}
