/**
 * @module harness-core/backend/http/ControlUiController
 * @description HTTP surface of the control UI bridge under `/control-ui`.
 * @summary Reports attached clients and accepts the client's answers. UI operation requests reach
 * the browser through the `ControlUi` update source. All routes delegate to
 * {@link ControlUiBridgeService}.
 */
import "reflect-metadata";
import { Body, Controller, Get, Post } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { ControlUiBridgeService } from "../services/ControlUiBridgeService.js";

/** Resolve the registered control UI bridge service. */
function bridge(): ControlUiBridgeService {
  return Service.get<ControlUiBridgeService>("harness-control-ui-bridge");
}

/**
 * @description HTTP surface for attaching a browser UI to the control plugin
 * @summary Exposes the attached client status and the `/control-ui/result` answer endpoint,
 * delegating to the control UI bridge service discovered through the service registry.
 * @class ControlUiController
 * @category Plugins
 */
@Controller("control-ui")
export class ControlUiController {
  static readonly description =
    "Attaches a browser UI to the control plugin and relays UI state operations and storyboard calls.";

  /** List whether a UI is attached and the ids of the attached clients. */
  @Get("status")
  status(): Record<string, unknown> {
    const service = bridge();
    return { attached: service.connected(), clients: service.attachedClientIds() };
  }

  /** Resolve one pending UI operation with the answer sent by the attached client. */
  @Post("result")
  result(
    @Body()
    body: {
      clientId?: string;
      id?: string;
      ok?: boolean;
      result?: unknown;
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
    }
  ): Record<string, unknown> {
    const resolved = bridge().resolveResult({
      clientId: String(body?.clientId ?? ""),
      id: String(body?.id ?? ""),
      ok: body?.ok === true,
      result: body?.result,
      error: body?.error,
    });
    return { ok: true, resolved };
  }
}
