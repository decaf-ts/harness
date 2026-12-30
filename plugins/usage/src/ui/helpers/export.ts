/**
 * @module harness-usage/ui/helpers/export
 * @description The calls and the statement of a month as CSV or JSON files.
 */
import { summarizeCostRows, type HarnessCostRow } from "@decaf-ts/harness-core/ui/common";
import type { HarnessCostNames, HarnessCostStatement } from "../transport/cost-client";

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
  "projectName",
  "billingCode",
  "attempt",
] as const;

/** Columns of the statement CSV, in a fixed order. */
const STATEMENT_COLUMNS = [
  "month",
  "project",
  "billingCode",
  "currency",
  "calls",
  "inputTokens",
  "outputTokens",
  "cost",
  "callsWithoutPrice",
] as const;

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

/** Name of a project by its id, or empty when the project has no name in the map. */
function projectNameOf(id: string | undefined, names?: HarnessCostNames | null): string {
  if (!id) return "";
  return names?.projects?.[id]?.name ?? "";
}

/** Billing code of a project by its id, or empty when it has none. */
function billingCodeOf(id: string | undefined, names?: HarnessCostNames | null): string {
  if (!id) return "";
  return names?.projects?.[id]?.billingCode ?? "";
}

/** The try of a call; absent is the first try. */
function attemptOf(row: HarnessCostRow): number {
  return row.attempt ?? 1;
}

/** One call with the project name, its billing code and the try added. */
function callOf(row: HarnessCostRow, names?: HarnessCostNames | null): Record<string, unknown> {
  return {
    ...row,
    projectName: projectNameOf(row.projectId, names),
    billingCode: billingCodeOf(row.projectId, names),
    attempt: attemptOf(row),
  };
}

/** One cell of the calls CSV, by column name. */
function columnOf(row: HarnessCostRow, column: (typeof COLUMNS)[number], names?: HarnessCostNames | null): unknown {
  if (column === "projectName") return projectNameOf(row.projectId, names);
  if (column === "billingCode") return billingCodeOf(row.projectId, names);
  if (column === "attempt") return attemptOf(row);
  return row[column];
}

/** Downloads one file, through a temporary anchor and a revoked object URL. */
function downloadFile(content: string, mime: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * @description The calls as CSV, one line for each
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {HarnessCostNames | null} [names] - names and billing codes of the projects, by id; empty when absent.
 * @return {string} the text, with its header.
 * @function usageCsv
 */
export function usageCsv(rows: readonly HarnessCostRow[], names?: HarnessCostNames | null): string {
  return [
    COLUMNS.join(","),
    ...rows.map((row) => COLUMNS.map((column) => cell(columnOf(row, column, names))).join(",")),
  ].join("\r\n");
}

/**
 * @description The calls as JSON, with the totals of each currency and the moment of the export
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {HarnessCostNames | null} [names] - names and billing codes of the projects, by id; empty when absent.
 * @return {string} the text.
 * @function usageJson
 */
export function usageJson(rows: readonly HarnessCostRow[], names?: HarnessCostNames | null): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      totals: summarizeCostRows(rows),
      rows: rows.map((row) => callOf(row, names)),
    },
    null,
    2
  );
}

/**
 * @description Downloads the calls
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"csv"|"json"} format - format of the file.
 * @param {HarnessCostNames | null} [names] - names and billing codes of the projects, by id; empty when absent.
 * @return {void}
 * @function downloadUsage
 */
export function downloadUsage(
  rows: readonly HarnessCostRow[],
  format: "csv" | "json",
  names?: HarnessCostNames | null
): void {
  const [mime, content] =
    format === "json" ? ["application/json", usageJson(rows, names)] : ["text/csv", usageCsv(rows, names)];
  downloadFile(content, mime, `harness-usage-${new Date().toISOString().replace(/[:.]/g, "-")}.${format}`);
}

/**
 * @description The statement of a month as CSV, one line for each project and currency, with no total
 * @param {HarnessCostStatement} statement - the statement.
 * @return {string} the text, with its header.
 * @function statementCsv
 */
export function statementCsv(statement: HarnessCostStatement): string {
  const lines = statement.lines.map((line) =>
    [
      statement.month,
      line.name ?? line.projectId ?? "",
      line.billingCode ?? "",
      line.currency,
      line.calls,
      line.inputTokens,
      line.outputTokens,
      line.cost,
      line.callsWithoutPrice,
    ]
      .map((value) => cell(value))
      .join(",")
  );
  return [STATEMENT_COLUMNS.join(","), ...lines].join("\r\n");
}

/**
 * @description The statement of a month as JSON
 * @param {HarnessCostStatement} statement - the statement.
 * @return {string} the text.
 * @function statementJson
 */
export function statementJson(statement: HarnessCostStatement): string {
  return JSON.stringify(statement, null, 2);
}

/**
 * @description Downloads the statement of a month
 * @param {HarnessCostStatement} statement - the statement.
 * @param {"csv"|"json"} format - format of the file.
 * @return {void}
 * @function downloadStatement
 */
export function downloadStatement(statement: HarnessCostStatement, format: "csv" | "json"): void {
  const [mime, content] =
    format === "json" ? ["application/json", statementJson(statement)] : ["text/csv", statementCsv(statement)];
  downloadFile(content, mime, `harness-statement-${statement.month}.${format}`);
}
