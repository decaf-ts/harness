/**
 * @module harness-browser/backend/memory/evidence
 * @description Page observations read back from the durable session log.
 * @summary Every browser tool result carries the observation it returned. These functions group
 * them by page visit and index the structured data a script extracted. They never infer anything
 * from page text.
 */
import { createHash } from "node:crypto";
import { type BrowserObservation, browserObservationId } from "../browser/browser-observation.js";

/** Session event fields read by the recall. */
export interface IBrowserSessionEvent {
  readonly seq: number;
  readonly type: string;
  readonly payload: Record<string, any>;
}

/** Where an observation came from. */
export interface IObservationSource {
  readonly observationId: string;
  readonly eventSeq: number;
  readonly url: string;
  readonly title: string;
  readonly capturedAt: string;
}

/** One observation of the log. */
export interface IArchivedObservation {
  readonly id: string;
  readonly observation: BrowserObservation;
  readonly source: IObservationSource;
}

/** Observations of one page visit. */
export interface IEvidenceBundle {
  readonly id: string;
  readonly runtimeId: string;
  readonly tabId: string;
  readonly visitId: string;
  readonly url: string;
  readonly observationIds: string[];
  readonly firstEventSeq: number;
  lastEventSeq: number;
}

/** Exact place of a value: a field of an extracted record, or a span of the observation text. */
export type SourceRef =
  { observationId: string; recordId: string; field: string } | { observationId: string; start: number; end: number };

/** One extracted record as a list of scalar fields. */
export interface ISourceRecord {
  readonly recordId: string;
  readonly fields: { name: string; value: string | number | boolean | null; sourceRef: SourceRef }[];
}

const MAX_RECORDS = 100;
const MAX_FIELDS = 100;
const MAX_DEPTH = 8;
const MAX_STRING = 12_000;

const hash = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 20);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * @description List the observations stored in the browser tool results of a session.
 * @param {IBrowserSessionEvent[]} events - session log, oldest first.
 * @returns {IArchivedObservation[]} observations, oldest first.
 * @function archivedObservations
 */
export function archivedObservations(events: readonly IBrowserSessionEvent[]): IArchivedObservation[] {
  return events.flatMap((event) => {
    const result = event.type === "tool/result" ? event.payload["result"] : undefined;
    if (!text(result?.name).startsWith("browser_")) return [];
    const context = result.meta?.browserContext;
    const observation = context?.version === 1 ? context.observation : undefined;
    if (!isObject(observation) || observation["version"] !== 1) return [];
    const { runtimeId, tabId, domId, output, fullOutput } = observation;
    if (![runtimeId, tabId, domId, output, fullOutput].every((value) => text(value) !== "")) return [];
    const typed = observation as unknown as BrowserObservation;
    const id = browserObservationId(typed);
    const source = {
      observationId: id,
      eventSeq: event.seq,
      url: text(typed.url),
      title: text(typed.title),
      capturedAt: text(typed.capturedAt),
    };
    return [{ id, observation: typed, source }];
  });
}

/**
 * @description Group observations by browser, tab and main-frame visit.
 * @param {IArchivedObservation[]} observations - observations, oldest first.
 * @returns {IEvidenceBundle[]} one bundle per visit, oldest first.
 * @function evidenceBundles
 */
export function evidenceBundles(observations: readonly IArchivedObservation[]): IEvidenceBundle[] {
  const bundles = new Map<string, IEvidenceBundle>();
  for (const { id: observationId, observation, source } of observations) {
    const { runtimeId, tabId } = observation;
    const visitId = observation.visitId ?? observationId;
    const id = `bundle-${hash([runtimeId, tabId, visitId])}`;
    const bundle = bundles.get(id);
    if (bundle === undefined) {
      const { eventSeq, url } = source;
      const observationIds = [observationId];
      bundles.set(id, {
        id,
        runtimeId,
        tabId,
        visitId,
        url,
        observationIds,
        firstEventSeq: eventSeq,
        lastEventSeq: eventSeq,
      });
      continue;
    }
    if (!bundle.observationIds.includes(observationId)) bundle.observationIds.push(observationId);
    bundle.lastEventSeq = source.eventSeq;
  }
  return [...bundles.values()];
}

/**
 * @description Index the data a script extracted together with an observation.
 * @summary Bounded to 100 records, 100 scalar fields per record and 8 levels; a longer string
 * than 12000 characters is left out.
 * @param {IArchivedObservation} entry - observation holding the extraction.
 * @returns {ISourceRecord[]} records; empty when the observation has no extraction.
 * @function observationRecords
 */
export function observationRecords(entry: IArchivedObservation): ISourceRecord[] {
  const { extraction } = entry.observation;
  if (extraction === undefined) return [];
  const rows: unknown[] = Array.isArray(extraction) ? extraction : [extraction];
  return rows.slice(0, MAX_RECORDS).map((row, index) => {
    const recordId = `source-${hash([entry.id, index])}`;
    const fields: ISourceRecord["fields"] = [];
    const visit = (value: unknown, path: string, depth: number): void => {
      if (depth > MAX_DEPTH || fields.length >= MAX_FIELDS) return;
      if (isObject(value)) {
        for (const [key, child] of Object.entries(value)) {
          visit(child, `${path}/${key.replace(/~/g, "~0").replace(/\//g, "~1")}`, depth + 1);
        }
        return;
      }
      if (value === undefined || (typeof value === "string" && value.length > MAX_STRING)) return;
      const scalar = value as string | number | boolean | null;
      fields.push({ name: path, value: scalar, sourceRef: { observationId: entry.id, recordId, field: path } });
    };
    visit(row, "", 0);
    return { recordId, fields };
  });
}
