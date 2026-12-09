import "reflect-metadata";
import { panel } from "@decaf-ts/ui-decorators/plugin";

@panel({
  id: "dummy.ping",
  slot: "dock",
  title: "Dummy Plugin",
  order: 5,
  weight: 1,
  width: "auto",
  collapsible: false,
  component: "DummyPluginPanelComponent",
})
export class DummyPingPanel {}
