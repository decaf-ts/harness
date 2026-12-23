/**
 * @description How many secrets this process has written or deleted
 * @summary A rotated key keeps the name of its secret, so a resolved value cached by that name
 * is stale from the write on. Whoever caches one compares this count.
 * @module harness/credentials/secretWrites
 */

let writes = 0;

/**
 * @description Record that a secret was written or deleted
 * @return {void}
 * @function noteSecretWrite
 * @category Credentials
 */
export function noteSecretWrite(): void {
  writes += 1;
}

/**
 * @description The number of secret writes so far
 * @return {number} a count that only grows.
 * @function secretWriteCount
 * @category Credentials
 */
export function secretWriteCount(): number {
  return writes;
}
