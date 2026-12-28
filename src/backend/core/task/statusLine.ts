/**
 * @module harness/core/task/statusLine
 * @description What the last line of a report says about the end of the work.
 */

/**
 * @description How the agent ended its work, read from the last line of its report.
 * @summary `done` carries the report; `blocked` and `question` carry the reason and the report;
 * `missing` means no status line was found.
 * @typedef {object} TaskEnding
 * @category Tasks
 */
export type TaskEnding =
  | { status: "done"; report: string }
  | { status: "blocked" | "question"; reason: string; report: string }
  | { status: "missing"; report: string };

const STATUS_LINE =
  /^[\s*_`]*STATUS[\s*_`]*:[\s*_`]*(DONE|BLOCKED|QUESTION)[\s*_`]*(?:[-–—:]\s*([\s\S]*))?$/i;

/**
 * Whether a trimmed line carries only marks of the document: empty, a code fence with or
 * without a language, a rule or a quote marker.
 */
function isMarkOnly(line: string): boolean {
  if (!line) return true;
  if (/^(?:`{3,}|~{3,})\s*[\w#+.-]*$/.test(line)) return true;
  return /^[\s*_`>~=-]+$/.test(line);
}

/**
 * @description Read the ending a report declares on its last line that is not only marks.
 * @summary Lines are read from the end; empty lines and lines made only of marks (a code fence
 * with or without a language, `---`, `***`, `>`) are skipped. From the first other line, the
 * marks at both ends (`*`, `_`, backticks, `>`, spaces) and the ones around `STATUS:` and the
 * word are taken away; marks inside the reason stay. It is matched against `STATUS: DONE`,
 * `STATUS: BLOCKED - <reason>` or `STATUS: QUESTION - <reason>`. `BLOCKED` or `QUESTION` with
 * no reason reads as `missing`.
 * @param {string} text - the whole report.
 * @returns {TaskEnding} the ending, with the whole text as its report.
 * @function readStatusLine
 * @category Tasks
 */
export function readStatusLine(text: string): TaskEnding {
  const report = typeof text === "string" ? text : "";
  const lines = report.split(/\r?\n/);
  let raw: string | undefined;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const trimmed = lines[index].trim();
    if (isMarkOnly(trimmed)) continue;
    raw = trimmed;
    break;
  }
  if (!raw) return { status: "missing", report };
  const cleaned = raw
    .replace(/^[\s*_`>]+/, "")
    .replace(/[\s*_`>]+$/, "")
    .trim();
  const match = STATUS_LINE.exec(cleaned);
  if (!match) return { status: "missing", report };
  const kind = match[1].toUpperCase();
  if (kind === "DONE") return { status: "done", report };
  const reason = (match[2] ?? "").trim();
  if (!reason) return { status: "missing", report };
  return { status: kind === "BLOCKED" ? "blocked" : "question", reason, report };
}
