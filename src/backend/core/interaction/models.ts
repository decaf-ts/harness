import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  InteractionEndReason,
  InteractionKind,
  InteractionPayload,
  InteractionSnapshot,
  InteractionStatus,
  InteractionWaiter,
} from "./types";

@table("harness_interactions")
@model()
export class Interaction extends Model {
  constructor(data?: ModelArg<Interaction>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  sessionId!: string;

  @required()
  @column()
  kind!: InteractionKind;

  @required()
  @column()
  status!: InteractionStatus;

  @prop()
  payload!: InteractionPayload;

  @prop()
  answer?: Record<string, any>;

  @prop()
  reason?: string;

  @prop()
  actor?: string;

  @prop()
  credentialSource?: string;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;

  @prop()
  expiresAt?: number;

  /** Structured reason of a cancellation; omitted on answered and approved rows. */
  @prop()
  endReason?: InteractionEndReason;

  /** Live waiter that owns a pending row; omitted on settled rows. */
  @prop()
  waiter?: InteractionWaiter;
}

@table("harness_permission_selections")
@model()
export class PermissionSelection extends Model {
  constructor(data?: ModelArg<PermissionSelection>) {
    super(data);
  }

  @pk()
  sessionId!: string;

  @required()
  @column()
  preset!: string;

  @prop()
  updatedAt!: number;
}

export function toInteractionSnapshot(
  row: Interaction
): InteractionSnapshot {
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    status: row.status,
    payload: row.payload ?? {},
    ...(row.answer ? { answer: row.answer } : {}),
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.actor ? { actor: row.actor } : {}),
    ...(row.credentialSource
      ? { credentialSource: row.credentialSource }
      : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row.expiresAt ? { expiresAt: row.expiresAt } : {}),
  };
}
