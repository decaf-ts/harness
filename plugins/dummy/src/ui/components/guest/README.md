# guest

`DcfHarnessDummyGuestComponent` (`ngx-decaf-harness-dummy-guest`): the place of the settings page for the cards of other plugins. It
names no plugin.

- The page side: the slot `settings.dummy.card` in `../../slots.ts`, declared by `DummyPlugin.start()`, and `guest.registry.ts`,
  which keeps the cards by the `order` of their `@panel`.
- The other side, in the plugin that brings the card: a class with `@panel({ slot: "settings.dummy.card", component, order })`, in the
  `panels` of its plugin class. Its component draws its own `ngx-decaf-harness-settings-card` and gets no input. Here it is
  `DummyPingCard`, of this same plugin, so that the example works alone.
- With none, or while its plugin is off, a card is not there. Each one is created in the injector of its plugin, and a failed load
  has Retry.

Input: `className`, on the card of a wait or a failure. Spec: `guest.component.spec.ts`, with cards of made-up plugins.
