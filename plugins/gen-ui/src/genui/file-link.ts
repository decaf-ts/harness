import { hasAsciiControl, safeHref } from './runtime/value-utils.js'

/**
 * @description Parsed local file destination
 * @typedef {Object} ParsedFileLink
 * @property {string} path The decoded local path.
 * @property {number} [line] Optional 1-based first line.
 * @memberOf module:harness-genui
 */
export interface ParsedFileLink {
  path: string
  line?: number
}

/**
 * @description Classified link destination
 * @typedef {Object} LinkTarget
 * @memberOf module:harness-genui
 */
export type LinkTarget =
  | { type: 'external'; href: string }
  | { type: 'file'; file: ParsedFileLink }
  | { type: 'invalid' }

/**
 * @description Decode a local file destination and its optional line fragment
 * @summary Accepts a path with an optional `#L<line>` or `#L<start>-L<end>`
 * fragment, rejects query strings, control characters, UNC-style `//`/`\\\\`
 * prefixes, non-Windows URI schemes, over-long values, and malformed ranges.
 * @param {string} value The candidate destination.
 * @returns {ParsedFileLink|undefined} The parsed path and optional line, or
 * `undefined` when not a valid local file link.
 * @function
 * @memberOf module:harness-genui
 */
export function parseFileLink(value: string): ParsedFileLink | undefined {
  if (value.length > 2048) return undefined
  const hash = value.indexOf('#')
  const destination = hash < 0 ? value : value.slice(0, hash)
  if (destination.includes('?')) return undefined

  let path: string
  try {
    path = decodeURIComponent(destination)
  } catch {
    return undefined
  }

  if (path === '' || hasAsciiControl(path) || /^[\\/]{2}/.test(path)
    || (/^[a-z][a-z\d+.-]*:/i.test(path) && !/^[a-z]:[\\/]/i.test(path))) return undefined
  if (hash < 0) return { path }

  const match = /^L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(value.slice(hash + 1))
  if (match === null) return undefined
  const line = Number(match[1])
  const end = match[2] === undefined ? line : Number(match[2])
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(end) || end < line) return undefined
  return { path, line }
}

/**
 * @description Classify a link destination
 * @summary Prefers the existing external-URL policy; only when that rejects the
 * value does it try to parse a local file link. Anything else is `invalid`.
 * @param {unknown} value The candidate destination.
 * @returns {LinkTarget} The classified target.
 * @function
 * @memberOf module:harness-genui
 */
export function classifyLinkTarget(value: unknown): LinkTarget {
  const external = safeHref(value)
  if (external !== undefined) return { type: 'external', href: external }
  if (typeof value !== 'string') return { type: 'invalid' }
  const file = parseFileLink(value.trim())
  return file === undefined ? { type: 'invalid' } : { type: 'file', file }
}
