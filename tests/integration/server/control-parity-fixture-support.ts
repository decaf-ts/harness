import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  UnauthorizedException,
} from "@nestjs/common";

export const CONTROL_PARITY_FIXTURE_ID = "harness-control-parity-fixture";
export const CONTROL_PARITY_FIXTURE_GLOBAL =
  "__HARNESS_CONTROL_PARITY_FIXTURE__";

@Controller("control-parity")
export class ParityController {
  constructor() {}

  @Get("ping")
  ping() {
    return { ok: true, version: 1 };
  }

  @Get("headers")
  headers(@Headers() headers: Record<string, unknown>) {
    return {
      authorization: headers.authorization ?? null,
      approvalToken: headers["x-harness-approval-token"] ?? null,
      approvalPin: headers["x-harness-approval-pin"] ?? null,
    };
  }

  @Get("secure")
  secure(@Headers() headers: Record<string, unknown>) {
    if (!headers.authorization) {
      throw new UnauthorizedException("credential required");
    }
    return { authorized: true, authorization: headers.authorization };
  }

  @Post("echo")
  echo(@Body() body: Record<string, unknown>) {
    return { echoed: body ?? {}, version: 1 };
  }

  @Get("credentials/:id")
  credentialGet(@Param("id") id: string) {
    return {
      id,
      key: "PARITY_CREDENTIAL",
      secretRef: "secretRef:PARITY_CREDENTIAL",
      value: "sk-live-parity-secret",
      secretValue: "sk-live-parity-secret",
      secret: "sk-live-parity-secret",
      plaintext: "sk-live-parity-secret",
      password: "sk-live-parity-secret",
      apiKey: "sk-live-parity-secret",
      nested: {
        secret: "sk-live-parity-secret",
        label: "kept",
      },
    };
  }

  @Put("settings")
  saveSettings(@Body() body: Record<string, unknown>) {
    return { saved: true, keys: Object.keys(body ?? {}) };
  }
}

export function installControlParityFixture(): void {
  (globalThis as Record<string, unknown>)[CONTROL_PARITY_FIXTURE_GLOBAL] = {
    ParityController,
  };
}
