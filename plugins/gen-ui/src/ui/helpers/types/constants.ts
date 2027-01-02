/**
 * Declarative GenUI spec language consumed by `@decaf-ts/harness-genui/ui`.
 *
 * The vocabulary is a white list: every node maps to real Angular/DOM nodes.
 * There is no host-DOM HTML path; the `visual` node renders model-authored HTML
 * only inside an isolated, sandboxed iframe. The server-side guard in
 * `@decaf-ts/harness-genui` is the authoritative validator/repairer. This file
 * mirrors that spec contract so the renderer can consume repaired output.
 */

/**
 * @description Supported conditional operators for a {@link GenuiWhen}
 * @summary `eq`/`neq` compare string forms, `in`/`not-in` test membership in an
 * array, `gt`/`gte`/`lt`/`lte` compare numbers, `empty`/`not-empty` test for a
 * blank or empty array, and `checked` tests a boolean/checkbox value.
 * @constant
 * @type {ReadonlyArray<string>}
 * @memberOf module:gen-ui
 */
export const WHEN_OPS = [
  "eq",
  "neq",
  "in",
  "not-in",
  "gt",
  "gte",
  "lt",
  "lte",
  "empty",
  "not-empty",
  "checked",
] as const;
