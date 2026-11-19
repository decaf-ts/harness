export function normalizeStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  const candidate = value as { slice?: () => unknown; length?: number };
  if (typeof candidate.slice === "function") {
    const sliced = candidate.slice();
    if (Array.isArray(sliced)) {
      return sliced.map((entry) => String(entry));
    }
  }
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry));
  }
  if (
    typeof candidate.length === "number" &&
    Number.isFinite(candidate.length)
  ) {
    const out: string[] = [];
    for (let index = 0; index < candidate.length; index += 1) {
      const entry = (value as Record<number, unknown>)[index];
      if (typeof entry !== "undefined") out.push(String(entry));
    }
    return out;
  }
  return [];
}
