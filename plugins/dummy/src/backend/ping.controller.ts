import "reflect-metadata";
import { Controller, Get, Res } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { DummySettingsService } from "./settings.service.js";

interface DummyHttpResponse {
  status(code: number): DummyHttpResponse;
  setHeader?(name: string, value: string): void;
  send(body: string): void;
}

@Controller("dummy")
export class DummyController {
  static readonly description =
    "Serves the dummy plugin ping endpoint at GET /dummy/ping.";

  constructor(private readonly context: DecafRequestContext) {}

  @Get("ping")
  async ping(@Res() res: DummyHttpResponse): Promise<void> {
    const { reply, repeat, letters, lines } = await Service.get<DummySettingsService>("harness-dummy-settings").get(this.context);
    res.setHeader?.("content-type", "text/plain; charset=utf-8");
    res.status(200).send(Array(repeat).fill(letters === "upper" ? reply.toUpperCase() : reply).join(lines ? "\n" : " "));
  }
}
