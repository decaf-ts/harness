/**
 * @module harness-dummy/ui/slots
 * @description The place of the settings page where the other plugins put their cards.
 * @summary This side belongs to the page. The other side is a class with `@panel` that names the place: `DummyPingCard` in
 * `panels.ts`. Nothing here may import a component.
 */
import type { PanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerGuestCard } from "./components/guest/guest.registry";

/** A plugin that is off gives no injector, and then its card is not there. */
export const DUMMY_SLOTS: PanelSlots = {
  "settings.dummy.card": ({ panel, load, injector }) =>
    injector === null ? undefined : registerGuestCard({ order: panel.order ?? 0, loadComponent: load, injector }),
};
