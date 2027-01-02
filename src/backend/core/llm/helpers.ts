/** A value under an own key: level and model names are free text, so `constructor` finds nothing. */
export function ownEntry<T>(
  map: Record<string, T> | undefined,
  key: string
): T | undefined {
  return map && Object.prototype.hasOwnProperty.call(map, key)
    ? map[key]
    : undefined;
}

export function compact(
  value: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  );
}
