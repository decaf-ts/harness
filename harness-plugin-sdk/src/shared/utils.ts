/**
 * @module harness-plugin-sdk/shared/utils
 * @description Small pure helpers shared by the plugins.
 * @summary Usable by the server and by the browser, so nothing here imports `node:*`, Angular, Nest
 * or decaf. A new helper goes in this file, with no subpath of its own. Imported as
 * `@decaf-ts/harness-plugin-sdk/utils`.
 */

/**
 * @description Tells whether a value is an object with fields, neither `null` nor a list
 * @param {unknown} value - the candidate.
 * @return {boolean} true for an object with fields.
 * @function isPlainObject
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description The value when it has the type of its default, or the default
 * @param {unknown} value - stored or submitted value.
 * @param {boolean | number | string} fallback - the default.
 * @return {boolean | number | string} a value of the type of the default.
 * @function valueOrDefault
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function valueOrDefault<T extends boolean | number | string>(value: unknown, fallback: T): T {
  return typeof value === typeof fallback ? (value as T) : fallback;
}

/**
 * @description Reads a value of a closed list
 * @param {unknown} value - submitted value; an absent or empty one gives the default.
 * @param {readonly string[]} allowed - accepted values.
 * @param {string} field - name of the field, which starts the message.
 * @param {string} fallback - the default.
 * @param {Function} refusal - builds the error of the plugin from the message.
 * @return {string} the accepted value.
 * @throws what `refusal` builds, for a value out of the list.
 * @function oneOf
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T,
  refusal: (message: string) => Error
): T {
  if (value === undefined || value === null || value === "") return fallback;
  if ((allowed as readonly unknown[]).includes(value)) return value as T;
  throw refusal(`${field} must be one of ${allowed.filter(Boolean).join(", ")}`);
}

/**
 * @description The reason the server gives in the body of a refused request
 * @param {unknown} body - parsed body.
 * @return {string | undefined} its `message`, or its `error` without one; nothing when it is not a text.
 * @function failureReason
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function failureReason(body: unknown): string | undefined {
  const answer = body as { message?: unknown; error?: unknown } | null | undefined;
  const reason = answer?.message ?? answer?.error;
  return typeof reason === "string" && reason ? reason : undefined;
}

/** Value of a select option that stands for the default. */
export const SELECT_DEFAULT_VALUE = "default";

/** One option of a select. */
export interface SelectOption<V extends string | number = string | number> {
  value: V;
  /** Readable text, or a translation key. */
  text: string;
}

/** What a list of options is made of: a plain value, or an option that may lack its text. */
export type SelectOptionSource =
  | string
  | number
  | null
  | undefined
  | { readonly value?: string | number | null; readonly text?: string };

/** Settings of {@link parseSelectOptions}. */
export interface ParseSelectOptions {
  /** Text of the plain values: a function, or the prefix of a translation key (`<prefix>.<value>`). */
  label?: string | ((value: string | number) => string);
  /** Text of the default entry, which comes first; without it none is added. */
  defaultText?: string;
  /** Stored value: kept at the end when it left the list. */
  stored?: SelectOptionSource;
}

const isBlank = (value: unknown): boolean => String(value ?? "").trim() === "";

