import "reflect-metadata";
import { createHash } from "node:crypto";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";

/**
 * @description Closed id of a conversation deleted for good
 * @summary Kept so a late write for the conversation is refused after a restart too. The row has
 * only a one-way hash: neither the id nor anything of the conversation can be read from it.
 * @class DeletedSession
 * @category Session
 */
@table("harness_deleted_sessions")
@model()
export class DeletedSession extends Model {
  constructor(data?: ModelArg<DeletedSession>) {
    super(data);
  }

  /** {@link deletedSessionKey} of the conversation id. */
  @pk()
  id!: string;
}

/**
 * @description Key of a deleted conversation in {@link DeletedSession}
 * @param {string} sessionId - conversation id.
 * @return {string} SHA-256 of the id, in hexadecimal.
 * @function deletedSessionKey
 * @category Session
 */
export function deletedSessionKey(sessionId: string): string {
  return createHash("sha256").update(sessionId, "utf8").digest("hex");
}
