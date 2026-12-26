import "reflect-metadata";
import { Controller, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { VoiceForbiddenError } from "../../shared/errors.js";
import type { VoiceHealthView, VoiceInstallState } from "../../shared/health.js";
import { decideVoiceAccess } from "../loopback.js";
import type { VoiceHealthService } from "../services/VoiceHealthService.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

/** Request carrying the peer socket address, as Nest hands it over. */
interface VoiceHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function healthService(): VoiceHealthService {
  return Service.get<VoiceHealthService>("harness-voice-health");
}

function assertLocal(request: VoiceHttpRequest): void {
  const access = decideVoiceAccess(request?.socket?.remoteAddress);
  if (!access.allowed) throw new VoiceForbiddenError("A repair is only allowed from the local machine");
}

/**
 * @description The health routes of the voice plugin
 * @summary `GET /voice/health`, `POST /voice/health/:id/fix` and `.../cancel`. A repair
 * installs on the machine, so it answers only to the machine itself; no body is read.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceHealthController
 * @category Plugins
 */
@Controller("voice/health")
export class VoiceHealthController {
  static readonly description = "Says what the voice plugin needs and repairs it.";

  constructor(private readonly context: DecafRequestContext) {}

  /** The rows and the platform of the server. */
  @Get()
  list(): Promise<VoiceHealthView> {
    return healthService().list(this.context);
  }

  /** Starts the repair of one row. */
  @ComputerOnly()
  @Post(":id/fix")
  @HttpCode(202)
  fix(@Param("id") id: string, @Req() request: VoiceHttpRequest): Promise<VoiceInstallState> {
    assertLocal(request);
    return healthService().fix(id, this.context);
  }

  /** Stops the repair of one row. */
  @ComputerOnly()
  @Post(":id/cancel")
  @HttpCode(200)
  cancel(@Param("id") id: string, @Req() request: VoiceHttpRequest): Promise<VoiceInstallState> {
    assertLocal(request);
    return healthService().cancel(id, this.context);
  }
}