/**
 * @description Builds the options of a select, each with a value and a text
 * @summary An option without a text shows its value. A blank value becomes
 * {@link SELECT_DEFAULT_VALUE} and is dropped when it has no text. The first of two equal values
 * wins. Other fields of an option (`disabled`, `icon`, ...) are kept.
 * @param {readonly SelectOptionSource[]} items - plain values or options.
 * @param {ParseSelectOptions} [settings] - texts, default entry and stored value.
 * @return {SelectOption[]} the options to draw.
 * @function parseSelectOptions
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function parseSelectOptions(
  items: readonly SelectOptionSource[],
  { label, defaultText, stored }: ParseSelectOptions = {}
): SelectOption[] {
  const options = new Map<string, SelectOption>();
  const add = (item: SelectOptionSource, textOf?: ParseSelectOptions["label"]): void => {
    const plain = item === null || typeof item !== "object";
    const option = plain ? { value: item } : item;
    const blank = isBlank(option.value);
    const value = blank ? SELECT_DEFAULT_VALUE : option.value!;
    let text = plain ? undefined : item.text;
    if (plain && textOf) text = typeof textOf === "function" ? textOf(value) : `${textOf}.${value}`;
    if (isBlank(text)) {
      if (blank) return;
      text = String(value);
    }
    const key = String(value);
    if (!options.has(key)) options.set(key, { ...option, value, text: text! });
  };
  if (!isBlank(defaultText)) add({ value: SELECT_DEFAULT_VALUE, text: defaultText });
  for (const item of items) add(item, label);
  // A translation key made from a value that left the list would not exist: only a function labels it.
  if (!isBlank(stored && typeof stored === "object" ? stored.value : stored))
    add(stored, typeof label === "function" ? label : undefined);
  return [...options.values()];
}

/**
 * @description Builds the select options of the models of each provider
 * @param {unknown} providers - answer of `GET /ai/providers`; anything but a list has no model.
 * @param {Function} encode - builds the stored value from the provider id and the model.
 * @param {ParseSelectOptions} [settings] - default entry and stored value, as in {@link parseSelectOptions}.
 * @return {SelectOption[]} one option per model, with the text `<provider> / <model>`.
 * @function providerModelOptions
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function providerModelOptions(
  providers: unknown,
  encode: (provider: string, model: string) => string,
  settings?: Omit<ParseSelectOptions, "label">
): SelectOption<string>[] {
  const rows: readonly { id: string; label?: string; models?: readonly string[] }[] = Array.isArray(providers)
    ? providers
    : [];
  return parseSelectOptions(
    rows.flatMap(({ id, label, models }) =>
      (models ?? []).map((model) => ({ value: encode(id, model), text: `${label ?? id} / ${model}` }))
    ),
    settings
  ) as SelectOption<string>[];
}

/**
 * @description What may carry the updates of a page
 * @summary A third type is one more name here, one dispatcher in the page and its entry in the server.
 * The harness gives it out as `CONNECTION_TYPE` of `@decaf-ts/harness/shared`; it lives here because
 * the settings model of a plugin reads it and a plugin build does not resolve the harness.
 * @const CONNECTION_TYPE
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export const CONNECTION_TYPE = {
  SSE: "sse",
  WEBSOCKET: "websocket",
} as const;

/** One of {@link CONNECTION_TYPE}. */
export type ConnectionType = (typeof CONNECTION_TYPE)[keyof typeof CONNECTION_TYPE];

/** Every {@link ConnectionType}, in the order of {@link CONNECTION_TYPE}. */
export const CONNECTION_TYPES: readonly ConnectionType[] = Object.values(CONNECTION_TYPE);

/** Families of systems the installers know, from `/etc/os-release`. */
export type InstallSystemFamily = "debian" | "fedora" | "rhel" | "arch" | "other";

/** The facts of a system that choose its commands and scripts, read from `/etc/os-release`. */
export interface InstallSystemFacts {
  /** System family; RHEL and its derivatives keep their own family. */
  readonly family: InstallSystemFamily;
  /** Repository name of the Tailscale apt repository: `ubuntu`, `debian`, or empty. */
  readonly distro: "ubuntu" | "debian" | "";
  /** Lower case codename of the release (`[a-z]+`), or empty when absent or invalid. */
  readonly codename: string;
}

/** A codename a repository address may carry: lower case letters only. */
export const INSTALL_CODENAME = /^[a-z]+$/;

/** A login name a root script may carry: lower case letters, digits and the usual marks. */
export const INSTALL_USER = /^[a-z_][a-z0-9_-]*$/;

