import type { HarnessHomeConfig } from "./interfaces";

/** Result of reading `home.json`: absent, valid, or unusable with the reason. */
export type HarnessHomeRecordRead =
  | { readonly state: "absent" }
  | { readonly state: "ok"; readonly config: HarnessHomeConfig }
  | { readonly state: "invalid"; readonly file: string; readonly problem: string };
