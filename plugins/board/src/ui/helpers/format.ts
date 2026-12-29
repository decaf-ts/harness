/**
 * @module harness-board/ui/helpers/format
 * @description Small text formatters of the board screens.
 */

/** Minimal translation reader of the formatters. */
export interface Translator {
  instant(key: string, params?: Record<string, unknown>): string;
}

/**
 * @description Short identifier of a task
 * @summary The first eight characters of the id, or the whole id when it is shorter.
 * @param {string} id - the task id.
 * @return {string} the short identifier.
 * @function shortId
 */
export function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

/**
 * @description Time ago in the unit of the board
 * @param {number} value - epoch milliseconds.
 * @param {Translator} [translate] - translates the unit keys `harness.board.time.*`.
 * @return {string} the compact time ago, or `—` for a value that is not a number.
 * @function relativeTime
 */
export function relativeTime(
  value: number,
  translate?: Translator
): string {
  if (!Number.isFinite(value)) return "—";
  const key = (name: string): string =>
    translate ? translate.instant(name) : name;
  const delta = Math.max(0, Date.now() - value);
  const minutes = Math.floor(delta / 60000);
  if (minutes < 1) return key("harness.board.time.now");
  if (minutes < 60) return `${minutes}${key("harness.board.time.minutes")}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}${key("harness.board.time.hours")}`;
  const days = Math.floor(hours / 24);
  return `${days}${key("harness.board.time.days")}`;
}
