/**
 * @module harness-usage/ui/helpers/export
 * @description The calls as a CSV or JSON file.
 */
import { summarizeCostRows, type HarnessCostRow } from "@decaf-ts/harness-core/ui/common";

/** Columns of the CSV, in a fixed order that other tools can rely on. */
const COLUMNS = [
  "id",
  "createdAt",
  "projectId",
  "taskId",
  "agentId",
  "runId",
  "sessionId",
  "stepId",
  "provider",
  "model",
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheWriteTokens",
  "totalCost",
  "currency",
] as const satisfies readonly (keyof HarnessCostRow)[];

/** A cell a spreadsheet would run as a formula (OWASP "CSV Injection"). */
const FORMULA = /^\s*[=+\-@\t\r]/;

/**
 * One value as a CSV cell. An apostrophe before a formula makes it text; then the cell is quoted as RFC 4180 says.
 */
function cell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const raw = value instanceof Date ? value.toISOString() : String(value);
  const text = FORMULA.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @description The calls as CSV, one line for each
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @return {string} the text, with its header.
 * @function usageCsv
 */
export function usageCsv(rows: readonly HarnessCostRow[]): string {
  return [COLUMNS.join(","), ...rows.map((row) => COLUMNS.map((column) => cell(row[column])).join(","))].join("\r\n");
}

/**
 * @description The calls as JSON, with the totals of each currency and the moment of the export
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @return {string} the text.
 * @function usageJson
 */
export function usageJson(rows: readonly HarnessCostRow[]): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), totals: summarizeCostRows(rows), rows }, null, 2);
}

/**
 * @description Downloads the calls
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"csv"|"json"} format - format of the file.
 * @return {void}
 * @function downloadUsage
 */
export function downloadUsage(rows: readonly HarnessCostRow[], format: "csv" | "json"): void {
  const [mime, content] = format === "json" ? ["application/json", usageJson(rows)] : ["text/csv", usageCsv(rows)];
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `harness-usage-${new Date().toISOString().replace(/[:.]/g, "-")}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
