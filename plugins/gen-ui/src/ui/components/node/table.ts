import { isTableGroupHeaderRow } from '../../../shared/genui/table-details';
import type { GenuiBlockState } from '../../helpers/render-context';

/**
 * @description Pure view helpers of the GenUI `table` node
 * @summary Reads numbers with the same currency rule as the table total (`numericCell`, which uses
 * `moneyCell`), adds the `k`/`m`/`b`, `万`/`亿` and `%` decorations, compares text through the
 * current locale, keeps empty cells last in both directions, groups rows under `group` header rows
 * and numbers the rows as shown. The component keeps the interaction state (sort, folded groups,
 * open details) and passes it here.
 * @module harness-genui/ui/components/node/table
 */

/** Sort direction: `1` ascending, `-1` descending. */
export type TableSortDirection = 1 | -1;

/** A column and direction a table is sorted by. */
export interface TableSort {
  column: number;
  dir: TableSortDirection;
}

/** One body row with the index it had in the full, unfiltered table. */
export interface TableEntry {
  row: unknown[];
  index: number;
}

/** Rows under a group header row, or under `null` for rows before the first group header. */
export interface TableSection {
  header: TableEntry | null;
  children: TableEntry[];
}

/** A displayed entry with its row number, counted over the shown rows only. */
export interface TableNumberedEntry extends TableEntry {
  number: number;
}

/** A section as drawn: whether it is open and its numbered children. */
export interface TableSectionView {
  header: TableEntry | null;
  children: TableNumberedEntry[];
  open: boolean;
}

/** The cell readers the table view needs from the block state. */
export type TableCellState = Pick<GenuiBlockState, 'numericCell' | 'resolveCell'>;

/**
 * @description Read a table cell as a sortable number
 * @summary Plain numbers, `1,234`, `1 234` (spaces, no-break spaces and full-width commas are
 * stripped before the reader; an ASCII comma stays, so money keeps its decimal comma), `1.2k`/`3M`/`2b`,
 * `3.5万`/`2亿`, `0.3%` and money cells are read by value; money goes through
 * {@link GenuiBlockState.numericCell} so the table and its total share one reader. Text, empty
 * cells and missing values return `NaN`.
 * @param {unknown} cell The cell value.
 * @param {TableCellState} state The block state cell readers.
 * @return {number} The numeric value, or `NaN`.
 */
export function parseSortableNumber(cell: unknown, state: Pick<TableCellState, 'numericCell'>): number {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : Number.NaN;
  if (typeof cell !== 'string') return state.numericCell(cell) ?? Number.NaN;
  let text = cell.trim();
  if (text === '') return Number.NaN;
  let multiplier = 1;
  if (text.endsWith('%')) text = text.slice(0, -1).trim();
  if (text.endsWith('万')) {
    multiplier = 10_000;
    text = text.slice(0, -1).trim();
  } else if (text.endsWith('亿')) {
    multiplier = 100_000_000;
    text = text.slice(0, -1).trim();
  } else {
    const unit = /[kmb]$/i.exec(text)?.[0]?.toLowerCase();
    if (unit !== undefined) {
      multiplier = unit === 'k' ? 1e3 : unit === 'm' ? 1e6 : 1e9;
      text = text.slice(0, -1).trim();
    }
  }
  const value = state.numericCell(text.replace(/[，\s]/g, ''));
  return value === undefined ? Number.NaN : value * multiplier;
}

/**
 * @description Compare two table cells for sorting
 * @summary Empty cells always sort last, in both directions. Numbers compare by value (via
 * {@link parseSortableNumber}) and come before text; mixed cells are deterministic. Text compares
 * through the given locale.
 * @param {unknown} a First cell.
 * @param {unknown} b Second cell.
 * @param {TableSortDirection} dir `1` ascending, `-1` descending.
 * @param {TableCellState} state The block state cell readers.
 * @param {string} locale Locale tag for the text comparison; `''` uses the runtime default.
 * @return {number} Negative when `a` comes first, positive when `b` does, `0` when equal.
 */
