/**
 * @module harness-chat/ui/panels
 * @description What the chat plugin adds to the application, declared with `@panel`.
 * @summary `components` holds the loader of the component a class names, so the screen is downloaded when
 * it is first drawn. Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The skill source preview of the right panel. */
export const SKILL_SOURCE_PANEL_ID = "skill.source";

/**
 * The skill source preview: hidden from the launcher, it opens only when a `/name` skill chip is clicked
 * (`AGENT_SKILL_PREVIEW_OPENER`).
 */
@panel({
  id: SKILL_SOURCE_PANEL_ID,
  pluginId: "chat",
  slot: "sidebar.right.pane.tab",
  title: "harness.workspace.rightPanel.skillSource.label",
  description: "harness.workspace.rightPanel.skillSource.description",
  order: 40,
  component: "DcfHarnessChatSkillSourcePreviewComponent",
  props: { icon: "sparkles", showInLauncher: false },
})
export class SkillSourcePanel {
  static readonly components = {
    DcfHarnessChatSkillSourcePreviewComponent: () =>
      import("./components/skill-source-preview/skill-source-preview.component").then(
        (m) => m.DcfHarnessChatSkillSourcePreviewComponent
      ),
  };
}
