/**
 * @module harness-workspaces/ui/components/pinned/theme
 * @description Tailwind class slots of the Fixadas section of the side menu.
 */
import { sessionListSectionTheme } from "../../helpers/session-list-theme";
import { harnessWorkspacesListTheme } from "../list/theme";
import { harnessWorkspacesConversationsTheme } from "../conversations/theme";

/** Tailwind class slots of the Fixadas section. */
export interface IHarnessWorkspacesPinnedTheme {
  readonly hostFull: string;
  readonly sectionHeader: string;
  readonly sectionHeaderAgents: string;
  readonly sectionHeaderButton: string;
  readonly sectionChevron: string;
  readonly sectionTitle: string;
  readonly emptySection: string;
  readonly iconButtonCompact: string;
  readonly overflowButton: string;
}

/** Tailwind classes of the Fixadas section. */
export const harnessWorkspacesPinnedTheme = {
  hostFull: sessionListSectionTheme.hostFull,
  sectionHeader: sessionListSectionTheme.sectionHeader,
  sectionHeaderAgents: "mt-2 flex items-center gap-1",
  sectionHeaderButton: sessionListSectionTheme.sectionHeaderButton,
  sectionChevron: sessionListSectionTheme.sectionChevron,
  sectionTitle: sessionListSectionTheme.sectionTitle,
  emptySection: sessionListSectionTheme.emptySection,
  iconButtonCompact: harnessWorkspacesListTheme.iconButtonCompact,
  overflowButton: harnessWorkspacesConversationsTheme.overflowButton,
} as const satisfies IHarnessWorkspacesPinnedTheme;
