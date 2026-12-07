const SECRET_KEY_PATTERN =
  /(secret|token|password|passwd|api[-_]?key|apikey|credential|authorization|private[-_]?key)/i;

export interface TableColumn<T> {
  header: string;
  value: (row: T) => string;
}

export function writeOut(text: string): void {
  process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
}

export function writeErr(text: string): void {
  process.stderr.write(text.endsWith("\n") ? text : `${text}\n`);
}

export function printJson(value: unknown): void {
  writeOut(JSON.stringify(value, null, 2));
}

export function isSecretKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 12) return value;
  if (Array.isArray(value)) {
    return value.map((entry) => redact(entry, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      out[key] = isSecretKey(key) ? (entry ? "***redacted***" : "") : redact(entry, depth + 1);
    }
    return out;
  }
  return value;
}

export function formatTable<T>(rows: readonly T[], columns: readonly TableColumn<T>[]): string {
  if (!rows.length) return "  (none)";
  const cells = rows.map((row) =>
    columns.map((column) => column.value(row) ?? "")
  );
  const widths = columns.map((column, index) =>
    Math.max(
      column.header.length,
      ...cells.map((row) => (row[index] ?? "").length)
    )
  );
  const render = (values: string[]): string =>
    values
      .map((value, index) => value.padEnd(widths[index] ?? 0))
      .join("  ")
      .replace(/\s+$/u, "");
  const header = render(columns.map((column) => column.header));
  const separator = widths.map((width) => "-".repeat(width)).join("  ");
  return [header, separator, ...cells.map(render)].join("\n");
}

export function extractMessageText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        !!block && typeof block === "object" && typeof (block as any).text === "string"
    )
    .map((block) => block.text ?? "")
    .join("");
}
