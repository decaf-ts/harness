/**
 * @module harness-workspaces/ui/helpers/conversation-menu
 * @description Rows of the menu of one conversation row.
 * @summary `conversation-menu` is the one place where the rows of a conversation are listed:
 * the store builds them through {@link conversationMenu} and `row` draws them. An active
 * conversation has Open in (New window, Split view and the installed applications), Split view
 * at the first level, Pin, unread, Rename, Fork, Export, Archive and, while the setting is on,
 * Delete after a line; an archived one has only Rename, Export, Unarchive and Delete. Every row
 * carries its key.
 */
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import type { OpenInApp } from "@decaf-ts/harness-open-in-app/shared";
import type { IHarnessSessionRow } from "../components/list/harness-session-list.model";

/** A row of one of the menus of the list, with what it does. */
export interface IHarnessListMenuItem extends IHarnessMenuItem {
  readonly run?: () => void;
}

/** One installed application offered by the Open in box, with the icon the row shows. */
export interface IConversationOpenInApp {
  readonly app: OpenInApp;
  /** Image address, or the kind fallback icon name. */
  readonly icon: string;
}

/** What the rows of the menu of a conversation call. */
export interface IConversationMenuActions {
  /** Archives the conversation of the row. */
  readonly archive: (row: IHarnessSessionRow) => void;
  /** Restores the archived conversation of the row. */
  readonly unarchive: (row: IHarnessSessionRow) => void;
  /** Pins the conversation to the top of its list. */
  readonly pin: (row: IHarnessSessionRow) => void;
  /** Unpins the conversation. */
  readonly unpin: (row: IHarnessSessionRow) => void;
  /** Marks the conversation as unread. */
  readonly markUnread: (row: IHarnessSessionRow) => void;
  /** Marks the conversation as read. */
  readonly markRead: (row: IHarnessSessionRow) => void;
  /** Opens the rename question. */
  readonly rename: (row: IHarnessSessionRow) => void;
  /** Forks the conversation after its last finished turn and opens the fork. */
  readonly fork: (row: IHarnessSessionRow) => void;
  /** Downloads the conversation archive. */
  readonly export: (row: IHarnessSessionRow) => void;
  /** Opens the delete question; present only while the setting is on. */
  readonly delete: (row: IHarnessSessionRow) => void;
  /** Opens the conversation in another window. */
  readonly newWindow: (row: IHarnessSessionRow) => void;
  /** Opens the conversation in the second pane, with the focus. */
  readonly split?: (row: IHarnessSessionRow) => void;
  /** Opens the workspace folder in one installed application. */
  readonly openInApp: (row: IHarnessSessionRow, app: OpenInApp) => void;
}

/** What the rows of the menu know beside the actions. */
export interface IConversationMenuOptions {
  /** Whether Delete is offered (the workspace setting `deleteConversations`). */
  readonly canDelete: boolean;
  /** Installed applications of this computer, in menu order; empty without the plugin. */
  readonly openInApps: readonly IConversationOpenInApp[];
  /**
   * Whether the page is the local page of the desktop application. The desktop
   * window has no second-window flow, so `New window` is not offered there;
   * the browser keeps it.
   */
  readonly desktop?: boolean;
}

function deleteRow(row: IHarnessSessionRow, actions: IConversationMenuActions): IHarnessListMenuItem {
  return {
    id: "delete",
    icon: "trash",
    label: "harness.sessionsList.session.delete",
    key: "D",
    danger: true,
    separatorBefore: true,
    run: () => actions.delete(row),
  };
}

