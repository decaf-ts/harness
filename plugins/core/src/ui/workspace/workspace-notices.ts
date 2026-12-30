/**
 * @module harness-core/ui/workspace/workspace-notices
 * @description Narrow notice contract consumed by the workspace session list.
 * @summary The application binds {@link HARNESS_WORKSPACE_NOTICES} to the core
 * plugin's notice service, so `src/ui` never imports the plugin: it receives the
 * short notices of the tab and the signal that the connection came back.
 */
import { InjectionToken } from "@angular/core";
import type { HarnessNotice } from "@decaf-ts/harness/shared";

/** Notice stream and reconnect signal the workspace session list listens to. */
export interface WorkspaceNotices {
  /** Subscribes to the notices of the tab; returns the disposer. */
  onNotice(listener: (notice: HarnessNotice) => void): () => void;
  /** Subscribes to the notice stream opening again after a return to the tab or a drop. */
  onConnected(listener: () => void): () => void;
}

/** Injection token of the notice source of the workspace page. */
export const HARNESS_WORKSPACE_NOTICES = new InjectionToken<WorkspaceNotices>(
  "HARNESS_WORKSPACE_NOTICES"
);
