/**
 * @module harness/shared/remote/access
 * @description Access of an admitted remote device: as the person at the computer, or limited.
 */
import type { RemoteAccess } from "@decaf-ts/harness-plugin-sdk/shared";

export {
  REMOTE_ACCESSES,
  remoteAccessOf,
  type RemoteAccess,
} from "@decaf-ts/harness-plugin-sdk/shared";

/** Default when nothing was chosen: a device admitted by the owner is the person at the computer. */
export const DEFAULT_REMOTE_ACCESS: RemoteAccess = "full";
