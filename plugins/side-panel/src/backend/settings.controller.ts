import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { SidePanelSettings } from "../shared/models/SidePanelSettings.js";
import type { SidePanelSettingsService } from "./settings.service.js";

/** The routes the settings page calls: `GET` and `PUT /side-panel/settings`. */
@Controller("side-panel")
export class SidePanelSettingsController {
  static readonly description = "Reads and saves the side panel settings at /side-panel/settings.";

  constructor(private readonly context: DecafRequestContext) {}

  @Get("settings")
  read(): Promise<SidePanelSettings> {
    return Service.get<SidePanelSettingsService>("harness-side-panel-settings").get(this.context);
  }

  @Put("settings")
  save(@Body() body: unknown): Promise<SidePanelSettings> {
    return Service.get<SidePanelSettingsService>("harness-side-panel-settings").update(body, this.context);
  }
}
