# Plugin pages and routing: harness vs saaskit/angular

Date: 2026-12-09. Status: analysis only, nothing implemented.

Compares how a "page" is declared, routed and surfaced in the harness client
(`src/client/`) with the newer decaf Angular library at
`/home/demerson/development/saaskit/angular`. Based on a read of the files listed
under Sources; neither app was run.

## Harness today

- `@page({ id, path, title, order })` from `@decaf-ts/ui-decorators/plugin`,
  usually on a `@uimodel(...)` + `@model()` class. Example:
  `src/client/app/plugins/sample-contributions.ts` (`SamplePage`).
- The decorator does **not** touch Angular routing. `src/client/app/app.routes.ts`
  is a static table; no code adds routes at runtime (no `resetConfig` /
  `router.config` use found in `src/client/app/plugins/*.ts`).
- All contributed pages go through one generic route,
  `plugins/pages/:pageId` -> `PluginPageHostComponent` ->
  `<decaf-page-outlet [pageId]>`.
- `DecafPageOutletComponent` resolves its target as `pageId ?? path ?? router.url`
  and calls `ContributionRegistry.pagesFor(target)`, which matches by contribution
  `id`, `component`, or normalized `path` against the catalog
  (`GET /plugins/ui-contributions` + SSE `plugin.catalog`) plus local
  (build-time) contributions.
- Consequence: a page `path` is only a matching key, not a URL. `/notes` does not
  work just by declaring `path: "/notes"` (the `**` route redirects to `chat`).
  The working URL is `/plugins/pages/<id>`.
- No menu entry is generated for a plugin page, and no guard mechanism was found
  for them.
- Slots (`sidebar`, `dock`, `chat-region`, `pages`, `desktop.overlay`) are a frozen
  vocabulary (`slot-vocabulary.ts`) with hand-placed `<decaf-slot>` outlets; panels
  pick one by name, outlets filter by `pluginSlotMatches`.

## saaskit/angular

- Routes are declared as a decorated tree: `@uiroutes()` class with `@uipage({ path,
  model })` fields and `@uiguard` (`src/app/AppRoutes.ts`).
- `toAngularRoutes()` (`src/lib/engine/routes.ts`) turns that metadata (or a plain
  array) into Angular routes: moves keys into `data`, adds a resolver that awaits
  lazy model imports and sets `modelName`, merges `views: { list, crud }`, and
  copies `menu`, `showMenu`, `showHeader`, `handlers`, `children`.
- Menu is route-driven: `menu: { label, icon }` on the route feeds
  `NgxMenuService`; the app root renders `DcfShellComponent`.
- List vs CRUD is chosen from the model's `@uimodel` / `@uilistmodel` metadata.
- Access control: `@uiguard` keys read by the app guard from `routeConfig`,
  `*visibleWhen`, `provideDecafAccessRules`.
- Project rules for pages: `workdocs/ai/skills/decaf-angular-pages/SKILL.md`.

## Comparison

| Aspect | saaskit/angular | harness |
|:--|:--|:--|
| Decl. | `@uiroutes` / `@uipage` / `@uiguard` | `@page` / `@panel` (ui-decorators/plugin) |
| Angular routes | Generated from metadata | Static table + one generic route |
| URL per page | Own path | `/plugins/pages/<id>` |
| Menu | Generated from route `menu` | None for plugin pages |
| Guards | `@uiguard` | None found |
| List/CRUD choice | From model metadata | Single `ngx-decaf-crud-form` render |
| When resolved | Build time | Runtime (catalog + SSE) |

## Assessment

- For fixed application pages, the saaskit/angular approach is more complete and
  more efficient: one declaration yields route, lazy loading, model resolver,
  menu entry, guard and list/CRUD selection.
- The two solve different problems. Harness plugins are enabled and disabled at
  runtime without rebuilding the client, so the page set is not known at build
  time. `toAngularRoutes` runs over classes the build imports, so it cannot be
  used unchanged for runtime plugins. The single generic route is consistent with
  that constraint, not an oversight.
- Candidate bridge (idea only, not in either codebase): convert each
  `PageContribution` from the catalog into a route using the `toAngularRoutes`
  logic and apply it with `router.resetConfig(...)` when the catalog revision
  changes; carry a `menu` field in the contribution for the menu service. This
  would give plugin pages their own URL, menu entry and guards.

## Not verified

- Which `@decaf-ts/for-angular` version the harness client consumes, and whether
  it already ships `@uipage` / `toAngularRoutes`. If it is older, part of the gap
  is version lag.
- Field-by-field differences between `@page` (ui-decorators/plugin) and `@uipage`
  (`src/lib/engine/uidecorators`).
- Whether `router.resetConfig` at runtime works with the resolver and guards that
  `toAngularRoutes` emits.
- Full contents of `routes.ts` and `uidecorators` (only the header, the `menu`
  handling and the transform entry points were read).

## Sources

- Harness: `src/client/app/app.routes.ts`,
  `src/client/app/plugins/{slot-vocabulary,contribution-registry,decaf-slot.component,decaf-page-outlet.component,sample-contributions}.ts`,
  `src/client/app/pages/plugin-demo/plugin-page-host.component.ts`,
  `src/plugins/AGENTS.md`, `workdocs/plugin-development.md`.
- saaskit/angular: `src/app/AppRoutes.ts`, `src/lib/engine/routes.ts`,
  `workdocs/ai/skills/decaf-angular-pages/SKILL.md`, `AGENTS.md`.
