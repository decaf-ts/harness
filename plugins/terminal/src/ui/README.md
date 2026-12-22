# Terminal UI

Client entry of the terminal plugin, imported as `@decaf-ts/harness-terminal/ui`.

| Folder | Holds |
| --- | --- |
| `components/terminal/` | `TerminalComponent` (`ngx-decaf-terminal`), its theme and its spec |
| `transport/` | `TERMINAL_PTY_TRANSPORT` and `provideTerminalPtyTransport`, which replace the transport of the whole app, and `TerminalPtyClient`, the default HTTP client of the `/terminal/live` routes, and `TerminalLiveConnection`, the one stream of the page |
| `helpers/` | the pure rules of colours, font, keys and links, and `emulator-access.ts`, which applies them to the library's emulator |
| `testing/` | the xterm stub shared by the specs |

`public-api.ts` is the entry. The `TerminalPtyTransport` interface and the live types come from
`../shared/contracts.ts`; [the component README](components/terminal/README.md) gives the transport
precedence and the plugin README an example.

This folder imports `../shared`, `@decaf-ts/harness/shared`, the core
`@harness/*` entries, Angular, `@ngx-translate/core` and `@decaf-ts/for-angular`; never `../backend`
and never another plugin.

The plugin `tsc` build excludes this folder. The harness client compiles it from source through the
`@decaf-ts/harness-terminal/ui` path of its TypeScript configs; until the ng-packagr build exists the
published `./ui` subpath serves the `shared` build, without the component.
