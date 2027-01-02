/**
 * @module home/harnessHome
 * @description The one owner of the global folder of the harness (`HARNESS__HOME`)
 * @summary Resolves the folder at start in a fixed order: the non-empty
 * `HARNESS__HOME` environment variable wins (the field is then read only), then
 * the stored choice kept outside the folder in the OS config folder, then the
 * default `~/.decaf-harness` (an explicit `defaultHome` start option or
 * `HARNESS__DEFAULT_HOME` change only that default, never make it read-only).
 * Resolution, copy, verify, record and switch run
 * under one exclusive lock beside `home.json`; a second server waits a bounded
 * time and reads the record again. A stored choice different from the folder in
 * use is copied at the next start through a sibling staging folder whose path
 * is written in the record, verified entry by entry (type, mode, size, stream
 * SHA-256 and link target, with links into the source rewritten to the target)
 * and renamed into place. The record names the new folder before the switch.
 * A missing recorded folder, or a record that is cut, empty, unreadable or of a
 * newer version, stops the start with a clear message; only the default may be
 * missing. A missing record file is the normal first run. An earlier folder
 * named by the record may be chosen again: its older content is set aside by a
 * rename beside it as `<folder>.previous-<date>`, never deleted.
 */
export * from "./errors";
export {
  configureHarnessHomeLocation,
  defaultHarnessHome,
  harnessHomeConfigDir,
  harnessHomeConfigFile,
  harnessHomeEnv,
} from "./locations";
export type { HarnessHomeEnvOptions, HarnessHomeLocationOptions } from "./locations";
export {
  HARNESS_HOME_CONFIG_VERSION,
  HARNESS_HOME_EMPTY_LOCK_GRACE_MS,
  HARNESS_HOME_LOCK_WAIT_MS,
} from "./constants";
export type { HarnessHomeRecordRead } from "./types";
export type {
  HarnessHomeChecks,
  HarnessHomeConfig,
  HarnessHomeLastError,
  HarnessHomeLease,
  HarnessHomeOptions,
  HarnessHomeRuntimeContext,
  HarnessHomeValidationContext,
} from "./interfaces";
export type { HarnessHomeSource, HarnessHomeState } from "../../../shared/home";
export { configureHarnessHomeContext } from "./context";
export {
  readHarnessHomeConfig,
  readHarnessHomeRecord,
  writeHarnessHomeConfig,
} from "./record";
export { claimHarnessHome } from "./lease";
export { validateHarnessHomeTarget } from "./validate";
export { harnessHomeState, resolveHarnessHomeForRead } from "./state";
export { resolveHarnessHomeAtStart } from "./start";
export { chooseHarnessHome } from "./choose";
