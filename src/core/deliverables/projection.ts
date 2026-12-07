import type { Deliverable } from "./models";
import {
  DELIVERABLE_REFERENCE_SCHEME,
  type DeliverableView,
} from "./types";

/**
 * @description Build the durable reference string for a deliverable id
 * @param {string} id - the deliverable id.
 * @returns {string} a `deliverable://<id>` reference.
 * @function deliverableReference
 * @category Deliverables
 */
export function deliverableReference(id: string): string {
  return `${DELIVERABLE_REFERENCE_SCHEME}://${id}`;
}

/**
 * @description Project a persisted deliverable into its public view
 * @summary Drops owner and absolute filesystem details while keeping the stable
 * reference, the workspace-relative path, and the last observed fingerprint so
 * the view is safe to hand to a client or session log.
 * @param {Deliverable} deliverable - the persisted record.
 * @returns {DeliverableView} the public projection.
 * @function projectDeliverable
 * @category Deliverables
 */
export function projectDeliverable(deliverable: Deliverable): DeliverableView {
  return {
    id: deliverable.id,
    reference: deliverable.reference,
    kind: deliverable.kind,
    title: deliverable.title,
    path: deliverable.path,
    ...(deliverable.mimeType !== undefined
      ? { mimeType: deliverable.mimeType }
      : {}),
    ...(deliverable.description !== undefined
      ? { description: deliverable.description }
      : {}),
    status: deliverable.status,
    ...(deliverable.sha256 !== undefined
      ? { sha256: deliverable.sha256 }
      : {}),
    ...(deliverable.size !== undefined ? { size: deliverable.size } : {}),
    ...(deliverable.mtimeMs !== undefined
      ? { mtimeMs: deliverable.mtimeMs }
      : {}),
    sessionId: deliverable.sessionId,
    createdAt: deliverable.createdAt,
    updatedAt: deliverable.updatedAt,
  };
}
