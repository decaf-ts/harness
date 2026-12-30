/**
 * @module harness-projects/ui/helpers/export
 * @description The task graph as a Mermaid diagram or a JSON file, and the projects of the month as CSV.
 */
import type { TaskGraphView } from "@decaf-ts/harness-core/ui/common";
import type { ProjectLine } from "@decaf-ts/harness/shared";

/** Columns of the projects CSV, in a fixed order. */
const PROJECT_COLUMNS = [
  "name",
  "key",
  "billingCode",
  "state",
  "folders",
  "openTasks",
  "running",
  "blocked",
  "spend",
  "currency",
  "priceUnknown",
  "budget",
] as const;

/** A cell a spreadsheet would run as a formula (OWASP "CSV Injection"). */
const FORMULA = /^\s*[=+\-@\t\r]/;

/**
 * @description One value as a CSV cell for the projects export
 * @summary An apostrophe before a formula makes it text; then the cell is quoted as RFC 4180 says.
 * @param {unknown} value - the value of the cell.
 * @return {string} the CSV cell.
 * @function projectCell
 */
function projectCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const raw = String(value);
  const text = FORMULA.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @description State of a project as its CSV row names it
 * @param {ProjectLine} line - the project line.
 * @return {("active" | "paused" | "archived")} archived first, then paused, else active.
 * @function projectState
 */
function projectState(line: ProjectLine): "active" | "paused" | "archived" {
  if (line.archivedAt !== undefined) return "archived";
  if (line.pausedAt !== undefined) return "paused";
  return "active";
}

/**
 * @description The projects of the month as CSV, one line for each currency of a project
 * @summary Columns: `name`, `key`, `billingCode`, `state`, `folders`, `openTasks`, `running`,
 * `blocked`, `spend`, `currency`, `priceUnknown` and `budget`. A project with no spend has one line
 * with `0` and no currency; `budget` is its monthly limit when it has one. A cell a spreadsheet
 * would run as a formula is prefixed with an apostrophe.
 * @param {readonly ProjectLine[]} lines - the projects to write.
 * @return {string} the CSV text, with its header, lines separated by CRLF.
 * @function projectsCsv
 */
export function projectsCsv(lines: readonly ProjectLine[]): string {
  const rows: string[] = [PROJECT_COLUMNS.join(",")];
  for (const line of lines) {
    const state = projectState(line);
    const spend = line.spend.length ? line.spend : [{ amount: 0, currency: "" }];
    for (const money of spend) {
      rows.push(
        [
          line.name,
          line.key,
          line.billingCode ?? "",
          state,
          line.folders,
          line.openTasks,
          line.running,
          line.blocked,
          money.amount,
          money.currency,
          line.priceUnknown,
          line.budget?.limit ?? "",
        ]
          .map((value) => projectCell(value))
          .join(",")
      );
    }
  }
  return rows.join("\r\n");
}

/**
 * @description Downloads the projects as `harness-projects-<YYYY-MM>.csv`
 * @summary Uses a temporary anchor and a revoked object URL, as the usage export does.
 * @param {readonly ProjectLine[]} lines - the projects to write.
 * @return {void}
 * @function downloadProjectsCsv
 */
export function downloadProjectsCsv(lines: readonly ProjectLine[]): void {
  const content = projectsCsv(lines);
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `harness-projects-${new Date().toISOString().slice(0, 7)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * @description Escapes a task title for a Mermaid label
 * @summary Entities come first so their `#` and `;` stay intact; a line break becomes a space.
 * @param {string} title - the task title.
 * @return {string} the title safe inside `["..."]`.
 * @function escapeMermaidTitle
 */
function escapeMermaidTitle(title: string): string {
  return title
    .replace(/#/g, "#35;")
    .replace(/"/g, "#quot;")
    .replace(/</g, "#lt;")
    .replace(/>/g, "#gt;")
    .replace(/`/g, "#96;")
    .replace(/\r\n|\r|\n/g, " ");
}

/**
 * @description The task graph as a Mermaid flowchart
 * @summary One node per task, named `t<index>` by its place in `nodes` (never by its id): `-->` for a
 * task and its subtask, and `t<need> -.-> t<task>` for a need, drawn from the need to the task that waits (the reverse of the stored edge).
 * @param {TaskGraphView} view - the graph to write.
 * @return {string} the Mermaid text, starting with `flowchart TD`.
 * @function graphToMermaid
 */
export function graphToMermaid(view: TaskGraphView): string {
  const name = new Map<string, string>();
  view.nodes.forEach((node, index) => name.set(node.id, `t${index}`));
  const lines = ["flowchart TD"];
  for (const node of view.nodes) {
    lines.push(`${name.get(node.id)}["${escapeMermaidTitle(node.title)}"]`);
  }
  for (const edge of view.edges) {
    const from = name.get(edge.from);
    const to = name.get(edge.to);
    if (!from || !to) continue;
    if (edge.kind === "decomposes") lines.push(`${from} --> ${to}`);
    else if (edge.kind === "depends") lines.push(`${to} -.-> ${from}`);
  }
  return `${lines.join("\n")}\n`;
}

/**
 * @description The task graph as JSON
 * @param {TaskGraphView} view - the graph to write.
 * @return {string} the JSON text, indented, with the moment of the export.
 * @function graphJson
 */
export function graphJson(view: TaskGraphView): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), ...view }, null, 2);
}

/**
 * @description Downloads the task graph as a Mermaid or JSON file
 * @param {TaskGraphView} view - the graph to write.
 * @param {"mermaid" | "json"} format - format of the file.
 * @return {void}
 * @function downloadGraph
 */
export function downloadGraph(view: TaskGraphView, format: "mermaid" | "json"): void {
  const [mime, extension, content] =
    format === "json"
      ? ["application/json", "json", graphJson(view)]
      : ["text/plain", "mmd", graphToMermaid(view)];
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `harness-graph-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
