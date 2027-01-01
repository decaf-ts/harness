# @decaf-ts/harness-core

General and theme settings of the harness (Settings > General, with the tabs Generals and Theme), and the settings
components every plugin uses (`plugins/core/src/ui/components/settings`, imported from `@decaf-ts/harness-core/ui`). Also the base class of a plugin in the browser, `HarnessPlugin`
(`plugins/core/src/ui/plugin`, imported from `@decaf-ts/harness-core/ui/shell`).

What many plugins take besides settings is in `@decaf-ts/harness-core/ui/common` (`plugins/core/src/ui/common.ts`):
the API types and client, attachments, mentions, lazy loading and active plugins, preferences, the theme services, the
workspace contracts, modal, resize handle, theme mode, artifact diff and code block. The undrawn components (no route,
slot or template draws them yet) live in `plugins/core/src/ui/undrawn`; the main `@decaf-ts/harness-core/ui` entry
exports them.

The slots are here too: `HarnessLayoutModel`, `HarnessPageModel`, `@uislot`, the slot registry (`plugins/core/src/ui/slots`) and the outlet
`ngx-decaf-harness-slot-outlet`, imported from `@decaf-ts/harness-core/ui/slots`. A component a plugin declares in
`HarnessPlugin.components` and a page places by hand (`@uislot(Component)`) is created with the injector of that plugin while
it is on and is not drawn while it is off; the page body draws it through `ngx-decaf-harness-plugin-host`
(`plugins/core/src/ui/components/plugin-host/`).

The login screen of the application (`src/frontend/src/app/pages/login`) is fed by this plugin's
light `@decaf-ts/harness-core/ui/shell` entry even when every plugin is off: `AccountSignInForm` and
`AccountTokenForm` (decorated forms), their handlers (`ACCOUNT_SIGN_IN_HANDLERS`,
`ACCOUNT_TOKEN_HANDLERS`, `SignInHandler`, `SignInTokenHandler`, `signOutAccount`, `createAccount`,
`changeAccountPassword`) and `DcfHarnessAuthService` with `HARNESS_AUTH_APP` / `HARNESS_AUTH_RECHECK`, which holds the single
`GET /auth/session` answer for the guard, the `401` interceptor, the menu footer, Settings and
onboarding. The application owns only the destination and token storage through `HARNESS_AUTH_APP`.

Settings > General has an Account block, `ngx-decaf-harness-account` (`plugins/core/src/ui/components/account/`), first tab above
the `sessionDays` field: with no account it creates one, with an account it shows the user name, changes the password and
signs out, and a limited device is told the account is managed on the computer. The session lifetime is the stored
`GeneralSettings.sessionDays` field ("Stay signed in (days)", empty = installation default, 0 = no limit); the core bundle
registers its reader with `AccountService.useSessionDays` when `harness-account` is registered.

The onboarding window is `ngx-decaf-harness-onboarding` (`plugins/core/src/ui/components/onboarding`), opened by the route `/onboarding`.
It mounts the library `ngx-decaf-crud-wizard` with one page per panel of the slot `onboarding.step` (by `order`): the steps come from
the manifests and each plugin's `@panel`, and the window names no plugin. Its own steps are the general-settings one (`core.onboarding-settings`, order 25,
rules in `DcfHarnessOnboardingSettingsService`, content in `plugins/core/src/ui/components/onboarding-settings/`), the plugins one (`core.onboarding`, order 20,
whose rules live in `DcfHarnessOnboardingPluginsService`) and the account one (`core.account`, order 40, skippable, rules in
`DcfHarnessOnboardingAccountService`, content in `plugins/core/src/ui/components/onboarding-account/`: creates the account unless one exists,
leaves the browser signed in and creates nothing when all fields are empty or an account exists). Skip on a middle step shows the
next page without running the step's `complete()`; Finish or Skip on the last step stores `done` and leaves for `leave()` of the
last non-skipped step, else `/home`; the submit button reads "Finish"/"Concluir". Each manifest lists how its plugin is shown with `decaf.plugin.onboarding`
(`{ order, optional, selected, title, description }`, both languages). Progress is the field `onboarding` of the general settings.
`DcfHarnessOnboardingService` owns the first start: Home opens the window through `onboarding.guard.ts` while the progress is
empty and no provider is listed (or names a step) and a `required` step is registered; the window continues at the stored
step, stores the step shown and `done` before leaving, and a reopened window (from the row "First-run setup" of Settings >
General or an address on an install that needs none) starts at step 1 with "Back to Settings" and stores nothing.
Home decides as soon as the general settings answer (`done` first, with a 3 s time limit that leads Home); if a
first run's general settings answer later in the same page load and the person is still on untouched Home, the
window opens (never for a stored value). Step services live in `OnboardingStepScope` of their plugin injector and
die with the plugin. The window
is always dark, with no theme selector; the application default theme is dark (`ThemeModeService` `DEFAULT_THEME_MODE`), which
holds while the system changes and the app runs, while a stored light, dark or system choice keeps its scheme (`system` is
stored explicitly as `system`; `color-scheme` follows the palette class on the root, never body, and the first paint reads the
stored choice). The brand is the same in every step (stacked at 1440x900, one line only by window size under 880 px), the column is centred
in the window at any size, the page hides the scrollbar and the page behind does not scroll, and leaving replaces the window in
history and starts it anew wherever the route strategy kept it alive.

