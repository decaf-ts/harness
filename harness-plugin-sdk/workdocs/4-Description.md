### Description

`@decaf-ts/harness-plugin-sdk` is the thin harness adapter over the generic
authoring SDK in `@decaf-ts/integrations/plugins/sdk`. It re-exports the generic
plugin API unchanged (`definePlugin`, `defineBundle`, `registerContributions`,
the `@panel`/`@page`/`@flow`/`@theme`/`@locale` decorators, contribution
helpers, and testing utilities) and adds only the harness-specific pieces:

- **Bundled skill provider** — `BundledSkillProvider` and
  `createBundledSkillProvider` (`./skills`, also re-exported from the root) for
  read-only skills packaged with a plugin.
- **Harness `BundleContext` test double** — `createMockBundleContext`, which
  extends the generic mock plugin context with recording proxies for the harness
  `tools`, `prompts`, `skills`, `agents`, and `llm` services plus
  `registerModel`/`registerPanel`/`registerPage`/`registerFlowStep`/`registerTheme`/`registerLocaleNamespace`
  helpers, and harness assertions (`assertBundleContext`,
  `assertBundleServiceCall`, `assertBundleServiceCallCount`,
  `assertNoBundleServiceCall`).
- **Shared helpers** — secret-redaction utilities (`redactSecrets`,
  `redactDeep`, `secretReferences`, `scanSecretKinds`,
  `collectSecretEnvironmentValues`, `REDACTED`), contribution-model and catalog
  helpers, approval-access helpers, and the GitHub webhook path contract.

The package never depends on the harness runtime, so plugin packages can be
type-checked and tested without booting the server. Generic utilities live in
`@decaf-ts/integrations/plugins/sdk`; import them from there when a package does
not need the harness-specific additions.
