import type { SessionStatus } from "../../../../shared/session/models";
import type { SessionResultRange } from "./interfaces";

/**
 * @description Whether an event contributes to the current model surface
 * @summary `current` events derive a model message, `shadowed` events were
 * replaced by a later event, and `log-only` events are structural trace data.
 * @typedef SessionEventSurface
 * @category Session
 */
export type SessionEventSurface = "current" | "shadowed" | "log-only";

/*
 * One logical-session predicate. A filter array is ANDed; `values` within one
 * clause are ORed. `title` performs a literal, case-insensitive,
 * whitespace-flexible scan. The public typedef is declared at the end of this
 * file using better-docs-compatible syntax.
 */
export type SessionResultFilter =
  | { kind: "id"; values: readonly string[] }
  | { kind: "status"; values: readonly SessionStatus[] }
  | { kind: "model"; values: readonly string[] }
  | ({ kind: "created-at" } & SessionResultRange)
  | { kind: "title"; text: string };

/*
 * One event predicate. A filter array is ANDed; list-valued clauses are ORed.
 * `text` is a literal case-insensitive scan of extracted semantic text. The
 * public typedef is declared at the end of this file using
 * better-docs-compatible syntax.
 */
export type SessionEventResultFilter =
  | ({ kind: "seq" } & SessionResultRange)
  | ({ kind: "time" } & SessionResultRange)
  | { kind: "type"; values: readonly string[] }
  | { kind: "surface"; values: readonly SessionEventSurface[] }
  | { kind: "text"; text: string };

/**
 * @description One logical-session predicate
 * @summary A filter array is ANDed; `values` within one clause are ORed.
 * `title` performs a literal, case-insensitive, whitespace-flexible scan.
 * @typedef {Object} SessionResultFilter
 * @property {string} kind - clause discriminator (`id`, `status`, `model`, `created-at`, `title`).
 * @property {Array} [values] - ORed values for list clauses.
 * @property {number} [from] - inclusive lower bound for `created-at` clauses.
 * @property {number} [to] - inclusive upper bound for `created-at` clauses.
 * @property {string} [text] - literal scan text for `title` clauses.
 * @category Session
 */

/**
 * @description One event predicate
 * @summary A filter array is ANDed; list-valued clauses are ORed. `text` is a
 * literal case-insensitive scan of extracted semantic text.
 * @typedef {Object} SessionEventResultFilter
 * @property {string} kind - clause discriminator (`seq`, `time`, `type`, `surface`, `text`).
 * @property {Array} [values] - ORed values for list clauses.
 * @property {number} [from] - inclusive lower bound for range clauses.
 * @property {number} [to] - inclusive upper bound for range clauses.
 * @property {string} [text] - literal scan text for the `text` clause.
 * @category Session
 */
