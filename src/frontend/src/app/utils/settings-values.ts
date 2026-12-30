/**
 * @module app/utils/settings-values
 * @description Values of a settings form by control path, for models that nest other models.
 */

/**
 * Values of a settings model by control path: the fields of a nested model come as `model.field`.
 * @param {Record<string, unknown>} values - Values of the model.
 * @param {string} [prefix] - Path of the model inside the form.
 * @returns {Record<string, unknown>} One entry per field.
 */
export function leavesOf(
  values: Record<string, unknown>,
  prefix = ""
): Record<string, unknown> {
  const leaves: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const nested =
      value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
    if (nested)
      Object.assign(leaves, leavesOf(value as Record<string, unknown>, `${prefix}${key}.`));
    else leaves[`${prefix}${key}`] = value;
  }
  return leaves;
}

/** Values of a settings model from its control paths; the opposite of {@link leavesOf}. */
export function fromLeaves(leaves: Record<string, unknown>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(leaves)) {
    const [field, inner] = path.split(".");
    if (inner === undefined) values[field] = value;
    else ((values[field] ??= {}) as Record<string, unknown>)[inner] = value;
  }
  return values;
}

/**
 * Paths of the fields with another value. Compared as text, because a rendered control may hold ""
 * or "5" for an absent or numeric value; `enabled` is the switch of the plugin, not a setting.
 */
export function changedFields(
  values: Record<string, unknown>,
  before: Record<string, unknown>
): string[] {
  const known = leavesOf(before);
  return Object.entries(leavesOf(values))
    .filter(
      ([path, value]) =>
        leafName(path) !== "enabled" && String(value ?? "") !== String(known[path] ?? "")
    )
    .map(([path]) => path);
}

/** Name of a field without the path of its nested model. */
export const leafName = (path: string): string => path.slice(path.lastIndexOf(".") + 1);