function osReleaseField(osRelease: string, name: string): string {
  return (
    new RegExp(`^${name}=["']?([^"'\\n]*)`, "m").exec(osRelease)?.[1]?.toLowerCase().trim() ?? ""
  );
}

/**
 * @description Read the family, distribution and codename of a system from `/etc/os-release`
 * @summary The one owner of that decision: `packageCommand` of the core, the root scripts and the
 * shown commands of the plugins ask it. `UBUNTU_CODENAME`, then `DEBIAN_CODENAME`, wins over
 * `VERSION_CODENAME` (as the official Tailscale script reads it), so Mint and Pop find the Ubuntu
 * repository they are built on and LMDE the Debian one. Lives here because a plugin build does not
 * resolve the harness package.
 * @param {string} osRelease - contents of `/etc/os-release`.
 * @return {InstallSystemFacts} family, Tailscale repository distribution and codename.
 * @function installSystemFacts
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function installSystemFacts(osRelease: string): InstallSystemFacts {
  const id = osReleaseField(osRelease, "ID");
  const families = `${id} ${osReleaseField(osRelease, "ID_LIKE")}`.split(/\s+/).filter(Boolean);
  const has = (...names: string[]): boolean => names.some((name) => families.includes(name));
  let family: InstallSystemFamily = "other";
  if (has("debian", "ubuntu")) family = "debian";
  else if (id === "rhel" || id === "centos" || families.includes("rhel") || families.includes("centos")) {
    family = "rhel";
  } else if (has("fedora")) family = "fedora";
  else if (has("arch")) family = "arch";
  const distro: InstallSystemFacts["distro"] =
    family === "debian"
      ? id === "ubuntu" || id === "debian"
        ? id
        : ((families.find((name) => name === "ubuntu" || name === "debian") as "ubuntu" | "debian" | undefined) ?? "")
      : "";
  const rawCodename =
    osReleaseField(osRelease, "UBUNTU_CODENAME") ||
    osReleaseField(osRelease, "DEBIAN_CODENAME") ||
    osReleaseField(osRelease, "VERSION_CODENAME");
  const codename = INSTALL_CODENAME.test(rawCodename) ? rawCodename : "";
  return { family, distro, codename };
}

/** Whether a string holds an ASCII control character, which browsers strip from addresses. */
function hasAsciiControl(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Keeps only external http(s) and simple mailto addresses. */
function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (normalized.length > 2048) return undefined;
  return /^https?:\/\//i.test(normalized) || /^mailto:[^@\s]+@[^@\s]+$/i.test(normalized)
    ? normalized
    : undefined;
}

/**
 * @description Parsed local file destination
 * @typedef {Object} ParsedFileLink
 * @property {string} path The decoded local path.
 * @property {number} [line] Optional 1-based first line.
 * @property {number} [lineEnd] Optional 1-based last line when the destination names a range.
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export interface ParsedFileLink {
  path: string
  line?: number
  lineEnd?: number
}

/**
 * @description Classified link destination
 * @typedef {Object} LinkTarget
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export type LinkTarget =
  | { type: 'external'; href: string }
  | { type: 'file'; file: ParsedFileLink }
  | { type: 'invalid' }

/**
 * @description File destination of a workspace
 * @typedef {Object} WorkspaceFileLink
 * @memberOf module:harness-plugin-sdk/shared/utils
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
 * @memberOf module:harness-plugin-sdk/shared/utils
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
 * @memberOf module:harness-plugin-sdk/shared/utils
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
 * @memberOf module:harness-plugin-sdk/shared/utils
 */
export function classifyLinkTarget(value: unknown): LinkTarget {
  const external = safeHref(value)
  if (external !== undefined) return { type: 'external', href: external }
  if (typeof value !== 'string') return { type: 'invalid' }
  const file = parseFileLink(value.trim())
  return file === undefined ? { type: 'invalid' } : { type: 'file', file }
}
