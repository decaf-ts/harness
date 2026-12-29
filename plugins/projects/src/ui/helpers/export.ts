/**
 * @module harness-projects/ui/helpers/export
 * @description The task graph as a Mermaid diagram or a JSON file.
 */
import type { TaskGraphView } from "@decaf-ts/harness-core/ui/common";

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
