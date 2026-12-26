/**
 * @module harness-webhook/backend/http/WebhookSettingsController
 * @description Local-only settings route of the webhook plugin.
 * @summary Serves `GET /webhooks/settings` returning the effective settings
 * (never a secret value - only the environment variable name) plus the
 * registered rule ids, and `POST /webhooks/settings` saving them. Non-local peers receive 403.
 */
import "reflect-metadata";
import { Body, Controller, Get, Post, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { WebhookSettingsResponse } from "../../shared/contracts.js";
import { WebhookForbiddenError } from "../../shared/errors.js";
import { WebhookRuntimeService } from "../services/WebhookRuntimeService.js";
import { WebhookSettingsService } from "../services/WebhookSettingsService.js";
import { decideWebhookAccess } from "./local-access.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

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
    "Serves and saves the local-only webhook settings; lists the registered rule ids.";

  constructor(private readonly context: DecafRequestContext) {}

  private assertLocal(request?: WebhookHttpRequest): void {
    const decision = decideWebhookAccess(request?.socket?.remoteAddress);
    if (!decision.allowed) {
      throw new WebhookForbiddenError(
        decision.reason ?? "Webhook settings are local only"
      );
    }
  }

  /**
   * @description Read the effective webhook settings and rule ids
   * @param {WebhookHttpRequest} [request] - request carrying the peer socket address.
   * @return {WebhookSettingsResponse} the settings and registered rule ids.
   * @method settings
   */
  @Get("settings")
  settings(@Req() request?: WebhookHttpRequest): WebhookSettingsResponse {
    void this.context;
    this.assertLocal(request);
    // Read from the store, not the runtime: this route also answers while the plugin is off.
    return {
      settings: Service.get<WebhookSettingsService>("harness-webhook-settings").snapshot(),
      rules: runtimeService().ruleIds(),
    };
  }

  /**
   * @description Save the webhook settings
   * @param {unknown} body - a whole settings document.
   * @param {WebhookHttpRequest} [request] - request carrying the peer socket address.
   * @return {Promise<WebhookSettingsResponse>} the saved settings and registered rule ids.
   * @method save
   */
  @ComputerOnly()
  @Post("settings")
  async save(
    @Body() body: unknown,
    @Req() request?: WebhookHttpRequest
  ): Promise<WebhookSettingsResponse> {
    this.assertLocal(request);
    await Service.get<WebhookSettingsService>("harness-webhook-settings").save(body, this.context);
    return this.settings(request);
  }
}
