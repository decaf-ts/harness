/**
 * @module shared/home
 * @description Contract of the global folder of the harness shared by the server and the screens
 * @summary Pure types: the state answered by `GET /harness-home` and the reason codes a
 * refused choice carries (`PUT /harness-home`).
 */

/** Where the folder in use comes from. */
export type HarnessHomeSource = "env" | "choice" | "default";

/**
 * @description State of the global folder answered by `GET /harness-home`
 * @summary `home` is the folder in use, `pending` the folder chosen for the
 * next start when it differs, `restartRequired` whether a restart applies it,
 * `error` the reason code of a failed copy or of an unusable record,
 * `errorPath` the file or folder that reason names, `setsAsideEarlier` whether
 * the pending folder already holds an earlier folder of the record that will be
 * kept beside it as `<folder>.previous-<date>`, and `readOnly` whether
 * `HARNESS__HOME` sets the folder. The screen writes every text from the code.
 * @interface HarnessHomeState
 * @category Home
 */
export interface HarnessHomeState {
  readonly home: string;
  readonly source: HarnessHomeSource;
  readonly readOnly: boolean;
  readonly pending: string | null;
  readonly restartRequired: boolean;
  readonly error: HarnessHomeReason | null;
  readonly errorPath: string | null;
  readonly setsAsideEarlier: boolean;
  readonly defaultHome: string;
}

/**
 * @description Reason codes carried by a refused choice of the global folder
 * @summary `PUT /harness-home` answers `400` with one of these as `reason`.
 * @typedef {string} HarnessHomeReason
 * @category Home
 */
export type HarnessHomeReason =
  | "HARNESS_HOME_EMPTY"
  | "HARNESS_HOME_RELATIVE"
  | "HARNESS_HOME_NOT_EMPTY"
  | "HARNESS_HOME_INSIDE_WORKSPACE"
  | "HARNESS_HOME_NESTED"
  | "HARNESS_HOME_FORBIDDEN"
  | "HARNESS_HOME_NOT_ALLOWED"
  | "HARNESS_HOME_ENV_READ_ONLY"
  | "HARNESS_HOME_COPY_FAILED"
  | "HARNESS_HOME_RECORD_INVALID"
  | "HARNESS_HOME_FOLDER_MISSING"
  | "HARNESS_HOME_IN_USE"
  | "HARNESS_HOME_LOCK_TIMEOUT";
