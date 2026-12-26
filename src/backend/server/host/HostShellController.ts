import "reflect-metadata";
import {
  Controller,
  Get,
  Headers,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { HostAccessGuard } from "./access";
import { StaticShellService } from "./StaticShellService";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

interface HostShellRequest {
  readonly url?: string;
  readonly method?: string;
}

const SHELL_PREFIX = "/host/shell";

@ComputerOnly()
@Controller("host")
@UseGuards(HostAccessGuard)
export class HostShellController {
  constructor(
    private readonly context: DecafRequestContext,
    @Service("harness-host-static-shell")
    private readonly shell: StaticShellService
  ) {}

  @Get("shell")
  root(
    @Req() request: HostShellRequest,
    @Res() response: any,
    @Headers("if-none-match") ifNoneMatch?: string
  ): Promise<void> {
    return this.render(request, response, ifNoneMatch);
  }

  @Get("shell/*path")
  nested(
    @Req() request: HostShellRequest,
    @Res() response: any,
    @Headers("if-none-match") ifNoneMatch?: string
  ): Promise<void> {
    return this.render(request, response, ifNoneMatch);
  }

  private async render(
    request: HostShellRequest,
    response: any,
    ifNoneMatch?: string
  ): Promise<void> {
    const url = new URL(request.url ?? "/", "http://localhost");
    const sliced = url.pathname.startsWith(SHELL_PREFIX)
      ? url.pathname.slice(SHELL_PREFIX.length)
      : url.pathname;
    const requestPath = sliced.length === 0 ? "/" : sliced;
    const served = await this.shell.serve(
      {
        requestPath,
        method: request.method,
        ifNoneMatch,
      },
      this.context
    );
    response.status(served.status);
    for (const [name, value] of Object.entries(served.headers)) {
      response.setHeader(name, value);
    }
    if (served.body === undefined) {
      response.end();
      return;
    }
    response.send(served.body);
  }
}
