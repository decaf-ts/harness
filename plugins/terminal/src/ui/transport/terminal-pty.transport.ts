/**
 * @module harness-terminal/ui/transport/terminal-pty.transport
 * @description App-wide replacement of the terminal PTY transport.
 * @summary Holds the injection token `TerminalComponent` reads when it has no `transport` input and
 * the provider helper that binds a class to it. Without either, the component uses
 * `TerminalPtyClient`.
 */
import { InjectionToken, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { TerminalPtyTransport } from "../../shared/contracts";

/**
 * @description Transport instance used by every terminal without a `transport` input
 * @summary Optional: the terminal falls back to `TerminalPtyClient` when it is not provided. Bind it
 * with {@link provideTerminalPtyTransport}.
 * @const TERMINAL_PTY_TRANSPORT
 * @type {InjectionToken<TerminalPtyTransport>}
 * @memberOf module:harness-terminal/ui/transport/terminal-pty.transport
 */
export const TERMINAL_PTY_TRANSPORT = new InjectionToken<TerminalPtyTransport>(
  "TERMINAL_PTY_TRANSPORT"
);

/**
 * @description Replaces the PTY transport of every terminal of the application
 * @summary Binds {@link TERMINAL_PTY_TRANSPORT} to one instance of the class, built by Angular, so
 * the class can inject its own dependencies.
 * @template T
 * @param {Type<T>} clazz - transport class; mark it `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideTerminalPtyTransport
 * @memberOf module:harness-terminal/ui/transport/terminal-pty.transport
 * @example
 * ```typescript
 * bootstrapApplication(App, {
 *   providers: [provideTerminalPtyTransport(WebSocketPtyTransport)],
 * });
 * ```
 */
export function provideTerminalPtyTransport<T extends TerminalPtyTransport>(
  clazz: Type<T>
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: TERMINAL_PTY_TRANSPORT, useClass: clazz },
  ]);
}
