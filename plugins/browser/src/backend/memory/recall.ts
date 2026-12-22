/**
 * @module harness-browser/backend/memory/recall
 * @description Answers of the `browser_recall` tool.
 */
import { BrowserValidationError } from "../../shared/errors.js";
import {
  archivedObservations,
  evidenceBundles,
  type IArchivedObservation,
  type IBrowserSessionEvent,
  observationRecords,
  type SourceRef,
} from "./evidence.js";

const MAX_PAGE = 30;
const DEFAULT_PAGE = 20;
const MAX_CHARS = 12_000;
const MAX_SPANS = 10;
const MAX_QUERY = 1200;
const MAX_RECORDS_CHARS = 16_000;

const RECORD_SCOPE =
  "Bounded index: first 100 top-level records, 100 scalar fields per record, depth 8, strings up to 12000 characters. Not proof of complete extraction. Narrow the extraction for omitted fields/records; truncated script results have no structured index.";

function integer(value: unknown, name: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined) return fallback;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max) return value;
  const range = max === Number.MAX_SAFE_INTEGER ? "a nonnegative integer" : `an integer between ${min} and ${max}`;
  throw new BrowserValidationError(`${name} must be ${range}`, name);
}

function page<T>(all: readonly T[], offset: number, limit: number): { items: T[]; nextOffset: number | null } {
  return { items: all.slice(offset, offset + limit), nextOffset: offset + limit < all.length ? offset + limit : null };
}

/** Exact places of the query in the text, from an offset on. */
function spans(entry: IArchivedObservation, query: unknown, offset: number) {
  if (typeof query !== "string" || query.trim() === "" || query.length > MAX_QUERY) {
    throw new BrowserValidationError(
      `query must be nonempty exact source text of at most ${MAX_QUERY} characters`,
      "query"
    );
  }
  const text = entry.observation.fullOutput;
  const sourceSpans: { value: string; sourceRef: SourceRef }[] = [];
  let start = text.indexOf(query, offset);
  while (start !== -1 && sourceSpans.length < MAX_SPANS) {
    const end = start + query.length;
    sourceSpans.push({ value: text.slice(start, end), sourceRef: { observationId: entry.id, start, end } });
    start = text.indexOf(query, end);
  }
  return { sourceSpans, nextMatchOffset: start === -1 ? null : start };
}

function readObservation(entry: IArchivedObservation, input: Record<string, unknown>, offset: number) {
  const limit = integer(input["limit"], "limit", MAX_CHARS, 1, MAX_CHARS);
  const text = entry.observation.fullOutput;
  const matches = input["query"] === undefined ? {} : spans(entry, input["query"], offset);
  const records = observationRecords(entry);
  const recordOffset = integer(input["recordOffset"], "recordOffset", 0, 0);
  const sourceRecords: typeof records = [];
  let size = 0;
  for (const record of records.slice(recordOffset, recordOffset + MAX_SPANS)) {
    size += JSON.stringify(record).length;
    if (sourceRecords.length > 0 && size > MAX_RECORDS_CHARS) break;
    sourceRecords.push(record);
  }
  const nextRecord = recordOffset + sourceRecords.length;
  return {
    observation: { source: entry.source, content: text.slice(offset, offset + limit), totalChars: text.length },
    nextOffset: offset + limit < text.length ? offset + limit : null,
    ...matches,
    sourceRecords,
    totalSourceRecords: records.length,
    nextRecordOffset: nextRecord < records.length ? nextRecord : null,
    sourceIndexScope: RECORD_SCOPE,
  };
}

/**
 * @description Read the archived observations of a session.
 * @summary With `observationId` it returns a slice of that observation, the exact places of
 * `query` and the extracted records. With `bundleId` it lists the observations of one visit.
 * Otherwise it lists the visits (`mode: "bundles"`, the default) or every extracted record
 * (`mode: "records"`).
 * @param {IBrowserSessionEvent[]} events - session log, oldest first.
 * @param {object} input - tool arguments.
 * @returns {object} JSON-serializable answer.
 * @throws {BrowserValidationError} on an unknown mode, observation or bundle, or a value out of range.
 * @function recallEvidence
 */
export function recallEvidence(
  events: readonly IBrowserSessionEvent[],
  input: Record<string, unknown>
): Record<string, unknown> {
  const mode = input["mode"] ?? "bundles";
  if (mode !== "bundles" && mode !== "records") throw new BrowserValidationError("Unknown recall mode", "mode");
  const offset = integer(input["offset"], "offset", 0, 0);
  const observations = archivedObservations(events);
  if (input["observationId"] !== undefined) {
    const entry = observations.find(({ id }) => id === input["observationId"]);
    if (entry === undefined) {
      throw new BrowserValidationError(
        `Unknown browser observation: ${String(input["observationId"])}`,
        "observationId"
      );
    }
    return readObservation(entry, input, offset);
  }
  const limit = integer(input["limit"], "limit", DEFAULT_PAGE, 1, MAX_PAGE);
  const bundles = evidenceBundles(observations);
  if (input["bundleId"] !== undefined) {
    const bundle = bundles.find(({ id }) => id === input["bundleId"]);
    if (bundle === undefined) throw new BrowserValidationError("Unknown evidence bundle", "bundleId");
    const { items, nextOffset } = page(bundle.observationIds, offset, limit);
    const sources = observations.filter(({ id }) => items.includes(id)).map(({ source }) => source);
    return { bundle, observations: sources, nextOffset };
  }
  const all: unknown[] = mode === "bundles" ? bundles : observations.flatMap(observationRecords);
  const { items, nextOffset } = page(all, offset, limit);
  return { [mode]: items, total: all.length, nextOffset };
}
