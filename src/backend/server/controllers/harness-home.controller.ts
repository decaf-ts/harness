import "reflect-metadata";
import { Body, Controller, Get, Headers, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { InternalError } from "@decaf-ts/db-decorators";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorIsLimited,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { chooseHarnessHome } from "../../core/home/choose";
import { harnessHomeState } from "../../core/home/state";
import type { HarnessHomeState } from "../../../shared/home";

/**
 * @description HTTP surface of the global folder of the harness
 * @summary `GET /harness-home` reads the folder in use and the state of a
 * pending choice; `PUT /harness-home` stores `{ path }` for the next start.
 * Only the person at the computer or a device with full access may change it;
 * a limited device is refused with `403`.
 * @class HarnessHomeController
 * @category Server
 */
@Controller("harness-home")
export class HarnessHomeController {
  static readonly description =
    "Reads the global folder of the harness and chooses the folder of the next start.";

  /**
   * @description Read the state of the global folder
   * @return {Promise<HarnessHomeState>} the folder in use, its source, whether
   * it is read only, the pending folder, whether a restart is needed and the
   * last copy failure.
   * @method get
   */
  @Get()
  get(): Promise<HarnessHomeState> {
    return harnessHomeState();
  }

  /**
   * @description Choose the folder of the next start
   * @summary Validates and stores the choice; the copy happens at the next
   * start. A limited device is refused in plain words.
   * @param {unknown} body - `{ path }` with the absolute folder path.
   * @param {ApprovalAccessHeaders} [headers] - request headers; identifies an admitted device.
   * @return {Promise<HarnessHomeState>} the state with `restartRequired: true`.
   * @throws {InternalError} `ComputerOnlyError` (403) for a limited device.
   * @throws {HarnessHomeError} (400) for a refused path, with its `reason`.
   * @method choose
   */
  @Put()
  async choose(
    @Body() body: unknown,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<HarnessHomeState> {
    const visitor = remoteVisitorOf({
      headers: headers as Record<string | symbol, unknown>,
    });
    if (remoteVisitorIsLimited(visitor)) {
      throw new InternalError(
        "A device may not change the folders of the computer",
        "ComputerOnlyError",
        403
      );
    }
    await Service.get<
      Service & { verify(headers: ApprovalAccessHeaders): Promise<unknown> }
    >(APPROVAL_ACCESS_SERVICE_KEY).verify(headers);
    return chooseHarnessHome(body);
  }
}
