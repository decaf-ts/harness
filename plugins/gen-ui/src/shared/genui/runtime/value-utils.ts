/** Shared primitive sanitizers used by the GenUI guard. */

/** Is `value` one of `values`? */
function inEnum<T extends string>(
  value: unknown,
  values: readonly T[]
): value is T {
  return (
    typeof value === "string" && (values as readonly string[]).includes(value)
  );
}

/**
 * @description Truncate a string field to a maximum length
 * @param {unknown} value Candidate value.
 * @param {number} cap Maximum characters.
 * @returns {string|undefined} The truncated string, or `undefined` when not a string.
 * @function
 * @memberOf module:harness-genui
 */
export function str(value: unknown, cap: number): string | undefined {
  return typeof value === "string" ? value.slice(0, cap) : undefined;
}

/**
 * Color field: the value lands in an inline `style` (background/stroke) or
 * THREE.Color. Arbitrary CSS values are an exfiltration channel, so only
 * literal color formats and host design tokens are accepted.
 */
const SAFE_COLOR_RE =
  /^(?:#[\da-fA-F]{3,8}|rgba?\([^)]{0,64}\)|hsla?\([^)]{0,64}\)|var\(--dcfh-[\w-]+(?:,\s*#[0-9a-fA-F]{3,8})?\))$/;

/**
 * @description Validate a color value before it reaches a style or Three.js
 * @summary Accepts hex, rgb/rgba, hsl/hsla, and `--dcfh-*` design tokens only;
 * arbitrary CSS is rejected as an exfiltration channel.
 * @param {unknown} value Candidate color.
 * @returns {string|undefined} The normalized color, or `undefined` when unsafe.
 * @function
 * @memberOf module:harness-genui
 */
export function color(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized.length <= 64 && SAFE_COLOR_RE.test(normalized)
    ? normalized
    : undefined;
}

/**
 * @description Validate an external hyperlink target
 * @summary Keeps only `http(s)` URLs and simple `mailto:` addresses, capped at
 * 2048 characters.
 * @param {unknown} value Candidate href.
 * @returns {string|undefined} The normalized href, or `undefined` when unsafe.
 * @function
 * @memberOf module:harness-genui
 */
export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (normalized.length > 2048) return undefined;
  return /^https?:\/\//i.test(normalized) ||
    /^mailto:[^@\s]+@[^@\s]+$/i.test(normalized)
    ? normalized
    : undefined;
}

/**
 * @description Whether a string contains an ASCII control character
 * @param {string} value The string to inspect.
 * @returns {boolean} `true` for U+0000..U+001F or U+007F.
 * @function
 * @memberOf module:harness-genui
 */
export function hasAsciiControl(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * @description Validate a media source
 * @summary Keeps `http(s)` URLs or same-origin relative paths, rejecting other
 * schemes and protocol-relative `//`/`\\\\` authorities. Control characters are
 * rejected because browsers strip them while parsing URLs.
 * @param {unknown} value Candidate media source.
 * @returns {string|undefined} The normalized source, or `undefined` when unsafe.
 * @function
 * @memberOf module:harness-genui
 */
export function safeMediaSrc(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  // Browsers strip ASCII controls while parsing URLs; do not let a split
  // scheme or authority pass as a harmless relative image path.
  if (hasAsciiControl(value)) return undefined;
  const normalized = value.trim();
  if (normalized === "" || normalized.length > 2048) return undefined;
  if (/^https?:\/\//i.test(normalized)) return normalized;
  if (/^[a-z][a-z0-9+.-]*:/i.test(normalized) || /^[/\\]{2}/.test(normalized))
    return undefined;
  return normalized;
}

/**
 * @description Clamp a finite number into an inclusive range
 * @param {unknown} value Candidate value.
 * @param {number} min Lower bound.
 * @param {number} max Upper bound.
 * @returns {number|undefined} The clamped number, or `undefined` when not finite.
 * @function
 * @memberOf module:harness-genui
 */
export function num(
  value: unknown,
  min: number,
  max: number
): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : undefined;
}

/**
 * @description Truncate and clamp a finite number into an inclusive range
 * @param {unknown} value Candidate value.
 * @param {number} min Lower bound.
 * @param {number} max Upper bound.
 * @returns {number|undefined} The clamped integer, or `undefined` when not finite.
 * @function
 * @memberOf module:harness-genui
 */
export function int(
  value: unknown,
  min: number,
  max: number
): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.trunc(value)))
    : undefined;
}

/**
 * @description Accept a value only when it is one of the allowed strings
 * @param {unknown} value Candidate value.
 * @param {T[]} values Allowed values.
 * @returns {T|undefined} The value, or `undefined` when not allowed.
 * @template T The allowed string union.
 * @function
 * @memberOf module:harness-genui
 */
export function enu<T extends string>(
  value: unknown,
  values: readonly T[]
): T | undefined {
  return inEnum(value, values) ? value : undefined;
}

/**
 * @description Accept a plain object (not an array, not `null`)
 * @param {unknown} value Candidate value.
 * @returns {Record<string, unknown>|undefined} The object, or `undefined`.
 * @function
 * @memberOf module:harness-genui
 */
export function obj(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * @description Add an optional field only when its value is defined
 * @param {K} key The field key.
 * @param {V|undefined} value The optional value.
 * @returns {Partial<Record<K, V>>} `{}` or `{ [key]: value }`.
 * @template K The field key.
 * @template V The field value.
 * @function
 * @memberOf module:harness-genui
 */
export function opt<K extends string, V>(
  key: K,
  value: V | undefined
): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Partial<Record<K, V>>);
}
