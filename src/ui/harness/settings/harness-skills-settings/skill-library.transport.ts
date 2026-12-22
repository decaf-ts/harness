/**
 * @module ui/harness/settings/harness-skills-settings/skill-library.transport
 * @description Injection token of the server calls of the skill list.
 */
import { InjectionToken } from "@angular/core";
import type { SkillLibraryTransport } from "@decaf-ts/harness/shared";

/** The host application binds it to its REST client. */
export const SKILL_LIBRARY_TRANSPORT =
  new InjectionToken<SkillLibraryTransport>("SKILL_LIBRARY_TRANSPORT");
