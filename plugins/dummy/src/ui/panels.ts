/**
 * @module harness-dummy/ui/panels
 * @description What the dummy plugin adds to the application, declared with `@panel`.
 * @summary Nothing here may import a component: `components` holds its loader.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The "Click me" card and tab. */
@panel({
  id: "dummy.ping",
  pluginId: "dummy",
  slot: "sidebar.right.pane.tab",
  title: "dummy.ping.title",
  description: "dummy.ping.description",
  order: 200,
  component: "DcfHarnessDummyPingComponent",
  props: {
    icon: "flask",
    hostInputs: ["apiBaseUrl", "apiToken"],
  },
})
export class DummyPingPanel {
  static readonly components = {
    DcfHarnessDummyPingComponent: () => import("./components/ping/ping.component").then((m) => m.DcfHarnessDummyPingComponent),
  };
}

/**
 * A card in the settings page of a plugin that has a place for it. This class belongs to the plugin that brings the card: here the
 * same plugin has both sides, so that the example works alone. A copy keeps this class only when it puts a card in the page of
 * another plugin, with the name of that place in `slot`.
 */
@panel({
  id: "dummy.ping.card",
  pluginId: "dummy",
  slot: "settings.dummy.card",
  title: "dummy.card.title",
  component: "DcfHarnessDummyPingCardComponent",
})
export class DummyPingCard {
  static readonly components = {
    DcfHarnessDummyPingCardComponent: () =>
      import("./components/ping-card/ping-card.component").then((m) => m.DcfHarnessDummyPingCardComponent),
  };
}

/**
 * A button in the bar of the board. The slot `board.toolbar` gives its panels the three inputs of the board; one panel
 * says its `menu.title`, the text of its row when it goes in the menu of the extra buttons.
 */
@panel({
  id: "dummy.board-button",
  pluginId: "dummy",
  slot: "board.toolbar",
  title: "dummy.boardButton.label",
  order: 100,
  component: "DcfHarnessDummyBoardButtonComponent",
  props: {
    hostInputs: ["projectId", "workspaceId", "sessionId"],
    menu: { title: "dummy.boardButton.menu" },
  },
})
export class DummyBoardButtonPanel {
  static readonly components = {
    DcfHarnessDummyBoardButtonComponent: () =>
      import("./components/board-button/board-button.component").then((m) => m.DcfHarnessDummyBoardButtonComponent),
  };
}
