import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_PIN_HEADER,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { RemoteQrView, RemoteSignInView, RemoteState } from "../../shared/contracts.js";
import { RemoteEntryPinRequiredError } from "../../shared/errors.js";
import type { RemoteSettings } from "../../shared/models/RemoteSettings.js";
import { RemoteService } from "../services/RemoteService.js";

interface ApprovalAccessLike {
  verify(headers?: ApprovalAccessHeaders): Promise<unknown>;
}

interface HeaderWriter {
  setHeader(name: string, value: string): void;
}

async function requireApproval(headers?: ApprovalAccessHeaders): Promise<void> {
  await (Service.get<any>(APPROVAL_ACCESS_SERVICE_KEY) as ApprovalAccessLike).verify(headers ?? {});
}

function headerOf(headers: ApprovalAccessHeaders | undefined, name: string): string | undefined {
  const value = headers?.[name];
  const text = (Array.isArray(value) ? value.join(",") : (value ?? "")).trim();
  return text.length ? text : undefined;
}

/**
 * @description Routes of remote control on this computer
 * @summary Under the limited choice the device list keeps `/remote` out; a
 * device with full access answers as the person at the computer. The routes
 * marked with the approval check call `ApprovalAccessService`, so a program of
 * this computer needs the PIN when it is on.
 * @class RemoteController
 * @category Plugins
 */
