import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { DummySettings } from "../shared/models/DummySettings.js";
import type { DummySettingsService } from "./settings.service.js";

/** The routes the settings page calls: `GET` and `PUT /dummy/settings`. */
@Controller("dummy")
export class DummySettingsController {
  static readonly description = "Reads and saves the dummy plugin settings at /dummy/settings.";

  constructor(private readonly context: DecafRequestContext) {}

  @Get("settings")
  read(): Promise<DummySettings> {
    return Service.get<DummySettingsService>("harness-dummy-settings").get(this.context);
  }

  @Put("settings")
  save(@Body() body: unknown): Promise<DummySettings> {
    return Service.get<DummySettingsService>("harness-dummy-settings").update(body, this.context);
  }
}
