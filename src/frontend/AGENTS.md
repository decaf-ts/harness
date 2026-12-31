# AGENTS.md — `src/frontend`

The Angular application shell of the harness (a consumer of
`@decaf-ts/for-angular`): routes (`src/app/AppRoutes.ts`), component
registrations, boot wiring (`main.ts`, `src/app/app.config.ts`), runtime and
transport services, plugin contribution plane and i18n dictionaries.

## Where components live

No component of a feature lives here: it lives in the plugin that owns it
(`plugins/<id>/src/ui`). The one exception is the login screen
(`src/app/pages/login/`, route `/login`), which is application UI by owner
decision: the core plugin serves its decorated forms, handlers and the root
auth service, and the application mounts the screen and says where to go. What
belongs to no plugin stays in `src/ui` (`stories/`, `testing/`) and is imported
through the `@harness/stories/*` and `@harness/testing/*` aliases. The side menu and the rest of the Workspace page are plugin UI in
`plugins/workspaces/src/ui` (`components/{actions,sidebar,folder,filter,pinned,conversations,row,archive-dialog,list}`
for the menu; `components/{bottom,harness-new-workspace-dialog,harness-workspace-approval-selector,harness-workspace-topbar,harness-workspace-topbar-host,harness-workspaces-list}`
and `services/workspace.service.ts` `WorkspaceService` for the page), imported as `@decaf-ts/harness-workspaces/ui`
(`.../ui/menu` for the actions, `.../ui/shell` for the plugin class, the services and the helpers). The application binds
`HARNESS_WORKSPACE_PAGE` to `WorkspaceService` in `app.config.ts`; the plugins drawn in the page ask it by that
contract. The slots are part of the core plugin, `@decaf-ts/harness-core/ui/slots` (`plugins/core/src/ui/slots`). Before any
UI edit read `workdocs/ai/skills/harness-ui-components/SKILL.md` and the
"Frontend" section of the root `AGENTS.md` (project-local skills, OOCSS +
Tailwind rules, `dcf-` prefix, library components first).

## Module boundaries

`src/frontend/src/` may import only `@decaf-ts/harness/shared`,
`<plugin>/shared`, `<plugin>/ui` and `@decaf-ts/harness-plugin-sdk`. It never
imports `src/backend/core`, `src/backend/server` or `upstream/deepseek`. `eslint.config.js`
at the root enforces this (`no-restricted-imports`).

## Layout

- `angular.json`, `tsconfig.app.json`, `tsconfig.spec.json`: the Angular CLI
  project; `package.json` only marks the folder `sideEffects: true`.
- `src/app/`: shell, pages, routes, services, transport, runtime, plugins. The sign-in
  guard (`guards/sign-in.guard.ts`, attached once in `app.config.ts`), the `401`
  interceptor (`services/harness-auth.interceptor.ts`), the cross-origin fetch wrapper
  (`services/api-credentials.ts`, installed in `main.ts`) and the destination rule
  (`services/sign-in-destination.ts`) live here; the auth answer, forms and handlers live in
  `@decaf-ts/harness-core/ui/shell`.
- Unit specs are `*.spec.ts` beside their source; integration tests live in
  `tests/integration/frontend/`.

## Run and test

- `npm start` (root): serves the app through `bin/ng-serve.mjs`.
- `npm run start:web`: `ng serve --port 4220` from this folder.
- `cd src/frontend && ng test`: Angular unit specs.
- `npm run test:frontend`: vite runner for the frontend specs.
- `npm run test:unit` (root): Vitest for the Node unit suites (the Angular specs under `src/frontend/src/` run with `test:frontend`).
- Typecheck: `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`.
