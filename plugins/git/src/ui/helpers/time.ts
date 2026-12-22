/**
 * @module harness-git/ui/helpers/time
 * @description Age of a commit or an operation as the screens word it.
 */

/** Translation key and its parameters, or a plain date when the age is two days or more. */
export interface IGitAge {
  readonly key?: string;
  readonly n?: number;
  readonly date?: string;
}

/**
 * @description Words the age of a moment
 * @param {number} at - the moment in epoch milliseconds.
 * @param {number} [now=Date.now()] - the present.
 * @returns {IGitAge} "just now", minutes, hours, yesterday or the local date.
 */
export function gitAge(at: number, now: number = Date.now()): IGitAge {
  if (!Number.isFinite(at)) return { date: "" };
  const seconds = Math.floor((now - at) / 1000);
  if (seconds < 60) return { key: "harness.git.time.now" };
  if (seconds < 3600) return { key: "harness.git.time.minutes", n: Math.floor(seconds / 60) };
  if (seconds < 86400) return { key: "harness.git.time.hours", n: Math.floor(seconds / 3600) };
  if (seconds < 172800) return { key: "harness.git.time.yesterday" };
  const date = new Date(at);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return { date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` };
}
