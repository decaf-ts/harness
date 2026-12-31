import type { ScheduleTiming } from "../schedule/types";
import type { WorkflowDocument } from "./types";

/**
 * @description How a workflow starts by itself
 * @summary The way the first block of a document starts it: by hand, by a
 * time, by a card, by a ticket or by an event of GitHub. Absent on the block
 * reads as `manual`.
 * @typedef {object} WorkflowTrigger
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export type WorkflowTrigger =
  | { kind: "manual" }
  | { kind: "schedule"; timing: ScheduleTiming }
  | {
      kind: "task";
      event: "created" | "moved" | "approved";
      columnId?: string;
      source?: string;
      label?: string;
    }
  | { kind: "ticket"; source: string; event: "new" | "moved"; status?: string }
  | {
      kind: "github";
      event: string;
      action?: string;
      repository?: string;
      branch?: string;
    };

/**
 * @description One thing that happened and may start a workflow
 * @summary `id` names what happened; the same thing gives the same id. `data`
 * carries texts, numbers, booleans and lists of texts, and one object of these
 * under `card`, `ticket` or `github`, up to 8,000 characters as JSON.
 * @interface WorkflowEvent
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowEvent {
  /** Unique for what happened; the same thing gives the same id. */
  id: string;
  kind: "schedule" | "task" | "ticket" | "github";
  /** In words, up to 300 characters. */
  text: string;
  projectId?: string;
  /** The one workflow it is for; only a schedule. */
  workflowId?: string;
  /** Workflow the card is given to. */
  cardWorkflowId?: string;
  /** Workflow that made the card; only on the `created` event of such a card. */
  madeByWorkflowId?: string;
  /** Texts, numbers, booleans and lists of texts; and one object of these under `card`, `ticket` or `github`. Up to 8,000 characters as JSON. */
  data: Record<string, unknown>;
}

const TRIGGER_KINDS: ReadonlySet<string> = new Set([
  "manual",
  "schedule",
  "task",
  "ticket",
  "github",
]);

/**
 * @description The trigger of a workflow document
 * @summary Reads the first block of the document (the trigger block, the
 * entry, or the first node); a block without `trigger` reads as `manual`, as
 * does a document written before the field existed.
 * @param {WorkflowDocument} document - the document to read.
 * @returns {WorkflowTrigger} the trigger the first block declares.
 * @function triggerOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function triggerOf(document: WorkflowDocument): WorkflowTrigger {
  const nodes = Array.isArray(document?.nodes) ? document.nodes : [];
  if (!nodes.length) return { kind: "manual" };
  const block =
    nodes.find((node) => node?.id === document.entry) ??
    nodes.find((node) => node?.kind === "trigger") ??
    nodes[0];
  const trigger = block?.trigger as unknown;
  if (
    !trigger ||
    typeof trigger !== "object" ||
    !TRIGGER_KINDS.has((trigger as { kind?: unknown }).kind as string)
  ) {
    return { kind: "manual" };
  }
  return trigger as WorkflowTrigger;
}

function dataOf(event: WorkflowEvent): Record<string, unknown> {
  const data = event?.data;
  return data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : {};
}

/**
 * @description Whether an event fits a trigger
 * @summary Matches only when the kind of the trigger and of the event are the
 * same. A schedule matches its kind only; the caller compares `workflowId`.
 * With `projectId` of the workflow, a `task` and a `ticket` event must have
 * the same one.
 * @param {WorkflowTrigger} trigger - the trigger of the published document.
 * @param {WorkflowEvent} event - what happened.
 * @param {string} [projectId] - the project of the workflow, when it has one.
 * @returns {boolean} `true` when the event starts the trigger.
 * @function matches
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function matches(
  trigger: WorkflowTrigger,
  event: WorkflowEvent,
  projectId?: string
): boolean {
  if (!trigger || !event || trigger.kind !== event.kind) return false;
  const data = dataOf(event);
  if (trigger.kind === "schedule") {
    return true;
  }
  if (trigger.kind === "task") {
    if (projectId !== undefined && event.projectId !== projectId) return false;
    if (data.event !== trigger.event) return false;
    if (trigger.columnId !== undefined && data.columnId !== trigger.columnId) {
      return false;
    }
    if (trigger.source !== undefined && data.source !== trigger.source) {
      return false;
    }
    if (trigger.label !== undefined) {
      const labels = data.labels;
      if (!Array.isArray(labels) || !labels.includes(trigger.label)) return false;
    }
    return true;
  }
  if (trigger.kind === "ticket") {
    if (projectId !== undefined && event.projectId !== projectId) return false;
    if (data.source !== trigger.source) return false;
    if (data.event !== trigger.event) return false;
    if (trigger.status !== undefined) {
      if (
        typeof data.status !== "string" ||
        data.status.toLowerCase() !== trigger.status.toLowerCase()
      ) {
        return false;
      }
    }
    return true;
  }
  if (trigger.kind === "github") {
    if (data.event !== trigger.event) return false;
    if (trigger.action !== undefined && data.action !== trigger.action) {
      return false;
    }
    if (trigger.repository !== undefined) {
      if (
        typeof data.repository !== "string" ||
        data.repository.toLowerCase() !== trigger.repository.toLowerCase()
      ) {
        return false;
      }
    }
    if (trigger.branch !== undefined && data.branch !== trigger.branch) {
      return false;
    }
    return true;
  }
  return false;
}
