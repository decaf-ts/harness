/**
 * @module harness-open-with/ui/transport/open-with.transport
 * @description App-wide replacement of the open-with transport.
 * @summary Holds the injection token the split button reads when it has no `transport` input and
 * the provider helper that binds a transport to it. Without either, the component uses
 * `OpenWithClient`.
 */
import { InjectionToken, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { OpenWithTransport } from "../../shared/contracts";

/**
 * @description Transport instance used by every open-with screen without a `transport` input
 * @summary Optional: the split button falls back to `OpenWithClient` when it is not provided. Bind
 * it with {@link provideOpenWithTransport}.
 * @const OPEN_WITH_TRANSPORT
 * @type {InjectionToken<OpenWithTransport>}
 * @memberOf module:harness-open-with/ui/transport/open-with.transport
 */
export const OPEN_WITH_TRANSPORT = new InjectionToken<OpenWithTransport>(
  "OPEN_WITH_TRANSPORT"
);

/**
 * @description Replaces the open-with transport of every screen of the application
 * @summary Binds {@link OPEN_WITH_TRANSPORT} to one instance of the class, built by Angular, so
 * the class can inject its own dependencies.
 * @template T
 * @param {Type<T>} clazz - transport class; mark it `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideOpenWithTransport
 * @memberOf module:harness-open-with/ui/transport/open-with.transport
 */
export function provideOpenWithTransport<T extends OpenWithTransport>(
  clazz: Type<T>
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: OPEN_WITH_TRANSPORT, useClass: clazz },
  ]);
}