/**
 * @description Rows of the menu of one conversation row.
 * @summary Active conversations: Open in (a box beside it with New window, Split view and the
 * installed applications), Split view at the first level with the key S while
 * {@link IConversationMenuActions.split} exists, Pin or Unpin, Mark as unread or Mark as read,
 * Rename, Fork, Export, Archive and, only while
 * {@link IConversationMenuOptions.canDelete} is true, Delete after a separator in the danger
 * colour. The Split view row inside Open in carries no key, so S opens it once. Archived
 * conversations: Rename, Export, Unarchive and Delete only. Every row has its key: O, S, P, U,
 * R, F, E, A, D (N for New window inside Open in).
 * @param {IHarnessSessionRow} row - the row the menu belongs to.
 * @param {IConversationMenuActions} actions - what each row calls.
 * @param {IConversationMenuOptions} options - whether Delete and New window are offered and the applications of this computer.
 * @return {readonly IHarnessListMenuItem[]} the rows, in menu order.
 * @function conversationMenu
 */
export function conversationMenu(
  row: IHarnessSessionRow,
  actions: IConversationMenuActions,
  options: IConversationMenuOptions
): readonly IHarnessListMenuItem[] {
  if (row.archived) {
    return [
      {
        id: "rename",
        icon: "pencil",
        label: "harness.sessionsList.session.rename",
        key: "R",
        run: () => actions.rename(row),
      },
      {
        id: "export",
        icon: "download",
        label: "harness.sessionsList.session.export",
        key: "E",
        run: () => actions.export(row),
      },
      {
        id: "unarchive",
        icon: "archive-restore",
        label: "harness.sessionsList.session.unarchive",
        key: "A",
        run: () => actions.unarchive(row),
      },
      ...(options.canDelete ? [deleteRow(row, actions)] : []),
    ];
  }
  const openInChildren: IHarnessListMenuItem[] = [
    ...(options.desktop
      ? []
      : [
          {
            id: "new-window",
            icon: "app-window",
            label: "harness.sessionsList.session.newWindow",
            key: "N",
            run: () => actions.newWindow(row),
          },
        ]),
    ...(actions.split
      ? [
          {
            id: "split",
            icon: "layout-columns",
            label: "harness.sessionsList.session.splitView",
            run: () => actions.split!(row),
          },
        ]
      : []),
    ...options.openInApps.map(({ app, icon }): IHarnessListMenuItem => ({
      id: `app-${app.id}`,
      icon,
      label: app.name,
      literal: true,
      run: () => actions.openInApp(row, app),
    })),
  ];
  const openIn: IHarnessListMenuItem = {
    id: "open-in",
    icon: "external-link",
    label: "harness.sessionsList.session.openIn",
    key: "O",
    children: openInChildren,
  };
  return [
    ...(openInChildren.length ? [openIn] : []),
    ...(actions.split
      ? [
          {
            id: "split",
            icon: "layout-columns",
            label: "harness.sessionsList.session.splitView",
            key: "S",
            run: () => actions.split!(row),
          },
        ]
      : []),
    row.pinned
      ? {
          id: "unpin",
          icon: "pinned-off",
          label: "harness.sessionsList.session.unpin",
          key: "P",
          run: () => actions.unpin(row),
        }
      : {
          id: "pin",
          icon: "pin",
          label: "harness.sessionsList.session.pin",
          key: "P",
          run: () => actions.pin(row),
        },
    row.unread
      ? {
          id: "read",
          icon: "mail-opened",
          label: "harness.sessionsList.session.markRead",
          key: "U",
          run: () => actions.markRead(row),
        }
      : {
          id: "unread",
          icon: "mail",
          label: "harness.sessionsList.session.markUnread",
          key: "U",
          run: () => actions.markUnread(row),
        },
    {
      id: "rename",
      icon: "pencil",
      label: "harness.sessionsList.session.rename",
      key: "R",
      run: () => actions.rename(row),
    },
    {
      id: "fork",
      icon: "git-branch",
      label: "harness.sessionsList.session.fork",
      key: "F",
      run: () => actions.fork(row),
    },
    {
      id: "export",
      icon: "download",
      label: "harness.sessionsList.session.export",
      key: "E",
      run: () => actions.export(row),
    },
    {
      id: "archive",
      icon: "archive",
      label: "harness.sessionsList.session.archive",
      key: "A",
      run: () => actions.archive(row),
    },
    ...(options.canDelete ? [deleteRow(row, actions)] : []),
  ];
}
