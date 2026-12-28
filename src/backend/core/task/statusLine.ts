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
  /^STATUS:\s*(DONE|BLOCKED|QUESTION)\b\s*(?:[-–—:]\s*(.*))?$/i;

/**
 * @description Read the ending a report declares on its last non-empty line.
 * @summary The line is taken without `*`, backticks and `>` around its ends (an asterisk
 * inside the reason is kept) and matched against `STATUS: DONE`, `STATUS: BLOCKED - <reason>`
 * or `STATUS: QUESTION - <reason>`. `BLOCKED` or `QUESTION` with no reason reads as `missing`.
 * @param {string} text - the whole report.
 * @returns {TaskEnding} the ending, with the whole text as its report.
 * @function readStatusLine
 * @category Tasks
 */
export function readStatusLine(text: string): TaskEnding {
  const report = typeof text === "string" ? text : "";
  const line = report
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .reverse()
    .find((entry) => entry.length > 0);
  if (!line) return { status: "missing", report };
  const cleaned = line
    .replace(/^[\s>*`]+/, "")
    .replace(/[\s*`]+$/, "")
    .trim();
  const match = STATUS_LINE.exec(cleaned);
  if (!match) return { status: "missing", report };
  const kind = match[1].toUpperCase();
  if (kind === "DONE") return { status: "done", report };
  const reason = (match[2] ?? "").trim();
  if (!reason) return { status: "missing", report };
  return { status: kind === "BLOCKED" ? "blocked" : "question", reason, report };
}
