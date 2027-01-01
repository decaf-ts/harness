/**
 * @module harness-prompt-studio/shared/own
 * @description Own-property helpers for maps whose keys are variable names.
 * @summary A variable name may be `__proto__`, which a plain assignment would
 * route to `Object.prototype` instead of creating an own entry. These helpers
 * always define an own enumerable data property.
 */

/**
 * @description Set an own enumerable property on a record, even for `__proto__`
 * @param {Record<string, T>} target - the record to write.
 * @param {string} key - the property name.
 * @param {T} value - the value to store.
 * @return {void}
 * @function setOwnProperty
 */
export function setOwnProperty<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/**
 * @description Deep copy of a plain record as a fresh plain object with own properties
 * @summary Unlike object spread on a value that may carry an own `__proto__`
 * property, this rebuilds the map through {@link setOwnProperty}.
 * @param {Record<string, string> | undefined | null} source - the record to copy.
 * @return {Record<string, string>} the copied record.
 * @function copyOwnRecord
 */
export function copyOwnRecord(
  source: Readonly<Record<string, string>> | undefined | null
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    setOwnProperty(out, key, value === undefined || value === null ? "" : String(value));
  }
  return out;
}
