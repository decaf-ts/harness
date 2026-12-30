/**
 * @module harness-open-in-app/shared/contracts
 * @description Wire contracts shared by the open-in-app backend and client UI.
 * @summary Application rows returned by `GET /open-in-app/apps`, the launch
 * request/response of `POST /open-in-app/launch` and the icon payload served by
 * `GET /open-in-app/apps/:id/icon`. No command, argument or path ever crosses
 * this contract.
 */

/** Menu kind of a discovered application. */
export type OpenInAppKind = "file-manager" | "terminal" | "editor";

/** Menu kind display order. */
export const OPEN_IN_APP_KIND_ORDER: readonly OpenInAppKind[] = [
  "file-manager",
  "terminal",
  "editor",
];

/** Pattern every server-derived application id matches. */
export const OPEN_IN_APP_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;

/** One discovered application as exposed by `GET /open-in-app/apps`. */
export interface OpenInApp {
  /** Server-derived, opaque application id. */
  readonly id: string;
  /** The application's own display name. */
  readonly name: string;
  /** Menu kind used for ordering and the fallback icon. */
  readonly kind: OpenInAppKind;
  /** Authenticated icon URL (`/open-in-app/apps/<id>/icon`), or `null` when no icon resolved. */
  readonly icon: string | null;
}

/** Response body of `GET /open-in-app/apps`. */
export interface OpenInAppsResponse {
  /** Discovered applications in menu order: file manager, terminals, editors. */
  readonly apps: OpenInApp[];
}

/** Request body of `POST /open-in-app/launch`; no other key is accepted. */
export interface OpenInAppLaunchRequest {
  /** Registered workspace id whose folder is opened. */
  readonly workspaceId: string;
  /** Application id from the current discovery result. */
  readonly appId: string;
}

/** Request body of `POST /open-in-app/launch-path`; no other key is accepted. */
export interface OpenInAppLaunchPathRequest {
  /** Registered workspace id whose root contains `path`. */
  readonly workspaceId: string;
  /** Application id from the current discovery result. */
  readonly appId: string;
  /** Workspace-relative path of the file or directory to open. */
  readonly path: string;
}

/** Response body of a successful `POST /open-in-app/launch`. */
export interface OpenInAppLaunchResponse {
  /** Always `true` on success. */
  readonly opened: true;
  /** The launched application id. */
  readonly appId: string;
  /** The launched application's own display name. */
  readonly appName: string;
}

/** Content types served by the icon route. */
export type OpenInAppIconContentType =
  | "image/png"
  | "image/svg+xml"
  | "image/x-icon";

/** Icon bytes and media type resolved for one discovered application. */
export interface OpenInAppIcon {
  /** Raw image bytes. */
  readonly bytes: Uint8Array;
  /** Image media type. */
  readonly contentType: OpenInAppIconContentType;
}

/** Application kinds that identify an installed editor. */
export const OPEN_IN_APP_EDITOR_KIND: OpenInAppKind = "editor";

/** What the screens ask the plugin. */
export interface OpenInAppTransport {
  /** The applications of this computer, or nothing when the plugin does not answer. */
  apps(): Promise<OpenInApp[] | undefined>;
  /** The icon as a data URL, or nothing when it cannot be read. */
  icon(app: OpenInApp): Promise<string | undefined>;
  /** Opens the workspace folder; gives the reason when the server refuses, nothing when it opened. */
  launch(workspaceId: string, appId: string): Promise<string | undefined>;
}
