/**
 * @module harness-genui/ui/transport/engines.transport
 * @description Injection token of the GenUI engines transport.
 */
import { InjectionToken, inject } from "@angular/core";
import type { IGenuiEnginesTransport } from "../../shared/engines";
import { DcfHarnessGenuiEnginesService } from "./engines.client";

/**
 * @description Engines transport used by the engine settings list
 * @summary Root default `DcfHarnessGenuiEnginesService`; a test or host overrides it with a plain provider.
 * @const GENUI_ENGINES_TRANSPORT
 * @type {InjectionToken<IGenuiEnginesTransport>}
 */
export const GENUI_ENGINES_TRANSPORT = new InjectionToken<IGenuiEnginesTransport>(
  "GENUI_ENGINES_TRANSPORT",
  { providedIn: "root", factory: () => inject(DcfHarnessGenuiEnginesService) }
);
