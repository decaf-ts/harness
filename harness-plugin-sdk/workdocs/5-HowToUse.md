### How to Use

`@decaf-ts/harness-plugin-sdk` is the public authoring SDK for harness plugins.
It re-exports the generic plugin API from `@decaf-ts/ui-decorators/plugin` and
`@decaf-ts/integrations/plugins/sdk`, and adds the harness contribution models,
endpoint-shaped catalog re-exports, a test mock context and harness assertions.

```bash
npm install @decaf-ts/harness-plugin-sdk
```

```ts
import { definePlugin, defineBundle } from "@decaf-ts/harness-plugin-sdk";

export const plugin = definePlugin({
  // ...
});
```

See [plugin development](../../workdocs/plugin-development.md) and the
[harness usage guide](../../workdocs/5-HowToUse.md) for the full plugin
lifecycle.
