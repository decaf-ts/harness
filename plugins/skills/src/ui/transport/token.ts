/**
 * @module harness-skills/ui/transport/token
 * @description How the skills screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import type { SkillLibraryTransport } from "@decaf-ts/harness/shared";
import { SkillsClient } from "./client";

/**
 * @description The transport of the skills plugin
 * @summary The client on the address and token the application gives to the harness components;
 * provide another one to replace it.
 * @const SKILL_LIBRARY_TRANSPORT
 */
export const SKILL_LIBRARY_TRANSPORT = new InjectionToken<SkillLibraryTransport>("SKILL_LIBRARY_TRANSPORT", {
  providedIn: "root",
  factory: () =>
    new SkillsClient(inject(HARNESS_UI_API_BASE), inject(HARNESS_UI_API_TOKEN, { optional: true })?.()),
});
