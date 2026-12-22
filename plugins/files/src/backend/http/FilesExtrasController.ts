import "reflect-metadata";
import { Controller, Delete, Get, Param, Post, Req, Res, Sse } from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Observable } from "rxjs";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { FilesForbiddenError } from "../../shared/errors";
import type { FilesExtraJob, FilesExtraRemoval, FilesExtraSummary } from "../../shared/extras";
import { decideLocalOnlyAccess } from "../open";
import { FilesExtrasService } from "../services/FilesExtrasService";

interface PeerRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

interface ExtrasResponse {
  status(code: number): { json(body: unknown): unknown };
  writeHead(status: number, headers: Record<string, string>): unknown;
  end(body: Buffer): unknown;
}

function extras(): FilesExtrasService {
  return Service.get<FilesExtrasService>("harness-files-extras");
}

/** Installing and removing code is only for a user of this machine. */
function requireLocal(request: PeerRequest): void {
  const access = decideLocalOnlyAccess(request?.socket?.remoteAddress);
  if (!access.allowed) {
    throw new FilesForbiddenError("Extras are managed from the local machine only");
  }
}

/**
 * @description REST surface of the optional extras of the files panel
 * @summary Mounted at `/files/extras` while the files plugin is enabled. Listing
 * and file reads follow the REST authentication; install, cancel and remove also
 * require a loopback peer, checked before any lookup.
 * @class FilesExtrasController
 * @category Plugins
 */
@Controller("files/extras")
export class FilesExtrasController {
  static readonly description = "Serves the optional extras of the files panel.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the extras and their state
   * @returns {Promise<object>} `{ extras }`.
   */
  @Get()
  async list(): Promise<{ extras: FilesExtraSummary[] }> {
    return { extras: await extras().list() };
  }

  /**
   * @description Stream the install job: its present state, then each change
   * @returns {Observable<MessageEvent>} `extra` events.
   */
  @Sse("events")
  events(): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) =>
      extras().subscribe(
        (job) => subscriber.next({ type: "extra", data: job }),
        () => subscriber.complete()
      )
    );
  }

  /**
   * @description Install one extra
   * @param {string} id - extra of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @param {ExtrasResponse} response - `202` when this request started it, else `200`.
   * @returns {Promise<void>} answers the job state.
   */
  @Post(":id/install")
  async install(
    @Param("id") id: string,
    @Req() request: PeerRequest,
    @Res() response: ExtrasResponse
  ): Promise<void> {
    requireLocal(request);
    const { started, job } = await extras().install(id, this.context);
    // Nest would answer a POST with 201.
    response.status(started ? 202 : 200).json(job);
  }

  /**
   * @description Cancel the install of one extra
   * @param {string} id - extra of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @returns {Promise<FilesExtraJob>} the job state.
   */
  @Delete(":id/install")
  cancel(@Param("id") id: string, @Req() request: PeerRequest): Promise<FilesExtraJob> {
    requireLocal(request);
    return extras().cancel(id);
  }

  /**
   * @description Remove one installed extra
   * @param {string} id - extra of the list.
   * @param {PeerRequest} request - the peer must be this machine.
   * @returns {Promise<FilesExtraRemoval>} its state.
   */
  @Delete(":id")
  remove(@Param("id") id: string, @Req() request: PeerRequest): Promise<FilesExtraRemoval> {
    requireLocal(request);
    return extras().remove(id);
  }

  /**
   * @description Serve one file of an installed extra
   * @param {string} id - extra of the list.
   * @param {string} name - file name of the list.
   * @param {ExtrasResponse} response - receives the bytes.
   * @returns {Promise<void>} once sent.
   */
  @Get(":id/files/:name")
  async file(
    @Param("id") id: string,
    @Param("name") name: string,
    @Res() response: ExtrasResponse
  ): Promise<void> {
    const bytes = await extras().file(id, name);
    response.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    response.end(bytes);
  }
}
