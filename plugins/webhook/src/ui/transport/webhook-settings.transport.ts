/**
 * @module harness-webhook/ui/transport/webhook-settings.transport
 * @description App-wide replacement of the webhook settings transport.
 * @summary Holds the injection token the settings section reads before building
 * its default {@link WebhookSettingsClient}, plus the provider helper that
 * binds a class to it.
 */
import { InjectionToken, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { WebhookSettingsTransport } from "../../shared/contracts";

/**
 * @description Transport instance used by the Webhooks settings section
 * @summary Optional: without a provided instance the component builds a
 * {@link WebhookSettingsClient} from its `apiBaseUrl` and `apiToken` inputs.
 * Bind it with {@link provideWebhookSettingsTransport}.
 * @const WEBHOOK_SETTINGS_TRANSPORT
 * @type {InjectionToken<WebhookSettingsTransport>}
 */
export const WEBHOOK_SETTINGS_TRANSPORT =
  new InjectionToken<WebhookSettingsTransport>("WEBHOOK_SETTINGS_TRANSPORT");

/**
 * @description Replaces the webhook settings transport of the application
 * @param {Type<T>} clazz - transport class, marked `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideWebhookSettingsTransport
 */
export function provideWebhookSettingsTransport<
  T extends WebhookSettingsTransport
>(clazz: Type<T>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: WEBHOOK_SETTINGS_TRANSPORT, useClass: clazz },
  ]);
}
