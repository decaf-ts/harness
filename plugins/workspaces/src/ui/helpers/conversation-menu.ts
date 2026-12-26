/**
 * @module harness-workspaces/ui/helpers/conversation-menu
 * @description Rows of the menu of one conversation row.
 * @summary `conversation-menu` adds rows to that menu and nowhere else: the store builds the rows
 * of a conversation through {@link conversationMenu}, which gives the archive row, or the
 * unarchive row for an archived conversation.
 */
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessSessionRow } from "../components/harness-workspace-sessions-list/harness-session-list.model";

/** A row of one of the menus of the list, with what it does. */
export interface IHarnessListMenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

/** What the rows of the menu of a conversation call. */
export interface IConversationMenuActions {
  /** Archives the conversation of the row. */
  readonly archive: (row: IHarnessSessionRow) => void;
  /** Restores the archived conversation of the row. */
  readonly unarchive: (row: IHarnessSessionRow) => void;
}

/**
 * @description Rows of the menu of one conversation row.
 * @param {IHarnessSessionRow} row - the row the menu belongs to.
 * @param {IConversationMenuActions} actions - what each row calls.
 * @return {readonly IHarnessListMenuItem[]} the archive row, or the unarchive row when archived.
 * @function conversationMenu
 */
export function conversationMenu(
  row: IHarnessSessionRow,
  actions: IConversationMenuActions
): readonly IHarnessListMenuItem[] {
  return row.archived
    ? [
        {
          id: "unarchive",
          icon: "archive-restore",
          label: "harness.sessionsList.session.unarchive",
          run: () => actions.unarchive(row),
        },
      ]
    : [
        {
          id: "archive",
          icon: "archive",
          label: "harness.sessionsList.session.archive",
          run: () => actions.archive(row),
        },
      ];
}
