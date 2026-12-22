# Terminal UI

Client entry of the terminal plugin, imported as `@decaf-ts/harness-terminal/ui`.

| Folder | Holds |
| --- | --- |
| `components/terminal/` | `TerminalComponent` (`ngx-decaf-terminal`), its theme and its spec |
| `transport/` | `TerminalPtyClient`, the default HTTP client of the `/terminal/pty` routes |
| `helpers/` | the pure session fold used by the component |
| `testing/` | the xterm stub shared by the specs |

`public-api.ts` is the entry. This folder imports `../shared`, `@decaf-ts/harness/shared`, the core
`@harness/*` entries, Angular, `@ngx-translate/core` and `@decaf-ts/for-angular`; never `../backend`
and never another plugin.

The plugin `tsc` build excludes this folder. The harness client compiles it from source through the
`@decaf-ts/harness-terminal/ui` path of its TypeScript configs; until the ng-packagr build exists the
published `./ui` subpath serves the `shared` build, without the component.
