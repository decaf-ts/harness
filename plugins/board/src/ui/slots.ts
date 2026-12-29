/**
 * @module harness-board/ui/slots
 * @description The place of the drawer where another plugin puts the read-only conversation of a task.
 * @summary This side belongs to the board. The other side is a class with `@panel` that names
 * the place, in the screens of the agents plugin. Nothing here may import a component.
 */
import type { PanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerConversationEntry } from "./services/conversation.registry";

/** A plugin that is off gives no injector, and then its conversation is not there. */
export const BOARD_SLOTS: PanelSlots = {
  "orchestration.conversation": ({ panel, load, injector }) =>
    injector === null || injector === undefined
      ? undefined
      : registerConversationEntry({
          id: panel.id,
          order: panel.order ?? 0,
          loadComponent: load,
          injector,
        }),
};
