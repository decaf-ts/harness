/**
 * @module harness-remote/shared/models/RemoteSettings
 * @description Settings row of the remote control plugin.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { REMOTE_SETTINGS_TABLE } from "../constants/tables.js";
import {
  REMOTE_ACCESSES,
  type RemoteAccess,
} from "@decaf-ts/harness-plugin-sdk/shared";

/** How the phone reaches this computer. */
export const REMOTE_WAYS = ["tailscale", "cloudflare"] as const;
/** The form of a Cloudflare address. */
export const REMOTE_TUNNELS = ["quick", "named"] as const;

export type RemoteWay = (typeof REMOTE_WAYS)[number];
export type RemoteTunnel = (typeof REMOTE_TUNNELS)[number];
export { REMOTE_ACCESSES, type RemoteAccess };

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_REMOTE_SETTINGS = {
  id: "remote",
  way: "tailscale" as RemoteWay,
  tunnel: "quick" as RemoteTunnel,
  hostname: "",
  port: 3085,
  restore: true,
  open: false,
  terminal: false,
  access: "full" as RemoteAccess,
  pinOff: false,
  pinWrongs: 0,
  acceptedWay: "tailscale" as RemoteWay,
  acceptedTunnel: "quick" as RemoteTunnel,
  acceptedHostname: "",
};

/**
 * @description Settings of remote control, one row
 * @summary The row is written only by the service: the bundle closes the
 * generated route with `expose("never")`.
 * @class RemoteSettings
 * @extends Model
 * @category Plugins
 */
@table(REMOTE_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form")
@model()
export class RemoteSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Remote control of this computer from another device.";

  constructor(data?: ModelArg<RemoteSettings>) {
    super(data);
    Object.assign(this, DEFAULT_REMOTE_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.id" })
  id!: string;

  /** Which way the phone comes in. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.way", type: "select", startEmpty: false })
  way!: RemoteWay;

  /** Quick or named tunnel, for the Cloudflare way. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.tunnel", type: "select", startEmpty: false })
  tunnel!: RemoteTunnel;

  /** Domain of the named tunnel. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.hostname", type: "text" })
  hostname!: string;

  /** Port of the entry listener on 127.0.0.1. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.port", type: "number" })
  port!: number;

  /** Whether remote control opens again when the server starts. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.restore", switcher: true })
  restore!: boolean;

  /** Whether remote control was open; written by start and stop. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.open", switcher: true })
  open!: boolean;

  /** Whether an admitted limited device may use the terminal routes. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "remote.settings.terminal", switcher: true })
  terminal!: boolean;

  /** How much an admitted device may do: as the person at the computer, or limited. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "remote.settings.access",
    type: "select",
    startEmpty: false,
  })
  access!: RemoteAccess;

  /** Internal: the entry PIN was turned off, even when the vault still holds an old hash. */
  @required()
  @prop()
  @hidden()
  pinOff!: boolean;

  /** Internal: wrong entry PIN tries in a row, kept across a restart; 10 turns the PIN off. */
  @required()
  @prop()
  @hidden()
  pinWrongs!: number;

  /** Internal: the way that was accepted for the stored open state. */
  @prop()
  @hidden()
  acceptedWay!: RemoteWay;

  /** Internal: the tunnel that was accepted for the stored open state. */
  @prop()
  @hidden()
  acceptedTunnel!: RemoteTunnel;

  /** Internal: the hostname that was accepted for the stored open state. */
  @prop()
  @hidden()
  acceptedHostname!: string;
}
