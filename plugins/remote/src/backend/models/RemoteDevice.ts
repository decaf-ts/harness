/**
 * @module harness-remote/backend/models/RemoteDevice
 * @description One admitted device; never reachable through a generated route.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { expose } from "@decaf-ts/for-nest";
import { REMOTE_DEVICES_TABLE } from "../../shared/constants/tables.js";
import type { RemoteWay } from "../../shared/models/RemoteSettings.js";

/**
 * @description One admitted device row
 * @summary `tokenHash` is the SHA-256 of the cookie value; the cookie itself is
 * never stored. The class is closed to generated CRUD routes.
 * @class RemoteDevice
 * @extends Model
 * @category Plugins
 */
@table(REMOTE_DEVICES_TABLE)
@model()
@expose("never")
export class RemoteDevice extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "One admitted remote-control device of this computer.";

  constructor(data?: ModelArg<RemoteDevice>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  label!: string;

  /** SHA-256 (hex) of the device cookie; unique. */
  @required()
  @prop()
  tokenHash!: string;

  @required()
  @prop()
  way!: RemoteWay;

  @prop()
  host!: string;

  @prop()
  enteredBy!: string;

  @required()
  @prop()
  createdAt!: number;

  @required()
  @prop()
  lastSeenAt!: number;

  @required()
  @prop()
  expiresAt!: number;
}
