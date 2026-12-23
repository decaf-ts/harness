/**
 * @module for-angular/agent/tokens/agent-skill.tokens
 * @summary Injection tokens for the agent skill surface (skill chips and skill source preview).
 * @description Exposes the {@link AGENT_SKILL_TRANSPORT} seam the skill UI reads the catalog and
 * source through (bound by the application shell, usually to the harness API client) and the
 * {@link AGENT_SKILL_PREVIEW_OPENER} callback that asks the shell to open the skill preview.
 * Both are optional: without a provider the chips stay plain labels and nothing fails.
 */
import { InjectionToken } from '@angular/core';
import type { SkillTransport } from '@decaf-ts/harness/shared';

/**
 * Transport used to read the skill catalog and a skill's bounded raw source.
 * Provided by the application shell; `src/ui` never imports the frontend to reach it.
 * @const AGENT_SKILL_TRANSPORT
 */
export const AGENT_SKILL_TRANSPORT = new InjectionToken<SkillTransport>('AGENT_SKILL_TRANSPORT');

/**
 * Requests that the shell show the source preview of one skill name.
 * Provided by the application shell, bound to the Workspace right panel (`skill.source`).
 * @typedef {(name: string) => void} SkillPreviewOpener
 */
export type SkillPreviewOpener = (name: string) => void;

/**
 * Callback that opens the source preview for a skill name.
 * Without a provider the chips stay plain labels and nothing fails.
 * @const AGENT_SKILL_PREVIEW_OPENER
 */
export const AGENT_SKILL_PREVIEW_OPENER = new InjectionToken<SkillPreviewOpener>(
  'AGENT_SKILL_PREVIEW_OPENER'
);
