# Terminal UI

Client entry of the terminal plugin, imported as `@decaf-ts/harness-terminal/ui`.

| Folder | Holds |
| --- | --- |
| `components/terminal/` | `TerminalComponent` (`ngx-decaf-harness-terminal`), its theme and its spec |
| `transport/` | `TERMINAL_PTY_TRANSPORT` and `provideTerminalPtyTransport`, which replace the transport of the whole app, and `TerminalPtyClient`, the default client of the terminal command routes and the `Terminal` updates item, and `TerminalLiveConnection`, the one follow of the page |
| `helpers/` | the pure rules of colours, font, keys and links, and `emulator-access.ts`, which applies them to the library's emulator |
| `panel/` | the tabs of the right panel: `TERMINAL_PANEL_HOOKS` and `DcfHarnessTerminalPanelService` |
| `i18n/` | the en and pt texts of the plugin, added under those of the application |
| `testing/` | the xterm stub shared by the specs |

`public-api.ts` is the entry. `shell.ts` is the light one, used at start: `plugin.ts` (`TerminalPlugin`, what the plugin has) and `panels.ts` (its
right panel entry and the terminal of the bottom part of the page, with `@panel`). Nothing it reaches imports a component. The `TerminalPtyTransport` interface and the live types come from
`../shared/contracts.ts`; [the component README](components/terminal/README.md) gives the transport
precedence and the plugin README an example.

This folder imports `../shared`, `@decaf-ts/harness/shared`, the core
`@harness/*` entries, `@decaf-ts/harness-core/ui/shell`, Angular, `@ngx-translate/core` and `@decaf-ts/for-angular`; never `../backend`.

The plugin `tsc` build excludes this folder. The harness client compiles it from source through the
`@decaf-ts/harness-terminal/ui` path of its TypeScript configs; until the ng-packagr build exists the
published `./ui` subpath serves the `shared` build, without the component.
