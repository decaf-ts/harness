# onboarding-plugins

`DcfHarnessOnboardingPluginsComponent` (`ngx-decaf-harness-onboarding-plugins`): the content of the plugins step of the onboarding window (`core.onboarding`, order 20).

It lists the information-only plugins that are on and the optional ones with a switch, both in the order of their manifests (`decaf.plugin.onboarding`). Moving a switch changes only the choice; Next turns on and off, one at a time, only what differs, and a refused plugin stays on the page with its reason under its row. The rules live in `DcfHarnessOnboardingPluginsService` (`plugins/core/src/ui/onboarding/onboarding-plugins.service.ts`); the class map is `harnessOnboardingPluginsTheme` in `theme.ts`.
