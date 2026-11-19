/**
 * @description Format a harness timestamp for display
 * @summary Accepts a `Date` or a string accepted by the `Date` constructor and
 * formats it with `Intl.DateTimeFormat` using the `medium` date style and
 * `short` time style.
 * Returns an empty string for `null`, `undefined`, an empty string, or an
 * unparseable date. When `locale` is omitted or invalid, the runtime default
 * locale is used.
 * @param {string | Date | null | undefined} value - the timestamp to format.
 * @param {string} [locale] - optional BCP 47 locale for the output.
 * @returns {string} the localized date/time, or an empty string when there is
 * nothing valid to format.
 * @function formatTimestamp
 * @category Client
 */
export function formatTimestamp(
  value: string | Date | null | undefined,
  locale?: string,
): string {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  };
  try {
    return new Intl.DateTimeFormat(locale || undefined, options).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }
}
