/**
 * @module harness-hooks/ui/transport/hooks-settings.transport
 * @description App-wide replacement of the hooks settings transport.
 * @summary Holds the injection token the settings component reads before
 * building its default {@link HooksSettingsClient}, plus the provider helper
 * that binds a class to it.
 */
import { InjectionToken, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { HooksSettingsTransport } from "../../shared/contracts";

/**
 * @description Transport instance used by the Hooks settings section
 * @summary Optional: without a provided instance the component builds a
 * {@link HooksSettingsClient} from its `apiBaseUrl` and `apiToken` inputs. Bind
 * it with {@link provideHooksSettingsTransport}.
 * @const HOOKS_SETTINGS_TRANSPORT
 * @type {InjectionToken<HooksSettingsTransport>}
 */
export const HOOKS_SETTINGS_TRANSPORT =
  new InjectionToken<HooksSettingsTransport>("HOOKS_SETTINGS_TRANSPORT");

/**
 * @description Replaces the hooks settings transport of the application
 * @param {Type<T>} clazz - transport class, marked `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideHooksSettingsTransport
 */
export function provideHooksSettingsTransport<T extends HooksSettingsTransport>(
  clazz: Type<T>
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOOKS_SETTINGS_TRANSPORT, useClass: clazz },
  ]);
}
