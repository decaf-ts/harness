# tabs

`DcfHarnessProvidersTabsComponent` (`ngx-decaf-harness-providers-tabs`): the whole providers settings, `main` of
`layout/ProvidersTabsLayoutModel.ts`. A wrapper of `ngx-decaf-harness-settings-tabs`. Inputs: `theme`, `className`, `uid`.

- First tab, "By key", open at start: `ProvidersLayoutModel` in a renderer.
- Second tab, "CLIs": `CliLayoutModel` (`src/cli/ui`) in a renderer with `dcfHarnessProvidersCli`, which gives its
  list, header and models the state of the CLIs. Created when first opened: until then nothing asks about a CLI.
- The others come from the slot `settings.providers.tab` (`slots.ts`, kept by `tabs.registry.ts`), by the `order` of their
  `@panel`. This plugin names none of them. A plugin that is off has no tab; if its tab was open, the first one opens.
- A tab of another plugin is loaded and created when it is first opened, in the injector of its plugin.
- One title of level one at a time: the first tab brings its own, and in the others the page gets one for screen readers.

**Do not regress:** the first panel is never created again (which would save the form and drop a draft) when a tab
arrives or leaves.

Proof: `tabs.component.spec.ts` and `../../../cli/ui/layout/CliLayoutModel.spec.ts`.
