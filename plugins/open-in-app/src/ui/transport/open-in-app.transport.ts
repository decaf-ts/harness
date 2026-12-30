/**
 * @module harness-open-in-app/ui/transport/open-in-app.transport
 * @description App-wide replacement of the open-in-app transport.
 * @summary Holds the injection token the split button reads when it has no `transport` input and
 * the provider helper that binds a transport to it. Without either, the component uses
 * `OpenInAppClient`.
 */
import { InjectionToken, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { OpenInAppTransport } from "../../shared/contracts";

/**
 * @description Transport instance used by every open-in-app screen without a `transport` input
 * @summary Optional: the split button falls back to `OpenInAppClient` when it is not provided. Bind
 * it with {@link provideOpenInAppTransport}.
 * @const OPEN_IN_APP_TRANSPORT
 * @type {InjectionToken<OpenInAppTransport>}
 * @memberOf module:harness-open-in-app/ui/transport/open-in-app.transport
 */
export const OPEN_IN_APP_TRANSPORT = new InjectionToken<OpenInAppTransport>(
  "OPEN_IN_APP_TRANSPORT"
);

/**
 * @description Replaces the open-in-app transport of every screen of the application
 * @summary Binds {@link OPEN_IN_APP_TRANSPORT} to one instance of the class, built by Angular, so
 * the class can inject its own dependencies.
 * @template T
 * @param {Type<T>} clazz - transport class; mark it `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideOpenInAppTransport
 * @memberOf module:harness-open-in-app/ui/transport/open-in-app.transport
 */
export function provideOpenInAppTransport<T extends OpenInAppTransport>(
  clazz: Type<T>
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: OPEN_IN_APP_TRANSPORT, useClass: clazz },
  ]);
}
