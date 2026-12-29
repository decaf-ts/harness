/**
 * @module shared/externals
 * @description State of an install of something external, as the screens read it
 * @summary Pure types: the server's installer answers them and plugins hand them on. No text
 * of a failed process is ever carried: it can hold paths and cannot be translated. The one
 * reader of `/etc/os-release` lives in the plugin SDK and is re-exported here.
 */
export {
  INSTALL_CODENAME,
  INSTALL_USER,
  installSystemFacts,
  type InstallSystemFacts,
  type InstallSystemFamily,
} from "@decaf-ts/harness-plugin-sdk/utils";

/** Where an install stands. */
export type InstallStateName =
  | "absent"
  | "downloading"
  | "verifying"
  | "extracting"
  | "authorizing"
  | "installing"
  | "ready"
  | "failed";

/** Why an install did not end ready. */
export type InstallErrorCode =
  | "network"
  | "integrity"
  | "too-large"
  | "extract"
  | "verify"
  | "unsupported"
  | "declined"
  | "unavailable"
  | "cancelled"
  | "no-curl"
  | "temp-folder"
  | "download-key"
  | "download-list"
  | "install-key"
  | "install-list"
  | "apt-update"
  | "package-install"
  | "service-enable"
  | "operator-set"
  | "failed";

/**
 * @description State of one install plan
 * @interface InstallState
 */
export interface InstallState {
  /** Id of the install plan. */
  id: string;
  state: InstallStateName;
  /** Share of the download already received, 0 to 1. */
  progress?: number;
  code?: InstallErrorCode;
  /** Command a person can run by hand when the system dialog did not do it. */
  manualCommand?: string;
}
