import "reflect-metadata";
import { Controller, Get, Res } from "@nestjs/common";

export const DUMMY_PING_REPLY = "DUMMY PLUGIN OK";

interface DummyHttpResponse {
  status(code: number): DummyHttpResponse;
  setHeader?(name: string, value: string): void;
  send(body: string): void;
}

@Controller("dummy")
export class DummyController {
  @Get("ping")
  ping(@Res() res: DummyHttpResponse): void {
    res.setHeader?.("content-type", "text/plain; charset=utf-8");
    res.status(200).send(DUMMY_PING_REPLY);
  }
}
