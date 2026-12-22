/**
 * @module harness-terminal/ui/helpers/terminal-links
 * @description Web addresses printed by programs.
 * @summary Finds the `http` and `https` addresses of a terminal row and opens one only on Ctrl or
 * Cmd with a click, so a plain click still selects text.
 */

const ADDRESS = /\bhttps?:\/\/[^\s"'<>[\]{}|\\^`]+/gi;

/** One address of a row, with the 1-based cells the emulator asks for. */
export interface TerminalLink {
  readonly text: string;
  readonly range: {
    readonly start: { x: number; y: number };
    readonly end: { x: number; y: number };
  };
}

/** What is read of a buffer row. */
export interface TerminalBufferLine {
  /** Whether the row continues the one above. */
  readonly isWrapped?: boolean;
  translateToString(trim?: boolean): string;
}

/** Drops the final dots and commas and the closing parentheses that wrap an address. */
function trimAddress(address: string): string {
  let text = address;
  for (;;) {
    const last = text.at(-1);
    const unbalanced = last === ")" && text.split(")").length > text.split("(").length;
    if (last !== "." && last !== "," && !unbalanced) return text;
    text = text.slice(0, -1);
  }
}

/**
 * @description Finds the addresses of one line, wrapped or not
 * @param {string|string[]} line - text of the row, or of every row the line wraps over.
 * @param {number} row - 1-based buffer row of the first of them.
 * @returns {TerminalLink[]} the addresses in order.
 */
export function terminalLinks(line: string | readonly string[], row: number): TerminalLink[] {
  const rows = typeof line === "string" ? [line] : line;
  const cell = (index: number): { x: number; y: number } => {
    let y = 0;
    while (y < rows.length - 1 && index >= rows[y].length) index -= rows[y++].length;
    return { x: index + 1, y: row + y };
  };
  return [...rows.join("").matchAll(ADDRESS)].map((match) => {
    const text = trimAddress(match[0]);
    return {
      text,
      range: { start: cell(match.index), end: cell(match.index + text.length - 1) },
    };
  });
}

/**
 * @description Finds the addresses that touch one row, joining the rows a line wraps over
 * @param {function(number): (TerminalBufferLine|undefined)} read - buffer row by 0-based index.
 * @param {number} row - 1-based buffer row the emulator asked about.
 * @returns {TerminalLink[]} the addresses, whole, in order.
 */
export function rowLinks(
  read: (index: number) => TerminalBufferLine | undefined,
  row: number
): TerminalLink[] {
  let first = row - 1;
  while (first > 0 && read(first)?.isWrapped) first--;
  const rows: string[] = [];
  for (let index = first; ; index++) {
    const line = read(index);
    if (!line) break;
    const wraps = read(index + 1)?.isWrapped === true;
    rows.push(line.translateToString(!wraps));
    if (!wraps) break;
  }
  return terminalLinks(rows, first + 1).filter(
    (link) => link.range.start.y <= row && link.range.end.y >= row
  );
}

/**
 * @description Opens an address from a click
 * @param {object} event - the click; needs Ctrl or Cmd.
 * @param {string} address - the address; only `http` and `https` open.
 * @param {Function} [open] - window opener, replaced by tests.
 * @returns {boolean} whether a tab was opened.
 */
export function openTerminalLink(
  event: { ctrlKey: boolean; metaKey: boolean },
  address: string,
  open: (url: string, target: string, features: string) => unknown = (...args) =>
    window.open(...args)
): boolean {
  if (!event.ctrlKey && !event.metaKey) return false;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  open(url.toString(), "_blank", "noopener,noreferrer");
  return true;
}
