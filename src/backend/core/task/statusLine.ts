/**
 * @module harness/core/task/statusLine
 * @description What the last line of a report says about the end of the work, and
 * what the last line of a review says about its verdict.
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

/**
 * @description What a review decided, read from the last line of its text.
 * @summary `approve` carries the text; `changes` carries the reason in one sentence and
 * the text; `missing` means no verdict line was found.
 * @typedef {object} ReviewVerdict
 * @category Tasks
 */
export type ReviewVerdict =
  | { verdict: "approve"; text: string }
  | { verdict: "changes"; reason: string; text: string }
  | { verdict: "missing"; text: string };

const STATUS_LINE =
  /^[\s*_`]*STATUS[\s*_`]*:[\s*_`]*(DONE|BLOCKED|QUESTION)[\s*_`]*(?:[-–—:]\s*([\s\S]*))?$/i;

const VERDICT_LINE =
  /^[\s*_`]*VERDICT[\s*_`]*:[\s*_`]*(APPROVE|CHANGES)[\s*_`]*(?:[-–—:]\s*([\s\S]*))?$/i;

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
 * The last line of a text that is not only marks, trimmed; `undefined` when there is none.
 */
function lastContentLine(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const trimmed = lines[index].trim();
    if (isMarkOnly(trimmed)) continue;
    return trimmed;
  }
  return undefined;
}

/** The last content line with the marks at both ends and around the label taken away. */
function cleanLabelLine(raw: string): string {
  return raw
    .replace(/^[\s*_`>]+/, "")
    .replace(/[\s*_`>]+$/, "")
    .trim();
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
  const raw = lastContentLine(report);
  if (!raw) return { status: "missing", report };
  const match = STATUS_LINE.exec(cleanLabelLine(raw));
  if (!match) return { status: "missing", report };
  const kind = match[1].toUpperCase();
  if (kind === "DONE") return { status: "done", report };
  const reason = (match[2] ?? "").trim();
  if (!reason) return { status: "missing", report };
  return { status: kind === "BLOCKED" ? "blocked" : "question", reason, report };
}

/**
 * @description Read the verdict a review declares on its last line that is not only marks.
 * @summary The same reading of the last line as {@link readStatusLine}: the marks at both
 * ends and around `VERDICT:` and the word are taken away, marks inside the reason stay. It is
 * matched against `VERDICT: APPROVE` and `VERDICT: CHANGES - <reason>`. `CHANGES` with no
 * reason reads as `missing`.
 * @param {string} text - the whole review text.
 * @returns {ReviewVerdict} the verdict, with the whole text as its text.
 * @function readVerdict
 * @category Tasks
 */
export function readVerdict(text: string): ReviewVerdict {
  const whole = typeof text === "string" ? text : "";
  const raw = lastContentLine(whole);
  if (!raw) return { verdict: "missing", text: whole };
  const match = VERDICT_LINE.exec(cleanLabelLine(raw));
  if (!match) return { verdict: "missing", text: whole };
  const kind = match[1].toUpperCase();
  if (kind === "APPROVE") return { verdict: "approve", text: whole };
  const reason = (match[2] ?? "").trim();
  if (!reason) return { verdict: "missing", text: whole };
  return { verdict: "changes", reason, text: whole };
}
