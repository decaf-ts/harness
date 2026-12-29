import "reflect-metadata";
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceGpuView, VoiceModelView } from "../../shared/catalog.js";
import { VoiceForbiddenError } from "../../shared/errors.js";
import type { VoiceInstallState } from "../../shared/health.js";
import { decideVoiceAccess } from "../loopback.js";
import type { VoiceGpuService } from "../services/VoiceGpuService.js";
import type { VoiceModelsService } from "../services/VoiceModelsService.js";
/** Request carrying the peer socket address, as Nest hands it over. */
interface VoiceHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

const models = (): VoiceModelsService => Service.get<VoiceModelsService>("harness-voice-models");
const gpu = (): VoiceGpuService => Service.get<VoiceGpuService>("harness-voice-gpu");

function assertLocal(request: VoiceHttpRequest): void {
  if (!decideVoiceAccess(request?.socket?.remoteAddress).allowed) {
    throw new VoiceForbiddenError("Installing and removing is only allowed from the local machine");
  }
}

/**
 * @description The routes of the models and the graphics card
 * @summary Reading answers like the status; what installs or removes answers only to the
 * machine itself. Only the install reads a body, the optional `{ replace }`.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceModelsController
 * @category Plugins
 */
@Controller("voice")
export class VoiceModelsController {
  static readonly description = "Serves the voice models and the graphics acceleration.";

  constructor(private readonly context: DecafRequestContext) {}

  /** `GET /voice/models`: the catalogue with the state of each model. */
  @Get("models")
  async list(): Promise<{ items: VoiceModelView[] }> {
    return { items: await models().list(this.context) };
  }

  /**
   * Starts the install of a model and of its engine; 403 from another machine, 404 unknown. The
   * optional body `{ replace: string[] }` names Whisper models to remove once this one is ready;
   * 400 when it is not a list of other Whisper models.
   */
  @Post("models/:id/install")
  @HttpCode(202)
  install(
    @Param("id") id: string,
    @Req() request: VoiceHttpRequest,
    @Body() body?: { replace?: unknown }
  ): Promise<VoiceInstallState> {
    assertLocal(request);
    return models().install(id, body?.replace, this.context);
  }

  /**
   * Links the file OpenWhispr already downloaded, checking size and SHA-256; 403 from another
   * machine, 404 unknown, 409 installed or installing, 422 no matching file or wrong hash.
   */
  @Post("models/:id/import")
  @HttpCode(202)
  import(@Param("id") id: string, @Req() request: VoiceHttpRequest): Promise<VoiceInstallState> {
    assertLocal(request);
    return models().import(id, this.context);
  }

  /** Stops that install; 403 from another machine, 404 unknown. */
  @Post("models/:id/cancel")
  @HttpCode(200)
  cancel(@Param("id") id: string, @Req() request: VoiceHttpRequest): Promise<VoiceInstallState> {
    assertLocal(request);
    return models().cancel(id, this.context);
  }

  /** Removes a model; 403 from another machine, 404 unknown, 409 in use or installing. */
  @Delete("models/:id")
  remove(@Param("id") id: string, @Req() request: VoiceHttpRequest): Promise<VoiceInstallState> {
    assertLocal(request);
    return models().remove(id, this.context);
  }

  /** `GET /voice/gpu`: the card, its drivers and the install. */
  @Get("gpu")
  card(): Promise<VoiceGpuView> {
    return gpu().view(this.context);
  }

  /** Turns the acceleration on; 403 from another machine, 409 with no card for it. */
  @Post("gpu/enable")
  @HttpCode(202)
  enable(@Req() request: VoiceHttpRequest): Promise<VoiceGpuView> {
    assertLocal(request);
    return gpu().enable(this.context);
  }

  /** Turns it off; the installed driver packs stay on the disk. 403 from another machine. */
  @Post("gpu/disable")
  @HttpCode(200)
  disable(@Req() request: VoiceHttpRequest): Promise<VoiceGpuView> {
    assertLocal(request);
    return gpu().disable(this.context);
  }

  /** Removes the downloaded driver packs from the disk; 403 from another machine. */
  @Post("gpu/remove")
  @HttpCode(200)
  removePacks(@Req() request: VoiceHttpRequest): Promise<VoiceGpuView> {
    assertLocal(request);
    return gpu().remove(this.context);
  }
}
