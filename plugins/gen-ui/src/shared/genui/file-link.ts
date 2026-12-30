import { hasAsciiControl, safeHref } from './runtime/value-utils'

/**
 * @description Parsed local file destination
 * @typedef {Object} ParsedFileLink
 * @property {string} path The decoded local path.
 * @property {number} [line] Optional 1-based first line.
 * @property {number} [lineEnd] Optional 1-based last line when the destination names a range.
 * @memberOf module:harness-genui
 */
export interface ParsedFileLink {
  path: string
  line?: number
  lineEnd?: number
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
 * @description File destination of a workspace
 * @typedef {Object} WorkspaceFileLink
 * @memberOf module:harness-genui
 */
export type WorkspaceFileLink =
  | {
      kind: 'file'
      /** Workspace-relative path with `/` separators. */
      path: string
      /** 1-based first line, when the destination named one. */
      line?: number
      /** 1-based last line, when the destination named a range. */
      lineEnd?: number
    }
  | {
      kind: 'outside'
      /** The decoded path that is not a file of the workspace. */
      path: string
    }

/** A trailing `:line`, `:line-end` or `:line:column` suffix; the column is not used by the editors. */
const TRAILING_LINE_SPEC = /:([1-9]\d*)(?:-([1-9]\d*))?(?::([1-9]\d*))?$/u

/**
 * @description Decode a local file destination and its optional line reference
 * @summary Accepts an absolute or relative path with an optional `#L<line>` or `#L<start>-L<end>`
 * fragment or a trailing `:<line>`, `:<line>-<end>` or `:<line>:<column>` suffix. Rejects query
 * strings, control characters, UNC-style `//`/`\\\\` prefixes, non-Windows URI schemes, over-long
 * values, and malformed line ranges.
 * @param {string} value The candidate destination.
 * @returns {ParsedFileLink|undefined} The parsed path and optional lines, or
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
  if (hash < 0) {
    const spec = TRAILING_LINE_SPEC.exec(path)
    const head = spec === null ? '' : path.slice(0, spec.index)
    if (spec !== null && head.length >= 2) {
      const line = Number(spec[1])
      const end = spec[2] === undefined ? line : Number(spec[2])
      if (Number.isSafeInteger(line) && Number.isSafeInteger(end) && end >= line) {
        return rangeOf(head, line, end)
      }
    }
    return { path }
  }

  const match = /^L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(value.slice(hash + 1))
  if (match === null) return undefined
  const line = Number(match[1])
  const end = match[2] === undefined ? line : Number(match[2])
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(end) || end < line) return undefined
  return rangeOf(path, line, end)
}

/** One parsed file link with the range only when it spans more than one line. */
function rangeOf(path: string, line: number, end: number): ParsedFileLink {
  return end === line ? { path, line } : { path, line, lineEnd: end }
}

/** Splits a path into segments, dropping `.` and collapsing `..`; `undefined` when `..` leaves the base. */
function pathSegments(value: string): string[] | undefined {
  const parts: string[] = []
  for (const part of value.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return parts
}

/** Whether a decoded path names an absolute place of the file system. */
function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[a-z]:[\\/]/i.test(path)
}

/**
 * @description Resolve a link destination against the workspace folder
 * @summary A link that is not a local file link (web address, mailto, `#fragment`, query or an
 * invalid destination) is `undefined`; a relative path resolves from the workspace root and an
 * absolute path counts only inside it. An absolute path outside the workspace, or a relative one
 * that climbs above it, is `outside`.
 * @param {string} value The link destination as written in Markdown.
 * @param {string} [workspaceRoot] The absolute folder of the workspace, when known.
 * @returns {WorkspaceFileLink|undefined} The workspace-relative file and lines, `outside`, or
 * `undefined` when the link is not a local file link.
 * @function
 * @memberOf module:harness-genui
 */
export function resolveWorkspaceFileLink(
  value: string,
  workspaceRoot?: string,
): WorkspaceFileLink | undefined {
  const file = parseFileLink(value.trim())
  if (file === undefined) return undefined
  const lines = file.line === undefined
    ? {}
    : file.lineEnd === undefined
      ? { line: file.line }
      : { line: file.line, lineEnd: file.lineEnd }
  if (isAbsolutePath(file.path)) {
    const root = workspaceRoot ? pathSegments(workspaceRoot) : undefined
    const target = pathSegments(file.path)
    if (root === undefined || target === undefined
      || target.length <= root.length
      || !root.every((part, index) => target[index] === part)) {
      return { kind: 'outside', path: file.path }
    }
    return { kind: 'file', path: target.slice(root.length).join('/'), ...lines }
  }
  const relative = pathSegments(file.path)
  if (relative === undefined || relative.length === 0) return { kind: 'outside', path: file.path }
  return { kind: 'file', path: relative.join('/'), ...lines }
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
