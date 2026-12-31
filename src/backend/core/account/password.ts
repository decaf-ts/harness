import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

/** Bytes derived by scrypt for one password. */
export const PASSWORD_KEY_BYTES = 64;

/** Bytes of the random salt of one password. */
export const SALT_BYTES = 16;

/**
 * @description Make a new random salt for a password hash
 * @return {string} 16 random bytes in base64url.
 * @function newSalt
 * @category Account
 */
export function newSalt(): string {
  return randomBytes(SALT_BYTES).toString("base64url");
}

/**
 * @description Derive the stored hash of a password
 * @summary scrypt, asynchronous, 64 bytes over the given salt. The password is
 * used as typed; the salt is 16 random bytes in base64url.
 * @param {string} password - the password as typed.
 * @param {string} salt - the salt, base64url.
 * @return {Promise<string>} the derived hash in base64url.
 * @function hashPassword
 * @category Account
 */
export async function hashPassword(password: string, salt: string): Promise<string> {
  const derived = await scrypt(password, Buffer.from(salt, "base64url"), PASSWORD_KEY_BYTES);
  return derived.toString("base64url");
}

/**
 * @description Compare a password with a stored salt and hash
 * @param {string} password - the password as typed.
 * @param {string} salt - the stored salt, base64url.
 * @param {string} expectedHash - the stored hash, base64url.
 * @return {Promise<boolean>} true only when the derived hash equals the stored one.
 * @function verifyPassword
 * @category Account
 */
export async function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const derived = await hashPassword(password, salt);
  const left = Buffer.from(derived, "base64url");
  let right: Buffer;
  try {
    right = Buffer.from(expectedHash, "base64url");
  } catch {
    return false;
  }
  return left.length === right.length && timingSafeEqual(left, right);
}