The shared folder field (`ngx-decaf-harness-folder-field`) lives in `plugins/core/src/ui/components/folder-field/`; it wraps
the library `ngx-decaf-folder-input` with the host directory routes (`/host/directory/list`, `/host/directory/create`) and
the computer folder chooser (`/host/directory/pick`, offered only to the person at this computer when the server reports it
available). The workspace step, the new-workspace dialog, the global folder row and the work folder field draw the field
(the work folder field typed only, `browse` off).

The global folder row is `ngx-decaf-harness-home-row` (`plugins/core/src/ui/components/home-row`), shared by the general-settings onboarding step and
Settings > General: it reads `GET /harness-home` and saves `PUT /harness-home`; in the desktop app a saved change offers Restart now.

The Markdown reader is `ngx-decaf-harness-markdown` (`plugins/core/src/ui/components/markdown`), imported from `@decaf-ts/harness-core/ui/markdown`.

The token stylesheets are `plugins/core/src/ui/styles/variables.css` and `plugins/core/src/ui/styles/tokens.css`; `angular.json` registers `variables.css` as the single harness stylesheet.

The harness page transition is `provideHarnessPageTransition()` (`plugins/core/src/ui/provide.ts`, exported by
`@decaf-ts/harness-core/ui/shell`): it registers `harnessPageTransition` as Ionic's `navAnimation` (in place of the
library `provideDecafPageTransition()`). The entering page fades in with opacity only for `HARNESS_PAGE_TRANSITION_MS`
(110 ms) with no transform, the leaving page is held hidden for that time, and `prefers-reduced-motion: reduce`
returns an empty animation with no visible change.

- `GET /general-settings` answers every field; `PUT /general-settings` saves the fields of the body and
  keeps the others. An invalid field answers 400 with a message that starts with it. A stored
  `sessionDays` ("Stay signed in (days)", empty = installation default, 0 = no limit) sets the
  session lifetime through `AccountService.useSessionDays` and applies to open sessions.
- The values are one row, `harness_general_settings`, with no generated route. Until it exists, the
  `preferences` and `branding` groups an earlier version kept in the harness settings are copied to it once.
  The row is reread from disk on `GET /general-settings` and before a command starts, so a save from
  another server on the same data root applies without a repository observer.
- Always on: it is one of the `LOCKED_PLUGINS` of `src/backend/core/config.ts`. The application uses the default values
  until it answers.

## Develop

    npm run build
    npm run lint

## Texts

Screens resolve user-visible strings under `harness.*` through `DcfTranslatePipe` / `TranslateService.instant`
from the catalogues of the application (`src/frontend/src/assets/i18n`) and of the plugins (`plugins/<id>/src/ui/i18n`).
A missing key renders as the raw key; never add invented copy to fill a catalogue. Relative time falls back to the
`—` placeholder for a non-finite `updatedAt`, so a render never shows `NaN`.

## Testing

Test support for the screens stays in `src/ui/testing` (`harness-ui-testing.ts`): `createFakeHarnessApi`,
`harnessTestProviders`, `mountHarness`/`harnessRoot` and typed fixture builders (`taskView`, `boardView`, `projectView`,
`agentProfileView`, …). Specs use them; fixtures must satisfy the API view contracts (for example `TaskView.updatedAt`
is required and finite).
