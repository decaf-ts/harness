export function normalizeStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  const out: string[] = [];
  for (let index = 0; ; index += 1) {
    const entry = (value as Record<number, unknown>)[index];
    if (typeof entry === "undefined") break;
    out.push(String(entry));
  }
  return out;
}
