/**
 * @module harness-browser/ui/helpers/inspect-picks
 * @description The elements picked from one page, and the block the agent reads for them.
 */
import type { IBrowserSelectionItem } from "../../shared/protocol.js";

/** Most elements one composer chip lists; a pick beyond it is refused. */
export const INSPECT_PICK_CAP = 20;

/** The picks of one composer chip; they all come from one page. */
export interface IBrowserPickList {
  readonly url: string;
  readonly items: readonly IBrowserSelectionItem[];
}

/** One row of the chip list. */
export interface IBrowserPickRow {
  readonly name: string;
  readonly code: string;
  readonly page: string;
}

const oneLine = (text: string): string => text.replace(/\s+/gu, " ").trim();

/**
 * @description The picks after one more click.
 * @param {IBrowserPickList | undefined} picks - list the chip holds now.
 * @param {string} url - page the element was picked on.
 * @param {IBrowserSelectionItem} item - picked element.
 * @returns {IBrowserPickList} the new list: appended in click order, unchanged (same `items`) for a
 * listed selector, started over on another page; `full` is true when the cap refused the element.
 * @function accumulatePicks
 */
export function accumulatePicks(
  picks: IBrowserPickList | undefined,
  url: string,
  item: IBrowserSelectionItem
): IBrowserPickList & { readonly full: boolean } {
  const items = picks?.url === url ? picks.items : [];
  if (items.length >= INSPECT_PICK_CAP) return { url, items, full: true };
  if (items.some((existing) => existing.selector === item.selector)) return { url, items, full: false };
  return { url, items: [...items, item], full: false };
}

/**
 * @description The list without the pick at `index`.
 * @param {IBrowserPickList} list - current list.
 * @param {number} index - zero-based row.
 * @returns {IBrowserPickList | null} `null` when that was its last pick.
 * @function withoutPick
 */
export function withoutPick(list: IBrowserPickList, index: number): IBrowserPickList | null {
  const items = list.items.filter((_, at) => at !== index);
  return items.length === 0 ? null : { url: list.url, items };
}

/**
 * @description The fenced `text` block sent to the agent: page URL, then every pick.
 * @summary Page text is untrusted: each value is one line, and the fence is longer than any
 * backtick run inside the block.
 * @param {IBrowserPickList} list - picks of the chip.
 * @returns {string} markdown block.
 * @function inspectReferenceText
 */
export function inspectReferenceText(list: IBrowserPickList): string {
  const lines = list.items.map(
    (item, index) =>
      `${index + 1}. ${[oneLine(item.tag), oneLine(item.selector)].filter(Boolean).join(" ")}\n   Text: ${oneLine(item.text)}`
  );
  const body = [`URL: ${oneLine(list.url)}`, ...lines].join("\n");
  const longest = Math.max(2, ...(body.match(/`+/gu) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}text\n${body}\n${fence}`;
}

/**
 * @description The rows of the chip list.
 * @param {IBrowserPickList} list - picks of the chip.
 * @returns {IBrowserPickRow[]} name (the element text, else its code), `tag · selector` and page.
 * @function pickRows
 */
export function pickRows(list: IBrowserPickList): IBrowserPickRow[] {
  return list.items.map((item) => {
    const code = [item.tag, item.selector].filter(Boolean).join(" · ");
    return { name: item.text || code, code, page: list.url };
  });
}
