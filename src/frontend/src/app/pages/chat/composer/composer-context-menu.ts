/**
 * Pure context-menu model and keyboard navigation for the harness composer.
 *
 * Builds the composer's context-menu items from simple capability flags and
 * provides roving-index navigation that skips separators and disabled rows. No
 * framework imports.
 */

/** One context-menu entry. Separators are represented by `separator: true`. */
export interface ComposerContextMenuItem {
  /** Stable id used for activation and DOM ids. */
  id: string;
  /** Translated label key. */
  labelKey: string;
  /** Fallback label. */
  label: string;
  /** Optional keyboard shortcut hint. */
  shortcut?: string;
  /** Row is not actionable. */
  disabled?: boolean;
  /** Destructive action (styled/announced as danger). */
  danger?: boolean;
  /** Divider row; ignores every other field except `id`. */
  separator?: boolean;
}

/** Open/closed context-menu model with an active row index. */
export interface ComposerContextMenuModel {
  open: boolean;
  x: number;
  y: number;
  items: readonly ComposerContextMenuItem[];
  activeIndex: number;
}

/** Capability flags used to build the composer context menu. */
export interface ComposerContextMenuContext {
  /** The textarea has a non-empty selection. */
  hasSelection?: boolean;
  /** The draft is non-empty. */
  hasDraft?: boolean;
  /** A pending agent question is waiting. */
  hasPendingQuestion?: boolean;
  /** References may be inserted. */
  canInsertReference?: boolean;
}

/** Closed model rest state. */
export const COMPOSER_CONTEXT_MENU_CLOSED: ComposerContextMenuModel = {
  open: false,
  x: 0,
  y: 0,
  items: [],
  activeIndex: -1,
};

function item(
  base: Omit<ComposerContextMenuItem, "labelKey" | "label"> & {
    labelKey: string;
    label: string;
  }
): ComposerContextMenuItem {
  return base;
}

function separator(id: string): ComposerContextMenuItem {
  return { id, labelKey: "", label: "", separator: true };
}

/** Whether a row can receive focus / be activated. */
export function isComposerContextMenuItemSelectable(
  item: ComposerContextMenuItem
): boolean {
  return item.separator !== true && item.disabled !== true;
}

/**
 * Build the composer context-menu items for the given capability flags.
 *
 * @param context - Capability flags.
 * @returns Ordered menu items (including separators).
 */
export function buildComposerContextMenu(
  context: ComposerContextMenuContext = {}
): ComposerContextMenuItem[] {
  const items: ComposerContextMenuItem[] = [
    item({
      id: "cut",
      labelKey: "harness.composer.context.cut",
      label: "Cut",
      shortcut: "Ctrl+X",
      disabled: !(context.hasSelection === true && context.hasDraft !== false),
    }),
    item({
      id: "copy",
      labelKey: "harness.composer.context.copy",
      label: "Copy",
      shortcut: "Ctrl+C",
      disabled: context.hasSelection !== true,
    }),
    item({
      id: "paste",
      labelKey: "harness.composer.context.paste",
      label: "Paste",
      shortcut: "Ctrl+V",
    }),
    separator("sep-edit"),
  ];
  if (context.hasPendingQuestion === true) {
    items.push(
      item({
        id: "answer-question",
        labelKey: "harness.composer.context.answerQuestion",
        label: "Answer pending question",
      })
    );
  }
  items.push(
    item({
      id: "command-palette",
      labelKey: "harness.composer.context.commandPalette",
      label: "Command palette",
      shortcut: "Ctrl+K",
    }),
    item({
      id: "insert-reference",
      labelKey: "harness.composer.context.insertReference",
      label: "Insert workspace file",
      disabled: context.canInsertReference === false,
    }),
    separator("sep-insert"),
    item({
      id: "clear-draft",
      labelKey: "harness.composer.context.clearDraft",
      label: "Clear draft",
      danger: true,
      disabled: context.hasDraft !== true,
    })
  );
  return items;
}

/**
 * Index of the first selectable row, or `-1`.
 *
 * @param {Array} items - menu items to scan.
 * @return {number} the first selectable index, or `-1`.
 */
export function firstComposerContextMenuIndex(
  items: readonly ComposerContextMenuItem[]
): number {
  return items.findIndex((entry) => isComposerContextMenuItemSelectable(entry));
}

/**
 * Index of the last selectable row, or `-1`.
 *
 * @param {Array} items - menu items to scan.
 * @return {number} the last selectable index, or `-1`.
 */
export function lastComposerContextMenuIndex(
  items: readonly ComposerContextMenuItem[]
): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (isComposerContextMenuItemSelectable(items[index])) return index;
  }
  return -1;
}

/**
 * Open a context menu at a point with its first row active.
 *
 * @param items - Menu items.
 * @param x - Viewport x coordinate.
 * @param y - Viewport y coordinate.
 * @returns Open model.
 */
export function createComposerContextMenu(
  items: readonly ComposerContextMenuItem[],
  x: number,
  y: number
): ComposerContextMenuModel {
  return {
    open: true,
    x,
    y,
    items: [...items],
    activeIndex: firstComposerContextMenuIndex(items),
  };
}

/** Close the context menu. */
export function closeComposerContextMenu(): ComposerContextMenuModel {
  return COMPOSER_CONTEXT_MENU_CLOSED;
}

/**
 * Move the active index by `direction`, skipping separators and disabled rows,
 * wrapping at the ends.
 *
 * @param items - Menu items.
 * @param activeIndex - Current index (`-1` when none).
 * @param direction - `1` down / `-1` up.
 * @returns The next selectable index, or `-1` when the menu has no selectable rows.
 */
export function moveComposerContextMenuIndex(
  items: readonly ComposerContextMenuItem[],
  activeIndex: number,
  direction: 1 | -1
): number {
  const count = items.length;
  if (count === 0) return -1;
  if (!items.some((entry) => isComposerContextMenuItemSelectable(entry)))
    return -1;
  let index = activeIndex;
  for (let step = 0; step < count; step += 1) {
    index =
      index < 0
        ? direction === 1
          ? 0
          : count - 1
        : (index + direction + count) % count;
    if (isComposerContextMenuItemSelectable(items[index])) return index;
  }
  return -1;
}

/** Park the active index on a selectable row. */
export function setComposerContextMenuIndex(
  model: ComposerContextMenuModel,
  index: number
): ComposerContextMenuModel {
  if (index < 0 || index >= model.items.length) return model;
  if (!isComposerContextMenuItemSelectable(model.items[index])) return model;
  if (model.activeIndex === index) return model;
  return { ...model, activeIndex: index };
}

/** The active item, or `null`. */
export function composerContextMenuActiveItem(
  model: ComposerContextMenuModel
): ComposerContextMenuItem | null {
  const active = model.items[model.activeIndex];
  return active && isComposerContextMenuItemSelectable(active) ? active : null;
}
