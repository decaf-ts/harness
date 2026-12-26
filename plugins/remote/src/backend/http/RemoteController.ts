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
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  ComputerOnly,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { RemoteState } from "../../shared/contracts.js";
import type { RemoteSettings } from "../../shared/models/RemoteSettings.js";
import { RemoteService } from "../services/RemoteService.js";

interface ApprovalAccessLike {
  verify(headers?: ApprovalAccessHeaders): Promise<unknown>;
}

async function requireApproval(headers?: ApprovalAccessHeaders): Promise<void> {
  await (Service.get<any>(APPROVAL_ACCESS_SERVICE_KEY) as ApprovalAccessLike).verify(headers ?? {});
}

/**
 * @description Routes of remote control on this computer
 * @summary Every route is `@ComputerOnly()`: a device never starts, stops or
 * changes remote control. The routes marked with the approval check call
 * `ApprovalAccessService`, so a program of this computer needs the PIN when it
 * is on.
 * @class RemoteController
 * @category Plugins
 */
@Controller("remote")
@ComputerOnly()
export class RemoteController {
  static readonly description =
    "Starts and stops remote control, shows its state and its devices, and admits requests to enter.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): RemoteService {
    return Service.get<RemoteService>("harness-remote-service");
  }

  /** The state, the address, what is missing, the devices and the requests; never a secret. */
  @Get("state")
  state(): Promise<RemoteState> {
    return this.service().state(this.context);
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
    return this.service().start(body, this.context);
  }

  /** Stops remote control and leaves nothing behind. */
  @Post("stop")
  @HttpCode(200)
  stop(): Promise<RemoteState> {
    return this.service().stop(this.context);
  }

  /** Admits or denies a waiting request to enter. */
  @Post("requests/:id")
  @HttpCode(200)
  async decide(
    @Param("id") id: string,
    @Body() body: { admit?: unknown } = {},
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<RemoteState> {
    await requireApproval(headers);
    return this.service().decide(id, body?.admit === true, this.context);
  }

  /** Puts one device out. */
  @Delete("devices/:id")
  removeDevice(@Param("id") id: string): Promise<RemoteState> {
    return this.service().revokeDevice(id, this.context);
  }

  /** Puts every device out. */
  @Delete("devices")
  removeAll(): Promise<RemoteState> {
    return this.service().revokeAll(this.context);
  }
}
