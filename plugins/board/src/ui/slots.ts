/**
 * @module harness-board/ui/slots
 * @description The places of the board page another plugin fills: the read-only conversation of a task
 * in the drawer and a view of the orchestration page.
 * @summary This side belongs to the board. The other side is a class with `@panel` that names
 * the place, in the screens of the agents and projects plugins. Nothing here may import a component.
 */
import type { PanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerOrchestrationView } from "./components/orchestration/views.registry";
import { registerConversationEntry } from "./services/conversation.registry";

/** A plugin that is off gives no injector, and then neither its conversation nor its view is there. */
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
  "orchestration.view": ({ panel, load, injector }) =>
    injector === null || injector === undefined
      ? undefined
      : registerOrchestrationView({
          id: panel.id,
          title: panel.title ?? panel.id,
          order: panel.order ?? 0,
          loadComponent: load,
          injector,
        }),
};
