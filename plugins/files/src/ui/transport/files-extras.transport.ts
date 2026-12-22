/**
 * @module harness-files/ui/transport/files-extras.transport
 * @description Injection token of the extras transport.
 * @summary Separate from the workspace transport because the settings page has
 * no workspace (door 8).
 */
import { InjectionToken, inject } from "@angular/core";
import type { IFilesExtrasTransport } from "../../shared/extras";
import { DcfHarnessFilesExtrasService } from "./files-extras.client";

/**
 * @description Extras transport used by the settings block and the viewers
 * @summary Root default `DcfHarnessFilesExtrasService`; a test or host
 * overrides it with a plain provider.
 * @const WORKSPACE_FILES_EXTRAS
 * @type {InjectionToken<IFilesExtrasTransport>}
 */
export const WORKSPACE_FILES_EXTRAS = new InjectionToken<IFilesExtrasTransport>(
  "WORKSPACE_FILES_EXTRAS",
  { providedIn: "root", factory: () => inject(DcfHarnessFilesExtrasService) }
);
