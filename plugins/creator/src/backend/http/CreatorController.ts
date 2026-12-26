import "reflect-metadata";
import { Body, Controller, Get, Post, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import {
  CREATOR_UNLOCK_SERVICE_KEY,
  CreatorUnlockService,
  type CreatorStatus,
} from "../unlock/CreatorUnlockService.js";
import {
  CREATOR_RATE_LIMITED_CODE,
  CREATOR_WRONG_KEY_CODE,
  CreatorRateLimitError,
  CreatorUnlockError,
} from "../unlock/errors.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

interface CreatorUnlockBody {
  key?: unknown;
}

interface CreatorHttpResponse {
  status(code: number): CreatorHttpResponse;
  json(body: unknown): void;
  setHeader?(name: string, value: string): void;
}

function unlockService(): CreatorUnlockService {
  return Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY);
}

/**
 * @description HTTP surface for the creator with-ai unlock.
 * @summary Mounted at `/creator` when the creator plugin is boot-allowlisted,
 * because `registerController` must run before the Nest module snapshots its
 * controllers. `GET /creator/status` returns a key-free status, `POST
 * /creator/unlock` accepts a password and returns the status on success or
 * `400 { code: "WRONG_KEY" }` on failure, and `POST /creator/lock` wipes the
 * key and disposes the provider. No response, header, or log ever contains the
 * key.
 * @class CreatorController
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * const status = await fetch("http://127.0.0.1:3080/creator/status").then(
 *   (response) => response.json(),
 * );
 * console.log(status.unlocked);
 * ```
 */
@ComputerOnly()
@Controller("creator")
export class CreatorController {
  static readonly description =
    "Exposes the creator unlock status, unlock, and lock endpoints under /creator.";

  /**
   * @description Read the key-free unlock status
   * @return {CreatorStatus} the current status.
   */
  @Get("status")
  status(): CreatorStatus {
    return unlockService().status();
  }

  /**
   * @description Unlock the gated subset with a supplied key
   * @summary Writes the success status, or a stable machine code on failure,
   * directly so the UI receives a small contract independent of the decaf error
   * envelope. The key is never reflected back.
   * @param {CreatorUnlockBody} body - `{ key }`.
   * @param {CreatorHttpResponse} res - the raw response.
   * @return {Promise<void>} resolves after the response is written.
   */
  @Post("unlock")
  async unlock(
    @Body() body: CreatorUnlockBody,
    @Res() res: CreatorHttpResponse
  ): Promise<void> {
    const key =
      body && typeof body === "object"
        ? (body as CreatorUnlockBody).key
        : undefined;
    try {
      const status = await unlockService().unlock(key, "ui");
      res.status(200).json(status);
    } catch (error: unknown) {
      if (error instanceof CreatorUnlockError) {
        res.status(400).json({ code: CREATOR_WRONG_KEY_CODE });
        return;
      }
      if (error instanceof CreatorRateLimitError) {
        res.setHeader?.(
          "Retry-After",
          String(Math.ceil(error.retryAfterMs / 1000))
        );
        res.status(429).json({
          code: CREATOR_RATE_LIMITED_CODE,
          retryAfterMs: error.retryAfterMs,
        });
        return;
      }
      throw error;
    }
  }

  /**
   * @description Lock the gated subset and wipe the in-memory key
   * @return {CreatorStatus} the locked status.
   */
  @Post("lock")
  lock(): CreatorStatus {
    return unlockService().lock();
  }
}
