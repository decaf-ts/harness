# guest

`DcfHarnessDummyGuestComponent` (`ngx-decaf-harness-dummy-guest`): the place of the settings page where another plugin puts a card.
It names no plugin.

- The page side: the slot `settings.dummy.card` in `../../slots.ts`, declared by `DummyPlugin.start()`, and `guest.registry.ts`,
  which keeps the card.
- The other side, in the plugin that brings the card: a class with `@panel({ slot: "settings.dummy.card", component })`, in the
  `panels` of its plugin class. Its component draws its own `ngx-decaf-harness-settings-card` and gets no input. Here it is
  `DummyPingCard`, of this same plugin, so that the example works alone.
- One card: the last one registered wins. With none, or while its plugin is off, nothing is drawn.
- The component is created in the injector of its plugin. A failed load has Retry.

| Input | Value |
| --- | --- |
| `theme`, `className` | override of `theme.ts`; classes on the card of the wait and of the failure |

Spec: `guest.component.spec.ts`, with a card of a made-up plugin.
