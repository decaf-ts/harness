/**
 * @description Command file frontmatter parsing and serialization
 * @summary A command file is optional flat `key: value` frontmatter followed by
 * the prompt template. Unknown keys are kept and reported as warnings.
 */

/** Frontmatter keys a command file may carry. */
export const KNOWN_FRONTMATTER_KEYS: ReadonlySet<string> = new Set([
  "description",
  "argument-hint",
  "allowed-tools",
  "model",
  "skills",
  "disable-noninteractive",
  "imported-from",
]);

/** A parsed command file. */
export interface ParsedCommandFile {
  /** Flat values as written, quotes stripped. */
  readonly frontmatter: Readonly<Record<string, string>>;
  /** Body after the fence, leading blank lines trimmed. */
  readonly body: string;
  /** One warning per line that is not understood. */
  readonly warnings: readonly string[];
  /** `description`, else the first body line without markers, else `""`. */
  readonly description: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  const quote = trimmed[0];
  return trimmed.length >= 2 &&
    (quote === '"' || quote === "'") &&
    trimmed.endsWith(quote)
    ? trimmed.slice(1, -1)
    : trimmed;
}

function derivedDescription(body: string): string {
  const line = body.split(/\r?\n/).find((entry) => entry.trim().length > 0);
  return (line ?? "")
    .trim()
    .replace(/^#+\s*/, "")
    .replace(/^[-*+]\s+/, "")
    .trim();
}

/**
 * @description Parse a command file
 * @param {string} content - file content.
 * @return {ParsedCommandFile} frontmatter, body, warnings and description.
 * @function parseCommandFile
 * @category Commands
 */
export function parseCommandFile(content: string): ParsedCommandFile {
  const normalized = content.replace(/^\uFEFF/, "");
  let body = normalized;
  const frontmatter: Record<string, string> = {};
  const warnings: string[] = [];
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(
    normalized
  );
  if (match) {
    body = normalized.slice(match[0].length);
    for (const line of match[1].split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const separator = trimmed.indexOf(":");
      if (separator <= 0) {
        warnings.push(`frontmatter line is not a key: value pair: ${trimmed}`);
        continue;
      }
      const key = trimmed.slice(0, separator).trim();
      frontmatter[key] = unquote(trimmed.slice(separator + 1));
      if (!KNOWN_FRONTMATTER_KEYS.has(key)) {
        warnings.push(`unknown frontmatter key: ${key}`);
      }
    }
  }
  body = body.replace(/^(?:\r?\n)+/, "");
  const description =
    (frontmatter["description"] ?? "").trim() || derivedDescription(body);
  return { frontmatter, body, warnings, description };
}

function yamlScalar(value: string): string {
  return /^[":#[\]{}&*!|>%@`]|[:#]\s|\s$/.test(value) || value.trim() === ""
    ? `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
    : value;
}

/**
 * @description Serialize a command file
 * @summary Frontmatter keys are written only when non-empty.
 * @param {object} fields - description, argument hint, extra keys and body.
 * @return {string} the file content.
 * @function serializeCommandFile
 * @category Commands
 */
export function serializeCommandFile(fields: {
  description?: string;
  argumentHint?: string;
  extra?: Readonly<Record<string, string>>;
  body: string;
}): string {
  const entries: string[] = [];
  const description = (fields.description ?? "").trim();
  if (description) entries.push(`description: ${yamlScalar(description)}`);
  const hint = (fields.argumentHint ?? "").trim();
  if (hint) entries.push(`argument-hint: ${yamlScalar(hint)}`);
  for (const [key, value] of Object.entries(fields.extra ?? {})) {
    entries.push(`${key}: ${yamlScalar(value)}`);
  }
  const fence = entries.length ? `---\n${entries.join("\n")}\n---\n\n` : "";
  return `${fence}${fields.body}`;
}
