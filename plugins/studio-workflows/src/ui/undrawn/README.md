# undrawn

Parts of the studio-workflows capability that no route, slot or template draws today; only their specs and stories mount them.

| Entry | What it was for |
| --- | --- |
| `harness-block-palette/` | the grouped block palette of the workflow editor (`ngx-decaf-harness-block-palette`); the canvas adds blocks from the `+ node` menu instead, and the component keeps its export and spec |

## Why `package.json` says `sideEffects: false`

The plugin `src/ui` is scanned for components by the build and the application; without this `package.json` the
undrawn palette would be kept by bundlers that respect side effects. `private: true` keeps the folder out of any publish.
