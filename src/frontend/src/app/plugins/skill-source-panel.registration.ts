/**
 * @module app/plugins/skill-source-panel.registration
 * @description Workspace skill source preview right panel registration.
 * @summary Registers the skill source preview entry (`skill.source`) in the Workspace right
 * panel registry. The entry is hidden from the launcher (`showInLauncher: false`) and opens only
 * through `requestRightPanelEntry('skill.source', { name })`, which `AGENT_SKILL_PREVIEW_OPENER`
 * calls when a `/name` skill chip is clicked.
 */
import { registerRightPanelEntry } from '@harness/ui';
import type { RightPanelEntry } from '@harness/ui';
import { DcfHarnessSkillSourcePreviewComponent } from '@harness/agent';

export { DcfHarnessSkillSourcePreviewComponent };

/** Skill source preview entry id of the Workspace right panel. */
export const SKILL_SOURCE_PANEL_ID = 'skill.source';

/** Skill source preview entry sort order of the Workspace right panel. */
export const SKILL_SOURCE_PANEL_ORDER = 40;

/** Skill source preview entry of the Workspace right panel. */
export const SKILL_SOURCE_PANEL_ENTRY: RightPanelEntry = {
  id: SKILL_SOURCE_PANEL_ID,
  labelKey: 'harness.workspace.rightPanel.skillSource.label',
  descriptionKey: 'harness.workspace.rightPanel.skillSource.description',
  icon: 'sparkles',
  order: SKILL_SOURCE_PANEL_ORDER,
  registrant: 'skill-source',
  component: DcfHarnessSkillSourcePreviewComponent,
  showInLauncher: false,
};

registerRightPanelEntry(SKILL_SOURCE_PANEL_ENTRY);
