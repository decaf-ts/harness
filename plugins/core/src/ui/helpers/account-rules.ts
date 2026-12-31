/**
 * @module harness-core/ui/helpers/account-rules
 * @description Client-side bounds of the account forms, checked before anything is sent.
 * @summary A user name is 1 to 64 characters after trimming and a password 8 to 200 characters,
 * the same bounds the server enforces. The confirmation must match the password.
 */

/** Shortest accepted password. */
export const ACCOUNT_PASSWORD_MIN = 8;
/** Longest accepted password. */
export const ACCOUNT_PASSWORD_MAX = 200;
/** Longest accepted user name, after trimming. */
export const ACCOUNT_USERNAME_MAX = 64;

/** Problems of a new password and its confirmation. */
export interface AccountPasswordProblems {
  /** `short` or `long` for the password itself. */
  readonly password?: "short" | "long";
  /** The confirmation differs from the password. */
  readonly confirm?: "mismatch";
}

/** Problems of the user name of a new account. */
export type AccountUsernameProblem = "required" | "long";

/**
 * @description Check the user name of a new account
 * @param {string} username - typed user name; trimmed before the check.
 * @return {AccountUsernameProblem | undefined} the problem, or `undefined` when it is valid.
 * @function checkAccountUsername
 */
export function checkAccountUsername(username: string): AccountUsernameProblem | undefined {
  const text = username.trim();
  if (!text) return "required";
  if (text.length > ACCOUNT_USERNAME_MAX) return "long";
  return undefined;
}

/**
 * @description Check a password and its confirmation
 * @param {string} password - typed password.
 * @param {string} confirm - typed confirmation; checked when given or always for new passwords.
 * @return {AccountPasswordProblems} the problems found; empty when both are valid and equal.
 * @function checkAccountPassword
 */
export function checkAccountPassword(password: string, confirm: string): AccountPasswordProblems {
  const problems: { password?: "short" | "long"; confirm?: "mismatch" } = {};
  if (password.length < ACCOUNT_PASSWORD_MIN) problems.password = "short";
  else if (password.length > ACCOUNT_PASSWORD_MAX) problems.password = "long";
  if (confirm !== password) problems.confirm = "mismatch";
  return problems;
}
