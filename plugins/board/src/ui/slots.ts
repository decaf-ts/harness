/**
 * @module harness-board/ui/slots
 * @description The places of the board page another plugin fills: the read-only conversation of a task
 * in the drawer, a view of the orchestration page and a button of the bar.
 * @summary This side belongs to the board. The other side is a class with `@panel` that names
 * the place, in the screens of the agents and projects plugins. Nothing here may import a component.
 */
import type { PanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerOrchestrationView } from "./components/orchestration/views.registry";
import { registerBoardToolbarEntry } from "./components/harness-board-page/toolbar.registry";
import { registerConversationEntry } from "./services/conversation.registry";

/** What the bar reads of the `props` of a panel. */
interface ToolbarProps {
  readonly hostInputs?: readonly string[];
  readonly menu?: { readonly title: string };
}

/** A plugin that is off gives no injector, and then neither its conversation, its view nor its button is there. */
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
  "board.toolbar": ({ panel, load, injector }) => {
    if (injector === null || injector === undefined) return undefined;
    const props = (panel.props ?? {}) as ToolbarProps;
    return registerBoardToolbarEntry({
      id: panel.id,
      order: panel.order ?? 0,
      ...(panel.title ? { title: panel.title } : {}),
      ...(props.menu ? { menu: props.menu } : {}),
      ...(props.hostInputs ? { hostInputs: props.hostInputs } : {}),
      loadComponent: load,
      injector,
    });
  },
};
