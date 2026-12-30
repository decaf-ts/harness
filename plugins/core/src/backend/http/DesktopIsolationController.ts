/**
 * @module harness-core/backend/http/DesktopIsolationController
 * @description Route that tells the desktop application's page whether commands can be isolated.
 */
import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { DesktopIsolationService } from "../services/DesktopIsolationService.js";

/**
 * @description REST controller of the desktop isolation check
 * @class DesktopIsolationController
 * @category Plugins
 */
@Controller("desktop")
export class DesktopIsolationController {
  static readonly description =
    "Tells whether the confined modes can isolate commands on this computer.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): DesktopIsolationService {
    return Service.get<DesktopIsolationService>("harness-desktop-isolation");
  }

  /**
   * @description Whether the sandbox runner can create its namespace
   * @return {Promise<{ isolated: boolean }>} `false` when commands are refused in the confined modes.
   * @method isolation
   */
  @Get("isolation")
  async isolation(): Promise<{ isolated: boolean }> {
    return { isolated: await this.service().isolated(this.context) };
  }
}
