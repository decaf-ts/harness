import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { DeliverableKind, DeliverableStatus } from "./types";

/**
 * @description Durable record of one artifact an agent presented
 * @summary Persists the stable reference, the workspace-relative path, the
 * owner/session scope, and the last observed file fingerprint. `path` is always
 * relative to the configured workspace root so the row is portable across
 * hosts; the ledger resolves it back to an absolute path for change detection.
 * @class Deliverable
 * @extends Model
 * @category Deliverables
 */
@table("harness_deliverables")
@model()
export class Deliverable extends Model {
  constructor(data?: ModelArg<Deliverable>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  owner!: string;

  @required()
  @column()
  sessionId!: string;

  @required()
  @column()
  kind!: DeliverableKind;

  @required()
  @column()
  title!: string;

  @required()
  @column()
  path!: string;

  @required()
  @column()
  reference!: string;

  @required()
  @column()
  status!: DeliverableStatus;

  @prop()
  mimeType?: string;

  @prop()
  description?: string;

  @prop()
  sha256?: string;

  @prop()
  size?: number;

  @prop()
  mtimeMs?: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
