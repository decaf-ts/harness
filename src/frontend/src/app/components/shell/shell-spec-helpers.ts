/** Test helper: class strings compared as sets, since class order is not meaningful. */
export const classSet = (value: string | null | undefined): string[] =>
  (value ?? '').split(/\s+/).filter(Boolean).sort();
