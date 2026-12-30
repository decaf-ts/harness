/**
 * @module harness-providers/shared/clis
 * @description The CLIs the harness knows, in one list.
 */

/** One CLI the harness knows, with the id of its rows and the name shown to people. */
export interface KnownCliName {
  /** Id in the routes, the tables and the folders; its provider is `<id>-cli`. */
  readonly id: string;
  /** Name shown to people. */
  readonly label: string;
}

/**
 * @description Every CLI the harness knows
 * @summary The one list of ids and names: `drivers.ts` takes its programs from it and the
 * first-run window lists them before the server answers. A new CLI adds a line here, a line in
 * `drivers.ts` and its driver folder.
 * @const CLIS
 * @category Providers
 */
export const CLIS: readonly KnownCliName[] = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
];
