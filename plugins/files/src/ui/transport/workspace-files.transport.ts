/**
 * @module harness-files/ui/transport/workspace-files.transport
 * @description App-wide replacement of the workspace files transport.
 * @summary Holds the injection token the files tab reads and the provider
 * helper that binds a class to it. The token carries a root default built from
 * `DcfHarnessWorkspaceFilesService`; `provideWorkspaceFilesTransport(Class)`
 * replaces it for the whole application (approved door 6, AC 37).
 */
import { InjectionToken, inject, makeEnvironmentProviders } from "@angular/core";
import type { EnvironmentProviders, Type } from "@angular/core";
import type { IWorkspaceFilesTransport } from "../../shared/workspace-files";
import { DcfHarnessWorkspaceFilesService } from "./workspace-files.client";

/**
 * @description Transport instance used by the workspace files tab
 * @summary Root-provided with the default `DcfHarnessWorkspaceFilesService`;
 * bind a replacement with {@link provideWorkspaceFilesTransport}.
 * @const WORKSPACE_FILES_TRANSPORT
 * @type {InjectionToken<IWorkspaceFilesTransport>}
 * @memberOf module:harness-files/ui/transport/workspace-files.transport
 */
export const WORKSPACE_FILES_TRANSPORT =
  new InjectionToken<IWorkspaceFilesTransport>("WORKSPACE_FILES_TRANSPORT", {
    providedIn: "root",
    factory: () => inject(DcfHarnessWorkspaceFilesService),
  });

/**
 * @description Replaces the workspace files transport of the application
 * @summary Binds {@link WORKSPACE_FILES_TRANSPORT} to one instance of the
 * class, built by Angular, so the class can inject its own dependencies.
 * @template T
 * @param {Type<T>} clazz - transport class; mark it `@Injectable()` when it injects anything.
 * @return {EnvironmentProviders} providers for the application or route configuration.
 * @function provideWorkspaceFilesTransport
 * @memberOf module:harness-files/ui/transport/workspace-files.transport
 * @example
 * ```typescript
 * TestBed.configureTestingModule({
 *   providers: [provideWorkspaceFilesTransport(FakeWorkspaceFilesTransport)],
 * });
 * ```
 */
export function provideWorkspaceFilesTransport<
  T extends IWorkspaceFilesTransport
>(clazz: Type<T>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: WORKSPACE_FILES_TRANSPORT, useClass: clazz },
  ]);
}
