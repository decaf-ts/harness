/**
 * @module harness-workspaces/ui/components/conversations/theme
 * @description Tailwind class slots of the Sessões section and of the rows of one workspace group.
 */
import { sessionListSectionTheme } from "../../helpers/session-list-theme";

/** Tailwind class slots of the conversations section. */
export interface IHarnessWorkspacesConversationsTheme {
  readonly hostFull: string;
  readonly sectionHeader: string;
  readonly sectionHeaderButton: string;
  readonly sectionChevron: string;
  readonly sectionTitle: string;
  readonly emptySection: string;
  readonly overflowButton: string;
  /** The wait for the next conversations, after the rows. */
  readonly more: string;
}

/** Tailwind classes of the conversations section. */
export const harnessWorkspacesConversationsTheme = {
  hostFull: sessionListSectionTheme.hostFull,
  sectionHeader: sessionListSectionTheme.sectionHeader,
  sectionHeaderButton: sessionListSectionTheme.sectionHeaderButton,
  sectionChevron: sessionListSectionTheme.sectionChevron,
  sectionTitle: sessionListSectionTheme.sectionTitle,
  emptySection: sessionListSectionTheme.emptySection,
  overflowButton:
    'flex h-7 w-full items-center rounded-lg bg-transparent pr-3 pl-7 text-left text-xs leading-[calc(var(--dcf-font-size)*18/14)] text-[var(--dcf-menu-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  more: 'flex h-7 items-center pl-7',
} as const satisfies IHarnessWorkspacesConversationsTheme;