export function compareTableCells(
  a: unknown,
  b: unknown,
  dir: TableSortDirection,
  state: TableCellState,
  locale: string
): number {
  const aText = state.resolveCell(a).trim();
  const bText = state.resolveCell(b).trim();
  const aEmpty = aText === '';
  const bEmpty = bText === '';
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  const an = parseSortableNumber(a, state);
  const bn = parseSortableNumber(b, state);
  const aNum = Number.isFinite(an);
  const bNum = Number.isFinite(bn);
  if (aNum && bNum && an !== bn) return (an - bn) * dir;
  if (aNum !== bNum) return aNum ? -dir : dir;
  const order = aText.localeCompare(bText, locale === '' ? undefined : locale);
  return order === 0 ? 0 : order * dir;
}

/**
 * @description Filter the table rows by the text of the `filter` field
 * @summary Keeps the original row index on every entry; an empty needle keeps every row.
 * @param {unknown[][]} rows Table body rows.
 * @param {string} needle Lower-cased filter text, may carry surrounding spaces.
 * @param {number|undefined} filterColumn Column the filter applies to, or every column.
 * @param {Pick<TableCellState, 'resolveCell'>} state The block state cell reader.
 * @return {TableEntry[]} The matching entries with their original indexes.
 */
export function tableEntries(
  rows: unknown[][],
  needle: string,
  filterColumn: number | undefined,
  state: Pick<TableCellState, 'resolveCell'>
): TableEntry[] {
  const entries = rows.map((row, index) => ({ row, index }));
  const text = needle.trim().toLowerCase();
  if (text === '') return entries;
  return entries.filter(({ row }) =>
    (filterColumn === undefined ? row : [row[filterColumn]]).some((cell) =>
      state.resolveCell(cell).toLowerCase().includes(text)
    )
  );
}

/**
 * @description Split the filtered entries into group sections
 * @summary With `types[0] === "group"`, a row whose first cell is filled and whose other cells are
 * empty opens a section; the rows after it are its children. Rows before the first group header go
 * into a headerless section.
 * @param {readonly TableEntry[]} entries Filtered entries.
 * @param {readonly unknown[]|undefined} types Column types of the table.
 * @return {TableSection[]} Sections in display order.
 */
export function groupTableSections(entries: readonly TableEntry[], types: readonly unknown[] | undefined): TableSection[] {
  const sections: TableSection[] = [];
  for (const entry of entries) {
    if (isTableGroupHeaderRow(entry.row, types)) {
      sections.push({ header: entry, children: [] });
      continue;
    }
    if (sections.length === 0) sections.push({ header: null, children: [] });
    sections[sections.length - 1]!.children.push(entry);
  }
  return sections;
}

/**
 * @description Sort the children of each section without moving the group headers
 * @param {readonly TableSection[]} sections Sections in display order.
 * @param {TableSort|null} sort Active sort, or `null` to keep the row order.
 * @param {TableCellState} state The block state cell readers.
 * @param {string} locale Locale tag for the text comparison.
 * @return {TableSection[]} The sections with sorted children.
 */
export function sortTableSections(
  sections: readonly TableSection[],
  sort: TableSort | null,
  state: TableCellState,
  locale: string
): TableSection[] {
  if (sort === null) return sections.map((section) => ({ header: section.header, children: [...section.children] }));
  return sections.map((section) => ({
    header: section.header,
    children: [...section.children].sort((a, b) =>
      compareTableCells(a.row[sort.column], b.row[sort.column], sort.dir, state, locale)
    ),
  }));
}

/**
 * @description Mark a group closed and number the rows that are shown
 * @summary A group header keeps its own original row index as the collapse key, so the folded
 * state stays with the group through filtering and sorting. Numbers count the rows shown in display
 * order; a child of a closed group gets `0`.
 * @param {readonly TableSection[]} sections Sections in display order.
 * @param {ReadonlySet<number>} collapsed Original indexes of the closed group header rows.
 * @return {TableSectionView[]} Sections ready for the template.
 */
export function viewTableSections(
  sections: readonly TableSection[],
  collapsed: ReadonlySet<number>
): TableSectionView[] {
  let number = 0;
  return sections.map((section) => {
    const open = section.header === null || !collapsed.has(section.header.index);
    return {
      header: section.header,
      open,
      children: section.children.map((child) => ({ ...child, number: open ? ++number : 0 })),
    };
  });
}
