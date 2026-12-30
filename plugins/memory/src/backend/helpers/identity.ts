import { createHash, randomUUID } from "node:crypto";

/**
 * @description Hash a JSON-serializable value with SHA-256
 * @summary Used for View digests, revision tokens and mutation details. The
 * value must be JSON-serializable; `undefined` members are dropped by
 * `JSON.stringify`.
 * @param {unknown} value - value to hash.
 * @returns {string} lowercase hex SHA-256 digest.
 * @function digestJson
 * @category Plugins
 * @memberOf module:harness-memory
 */
export function digestJson(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

/**
 * @description Generate a new random UUID for a memory identifier
 * @returns {string} a v4 UUID.
 * @function newMemoryId
 * @category Plugins
 * @memberOf module:harness-memory
 */
export function newMemoryId(): string {
  return randomUUID();
}
