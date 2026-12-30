/**
 * @module ui/harness/testing/general-values
 * @description General and workspace settings the specs of the core give as the defaults of the application.
 */
import { CONNECTION_TYPE } from "@decaf-ts/harness/shared";
import type { HarnessGeneralValues, HarnessWorkspaceValues } from "@decaf-ts/harness-core/ui/common";

export const GENERAL_VALUES: Readonly<HarnessGeneralValues> = {
  sessionPermission: "",
  language: "",
  fontSize: 14,
  wideFontSize: 16,
  workDetail: "standard",
  busySend: "queue",
  sideMenu: "button",
  connection: CONNECTION_TYPE.SSE,
  heroHeadline: "",
  heroBadge: "",
  harnessName: "",
  appTitle: "",
  onboarding: "",
  videoAcceleration: false,
};

export const WORKSPACE_VALUES: Readonly<HarnessWorkspaceValues> = {
  sidebarCollapse: "icons",
  sidebarActions: "icons",
  turnRailThreshold: 5,
  defaultEditor: null,
  deleteConversations: false,
  workFolder: "workdocs/ai",
};