@Controller("remote")
export class RemoteController {
  static readonly description =
    "Starts and stops remote control, shows its state and its devices, and admits requests to enter.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): RemoteService {
    return Service.get<RemoteService>("harness-remote-service");
  }

  /** The state, the address, what is missing, the devices and the requests; never a secret. */
  @Get("state")
  state(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().state(this.context), headers);
  }

  /** Tells a page on an admitted device that it may Leave, as full access also shows the state. */
  private async shown(result: Promise<RemoteState>, headers?: ApprovalAccessHeaders): Promise<RemoteState> {
    const state = await result;
    const visitor = remoteVisitorOf({
      headers: (headers ?? {}) as Record<string | symbol, unknown>,
    });
    return visitor ? { ...state, device: true } : state;
  }

  /** The settings row. */
  @Get("settings")
  settings(): Promise<RemoteSettings> {
    return Service.get<any>("harness-remote-settings").get(this.context);
  }

  /** Saves the settings; asks the approval check first. */
  @Put("settings")
  async saveSettings(
    @Body() body: unknown,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteSettings> {
    await requireApproval(headers);
    return this.service().saveSettings(body, this.context);
  }

  /** Starts remote control; a public address also needs `{ accepted: true }`. */
  @Post("start")
  @HttpCode(200)
  async start(
    @Body() body: { accepted?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    await requireApproval(headers);
    return this.shown(this.service().start(body, this.context), headers);
  }

  /** Stops remote control and leaves nothing behind. */
  @Post("stop")
  @HttpCode(200)
  stop(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().stop(this.context), headers);
  }

  /**
   * Whether the confirmation PIN of Settings > General is on.
   * The workspaces plugin keeps it; an absent owner means it is off.
   */
  private async confirmationPinOn(): Promise<boolean> {
    try {
      const settings = Service.get<any>("harness-workspace-settings");
      return (await settings?.pinEnabled?.(this.context)) === true;
    } catch {
      return false;
    }
  }

  /**
   * The entry PIN gate of the owner route: when the confirmation PIN is off and the
   * entry PIN of Remote control is on, the printed PIN is checked (and counted) before
   * a code is made. With both on, only the confirmation PIN is asked.
   */
  private async requireEntryPin(headers?: ApprovalAccessHeaders): Promise<void> {
    if (await this.confirmationPinOn()) return;
    if (!(await this.service().entryPinEnabled(this.context))) return;
    const pin = headerOf(headers, APPROVAL_PIN_HEADER);
    if (!pin) throw new RemoteEntryPinRequiredError();
    await this.service().verifyEntryPin(pin, this.context);
  }

  /**
   * Shows one new code of entry and its link to the sign-in page; never a secret in state.
   * With the confirmation PIN off and the entry PIN on, the entry PIN is checked first,
   * with the wrong-try limit of the entry PIN, and no code is made when it fails.
   */
  @Post("qr")
  @HttpCode(200)
  async showQr(
    @Headers() headers: ApprovalAccessHeaders = {},
    @Res({ passthrough: true }) response?: HeaderWriter
  ): Promise<RemoteQrView> {
    await requireApproval(headers);
    await this.requireEntryPin(headers);
    response?.setHeader("cache-control", "no-store");
    return this.service().showQr(this.context);
  }

  /** Ends the current code of entry. */
  @Delete("qr")
  async cancelQr(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().cancelQr(this.context), headers);
  }

  /** Turns the entry PIN on with the chosen 4 to 12 digit PIN, or off; the PIN is never answered back. */
  @Put("pin")
  async setPin(
    @Body() body: { on?: unknown; pin?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {},
    @Res({ passthrough: true }) response?: HeaderWriter
  ): Promise<{ pin?: string }> {
    await requireApproval(headers);
    response?.setHeader("cache-control", "no-store");
    return this.service().setPin(body?.on, body?.pin, this.context);
  }

  /** Saves the Cloudflare tunnel token in the vault; empty text keeps it. */
  @Put("tunnel-token")
  async setTunnelToken(
    @Body() body: { token?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {},
    @Res({ passthrough: true }) response?: HeaderWriter
  ): Promise<{ saved: boolean }> {
    await requireApproval(headers);
    response?.setHeader("cache-control", "no-store");
    return this.service().setTunnelToken(body?.token, this.context);
  }

  /** Starts the download of cloudflared after the acceptance; answers 202 with the state. */
  @Post("cloudflared")
  @HttpCode(202)
  async startCloudflared(
    @Body() body: { accepted?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    await requireApproval(headers);
    return this.shown(this.service().startCloudflaredDownload(body?.accepted, this.context), headers);
  }

  /** Cancels the cloudflared download and answers the state. */
  @Delete("cloudflared")
  cancelCloudflared(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().cancelCloudflaredDownload(this.context), headers);
  }

  /** Installs what is missing with one click after the acceptance; answers 202 with the state. */
  @Post("install")
  @HttpCode(202)
  async startInstall(
    @Body() body: { accepted?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    await requireApproval(headers);
    return this.shown(this.service().startInstall(body?.accepted, this.context), headers);
  }

  /** Cancels the install of what is missing and answers the state. */
  @Delete("install")
  cancelInstall(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().cancelInstall(this.context), headers);
  }

  /** Starts the Tailscale login and answers the official sign-in link `tailscale up` printed, when it came. */
  @Post("login")
  @HttpCode(200)
  async startSignIn(
    @Headers() headers: ApprovalAccessHeaders = {},
    @Res({ passthrough: true }) response?: HeaderWriter
  ): Promise<RemoteSignInView> {
    await requireApproval(headers);
    response?.setHeader("cache-control", "no-store");
    return this.service().startSignIn(this.context);
  }

  /** Admits or denies a waiting request to enter. */
  @Post("requests/:id")
  @HttpCode(200)
  async decide(
    @Param("id") id: string,
    @Body() body: { admit?: unknown; code?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    await requireApproval(headers);
    return this.shown(
      this.service().decide(id, body?.admit === true, body?.code, this.context),
      headers
    );
  }

  /** Puts one device out. */
  @Delete("devices/:id")
  removeDevice(
    @Param("id") id: string,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    return this.shown(this.service().revokeDevice(id, this.context), headers);
  }

  /** Puts every device out. */
  @Delete("devices")
  removeAll(@Headers() headers: ApprovalAccessHeaders = {}): Promise<RemoteState> {
    return this.shown(this.service().revokeAll(this.context), headers);
  }
}
