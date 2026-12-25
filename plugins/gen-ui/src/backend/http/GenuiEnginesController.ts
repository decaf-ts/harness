import "reflect-metadata";
import { Controller, Delete, Get, Param, Post, Req, Res, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Observable } from "rxjs";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { GenuiError } from "../../shared/errors";
import type { GenuiEngineJob, GenuiEngineRemoval, GenuiEngineSummary } from "../../shared/engines";
import { GenuiEngineService } from "../services/GenuiEngineService";

interface PeerRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

interface EngineResponse {
  status(code: number): { json(body: unknown): unknown };
}

function engines(): GenuiEngineService {
  return Service.get<GenuiEngineService>("harness-genui-engines");
}

/** Whether the peer is this machine. */
function isLocal(remoteAddress: string | null | undefined): boolean {
  const normalized = String(remoteAddress ?? "").trim().toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

/** Installing and removing code is only for a user of this machine. */
function requireLocal(request: PeerRequest): void {
  if (!isLocal(request?.socket?.remoteAddress)) {
    throw new GenuiError("Engines are managed from the local machine only", "GenuiForbiddenError", 403);
  }
}

/**
 * @description REST surface of the lazy rendering engines of the GenUI plugin
 * @summary Mounted at `/genui/engines` while the genui plugin is enabled. Listing follows the
 * REST authentication; install, cancel and remove also require a loopback peer.
 * @class GenuiEnginesController
 * @category Plugins
 */
@Controller("genui/engines")
export class GenuiEnginesController {
  static readonly description = "Serves the lazy rendering engines of the GenUI plugin.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the engines and their state
   * @returns {Promise<object>} `{ engines }`.
   */
  @Get()
  async list(): Promise<{ engines: GenuiEngineSummary[] }> {
    return { engines: await engines().list() };
  }

  /**
   * @description Stream the install job: its present state, then each change
   * @returns {Observable<MessageEvent>} `engine` events.
   */
  @Sse("events")
  events(): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) =>
      engines().subscribe(
        (job) => subscriber.next({ type: "engine", data: job }),
        () => subscriber.complete()
      )
    );
  }

  /**
   * @description Install one engine
   * @param {string} id - engine of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @param {EngineResponse} response - `202` when this request started it, else `200`.
   * @returns {Promise<void>} answers the job state.
   */
  @Post(":id/install")
  async install(
    @Param("id") id: string,
    @Req() request: PeerRequest,
    @Res() response: EngineResponse
  ): Promise<void> {
    requireLocal(request);
    const { started, job } = await engines().install(id, this.context);
    response.status(started ? 202 : 200).json(job);
  }

  /**
   * @description Cancel the install of one engine
   * @param {string} id - engine of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @returns {Promise<GenuiEngineJob>} the job state.
   */
  @Delete(":id/install")
  cancel(@Param("id") id: string, @Req() request: PeerRequest): Promise<GenuiEngineJob> {
    requireLocal(request);
    return engines().cancel(id);
  }

  /**
   * @description Remove one installed engine
   * @param {string} id - engine of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @returns {Promise<GenuiEngineRemoval>} its state.
   */
  @Delete(":id")
  remove(@Param("id") id: string, @Req() request: PeerRequest): Promise<GenuiEngineRemoval> {
    requireLocal(request);
    return engines().remove(id);
  }
}
