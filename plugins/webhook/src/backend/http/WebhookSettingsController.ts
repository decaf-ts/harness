/**
 * @module harness-webhook/backend/http/WebhookSettingsController
 * @description Local-only settings route of the webhook plugin.
 * @summary Serves `GET /webhooks/settings` returning the effective settings
 * (never a secret value - only the environment variable name) plus the
 * registered rule ids. Non-local peers receive 403.
 */
import "reflect-metadata";
import { Controller, Get, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { WebhookSettingsResponse } from "../../shared/contracts.js";
import { WebhookForbiddenError } from "../../shared/errors.js";
import { normalizeWebhookSettings } from "../../shared/settings.js";
import { WebhookRuntimeService } from "../services/WebhookRuntimeService.js";
import { decideWebhookAccess } from "./local-access.js";

interface WebhookHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function runtimeService(): WebhookRuntimeService {
  return Service.get<WebhookRuntimeService>("harness-webhooks");
}

/**
 * @description REST controller of the webhook settings route
 * @class WebhookSettingsController
 * @category Plugins
 */
@Controller("webhooks")
export class WebhookSettingsController {
  static readonly description =
    "Serves the local-only webhook settings and registered rule ids.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the effective webhook settings and rule ids
   * @param {WebhookHttpRequest} [request] - request carrying the peer socket address.
   * @return {WebhookSettingsResponse} the settings and registered rule ids.
   * @method settings
   */
  @Get("settings")
  settings(@Req() request?: WebhookHttpRequest): WebhookSettingsResponse {
    void this.context;
    const decision = decideWebhookAccess(request?.socket?.remoteAddress);
    if (!decision.allowed) {
      throw new WebhookForbiddenError(
        decision.reason ?? "Webhook settings are local only"
      );
    }
    const runtime = runtimeService();
    return {
      settings: normalizeWebhookSettings(runtime.getSettings()),
      rules: runtime.ruleIds(),
    };
  }
}
