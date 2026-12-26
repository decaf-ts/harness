/**
 * @module harness-open-with/shared/contracts
 * @description Wire contracts shared by the open-with backend and client UI.
 * @summary Application rows returned by `GET /open-with/apps`, the launch
 * request/response of `POST /open-with/launch` and the icon payload served by
 * `GET /open-with/apps/:id/icon`. No command, argument or path ever crosses
 * this contract.
 */

/** Menu kind of a discovered application. */
export type OpenWithKind = "file-manager" | "terminal" | "editor";

/** Menu kind display order. */
export const OPEN_WITH_KIND_ORDER: readonly OpenWithKind[] = [
  "file-manager",
  "terminal",
  "editor",
];

/** Pattern every server-derived application id matches. */
export const OPEN_WITH_APP_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;

/** One discovered application as exposed by `GET /open-with/apps`. */
export interface OpenWithApp {
  /** Server-derived, opaque application id. */
  readonly id: string;
  /** The application's own display name. */
  readonly name: string;
  /** Menu kind used for ordering and the fallback icon. */
  readonly kind: OpenWithKind;
  /** Authenticated icon URL (`/open-with/apps/<id>/icon`), or `null` when no icon resolved. */
  readonly icon: string | null;
}

/** Response body of `GET /open-with/apps`. */
export interface OpenWithAppsResponse {
  /** Discovered applications in menu order: file manager, terminals, editors. */
  readonly apps: OpenWithApp[];
}

/** Request body of `POST /open-with/launch`; no other key is accepted. */
export interface OpenWithLaunchRequest {
  /** Registered workspace id whose folder is opened. */
  readonly workspaceId: string;
  /** Application id from the current discovery result. */
  readonly appId: string;
}

/** Request body of `POST /open-with/launch-path`; no other key is accepted. */
export interface OpenWithLaunchPathRequest {
  /** Registered workspace id whose root contains `path`. */
  readonly workspaceId: string;
  /** Application id from the current discovery result. */
  readonly appId: string;
  /** Workspace-relative path of the file or directory to open. */
  readonly path: string;
}

/** Response body of a successful `POST /open-with/launch`. */
export interface OpenWithLaunchResponse {
  /** Always `true` on success. */
  readonly opened: true;
  /** The launched application id. */
  readonly appId: string;
  /** The launched application's own display name. */
  readonly appName: string;
}

/** Content types served by the icon route. */
export type OpenWithIconContentType =
  | "image/png"
  | "image/svg+xml"
  | "image/x-icon";

/** Icon bytes and media type resolved for one discovered application. */
export interface OpenWithIcon {
  /** Raw image bytes. */
  readonly bytes: Uint8Array;
  /** Image media type. */
  readonly contentType: OpenWithIconContentType;
}

/** Application kinds that identify an installed editor. */
export const OPEN_WITH_EDITOR_KIND: OpenWithKind = "editor";

/** What the screens ask the plugin. */
export interface OpenWithTransport {
  /** The applications of this computer, or nothing when the plugin does not answer. */
  apps(): Promise<OpenWithApp[] | undefined>;
  /** The icon as a data URL, or nothing when it cannot be read. */
  icon(app: OpenWithApp): Promise<string | undefined>;
  /** Opens the workspace folder; gives the reason when the server refuses, nothing when it opened. */
  launch(workspaceId: string, appId: string): Promise<string | undefined>;
}
