# What grew the client initial bundle past 6 MB

- Date: 2026-12-29
- Status: analysis. No product code was changed; the only product change of this task is the budget in
  `src/frontend/angular.json` (`maximumError` `7mb` -> `8mb`, commit `cac630668`).
- Owner request (verbatim): "sobe o limite, pra 8, mas depois analise o que aumentou o tamanho".
- Method: production builds of the worktree (`task/bundle-budget`, HEAD `cac630668`) with `--source-map` and
  `--stats-json`, attribution of every initial chunk byte to its source file through the source maps, and
  comparison builds in scratch copies (`/tmp/bundle-old-5dbee292b`, `/tmp/bs-<sha>`, `/tmp/bundle-exp`).
  Angular `@angular/build` 21.2.33, Angular 21.2.33, production configuration.
- Numbers are bytes of the built initial chunk files (the same measure the Angular budget uses, `1 MB = 1,000,000 B`).
  Savings that come from the esbuild stats import graph are estimates and are marked `(graph estimate)`. The
  combined saving of the two fixes was also built in a scratch copy and is marked "measured".
- No product file was changed for the fix checks; only scratch copies under `/tmp` were edited.

## 1. Conclusion

1. The production initial bundle at HEAD is **6.01 MB** (6,013,032 B, 97 initial files, 1.29 MB transfer). It grew
   from **5.62 MB** (5,621,130 B, 71 files) at `5dbee292b` (2026-12-26, the commit that set the 6 MB budget), a
   **+391,902 B (+5.8%)** increase in three days. The old 6 MB budget (`6,000,000 B`) was crossed at
   `b67211a3f` (2026-12-28), "draw the archived conversations in closed groups, with their settings": its parent
   `e01d87c98` measured 5,999,378 B (622 B under) and `b67211a3f` failed by 4.30 kB (6,004,300 B, derived from
   the budget error text). HEAD is 13,032 B over the old 6 MB budget.
2. **Why new code lands in the initial bundle**: two value imports through full UI barrels make the whole
   plugin UI graph statically reachable from `main.ts`.
   - `src/frontend/src/app/services/harness-api.client.ts` imports `generalSettingsValues` from
     `@decaf-ts/harness-core/ui` and `workspaceSettingsValues` from `@decaf-ts/harness-workspaces/ui`. The
     workspaces barrel imports its chat component, which imports the chat barrel, which imports the gen-ui
     barrel. Together with the core barrel this pulls **1,248.3 kB of JS (graph estimate)**.
   - `plugins/voice/src/ui/services/settings.service.ts` (imported by `VoicePlugin` -> voice shell ->
     `plugins.generated.ts` -> `app.config.ts`) imports `DcfHarnessSettingsSaveQueueService, withinLimit` from
     `@decaf-ts/harness-core/ui`. It keeps the core barrel in the initial bundle: **+353.3 kB (graph estimate)**.
   - Built in a scratch copy with those three imports redirected to the defining modules, the initial bundle
     measured **4.35 MB** (4,352,137 B, 922.33 kB transfer, 82 files): **-1,660,895 B (-1.66 MB), measured**.
3. Every new component, service and i18n dictionary added to core/workspaces/chat/gen-ui since 2026-12-26 grew
   the initial bundle at once, because those barrels are initial (section 3). That is the regression mechanism
   behind the crossing, not one large dependency.

## 2. Current initial bundle, by owner (HEAD, measured)

Source-map attribution covers 5,952,444 B of the 6,013,032 B initial files (the rest is chunk runtime/unmapped
glue). Owners with more than 0.2%:

| Owner | Raw | Share |
|:--|--:|--:|
| angular-lib (`@decaf-ts/for-angular`, incl. diagrams/terminal/i18n) | 1,111.6 kB | 19.1% |
| `@ionic/core` | 649.9 kB | 11.2% |
| `plugins/chat` (mostly components) | 466.0 kB | 8.0% |
| `plugins/gen-ui` (mostly node component + icon data) | 424.6 kB | 7.3% |
| `plugins/core` | 424.2 kB | 7.3% |
| `plugins/workspaces` | 407.6 kB | 7.0% |
| `node_modules/tailwindcss` (compiled CSS layer) | 308.0 kB | 5.3% |
| `@angular/core` | 197.0 kB | 3.4% |
| `rxjs` | 172.6 kB | 3.0% |
| `src/frontend` app shell | 168.0 kB | 2.9% |
| `zod` | 112.2 kB | 1.9% |
| `@decaf-ts/core` | 101.9 kB | 1.8% |
| `@angular/router` | 82.3 kB | 1.4% |
| `axios` | 63.8 kB | 1.1% |
| `ai` | 62.7 kB | 1.1% |
| other (files, git, flatpickr, …) | rest | |

Initial CSS is `styles-VRB75CHD.css`: **416,454 B raw / 41.01 kB transfer** (Tailwind compiled layer 308.0 kB,
for-angular theme/overrides ~58 kB, `src/global.scss` 15.6 kB, core tokens/variables 17.0 kB).

Largest initial JS chunks (HEAD, measured from the build output):

| Chunk | Raw | Transfer | Main content |
|:--|--:|--:|:--|
| `chunk-BOZNPHQH.js` | 2.22 MB | 419.87 kB | for-angular main bundle (991.2 kB input), Angular core/router, Ionic, flatpickr, forms |
| `chunk-Z7P3MV3R.js` | 487.04 kB | 115.99 kB | gen-ui node/social components, icon data |
| `chunk-XNEBP4YZ.js` | 434.69 kB | 76.11 kB | chat components |
| `styles-VRB75CHD.css` | 416.45 kB | 41.01 kB | Tailwind CSS |
| `chunk-SHLF4L2R.js` | 246.07 kB | 59.87 kB | core markdown/file-preview/onboarding/text-editor |
| `chunk-BGDDHAZO.js` | 252.45 kB | 60.38 kB | `ai`, `@ai-sdk/provider-utils`, `zod`, `AgentChatService` |
| `chunk-53CRXOEW.js` | 209.81 kB | 50.95 kB | plugin i18n JSON (en/pt) |
| `chunk-3VDDVNKI.js` | 179.77 kB | 32.02 kB | workspaces list/row/folder components |
| `chunk-SOM7EKA3.js` | 87.37 kB | 20.68 kB | workspaces conversation/drafts/panes services |

## 3. What grew it since the 6 MB budget was set (measured)

Builds of the first-parent history between `5dbee292b` and HEAD (`Initial total` sum of the initial chunk files):

| Commit | Date | Initial bytes | Initial total |
|:--|:--|--:|--:|
| `5dbee292b` (sets 6 MB budget) | 2026-12-26 | 5,621,130 | 5.62 MB |
| `0d04d039d` | 2026-12-28 | 5,722,964 | 5.72 MB |
| `1e14199e4` | 2026-12-28 | 5,994,507 | 5.99 MB |
| `e01d87c98` | 2026-12-28 | 5,999,378 | 6.00 MB |
| `b67211a3f` | 2026-12-28 | 6,004,300* | 6.00 MB — **first build over 6 MB** |
| HEAD (`cac630668`, source maps on) | 2026-12-29 | 6,013,032 | 6.01 MB |

\* not written to disk (build failed on the budget); derived from the error line "Budget 6.00 MB was not met by
4.30 kB with a total of 6.00 MB".

Growth by owner from source-map attribution, `5dbee292b` -> HEAD (old `src/ui/harness` paths folded into the
plugin that owns them now):

| Owner | Old | New | Delta |
|:--|--:|--:|--:|
| `plugins/core` | 256 kB | 424 kB | **+168.3 kB** |
| `plugins/workspaces` | 312 kB | 408 kB | **+95.6 kB** |
| `plugins/remote` | 0 | 25 kB | +25.1 kB |
| `plugins/agents` | 0 | 24 kB | +24.0 kB |
| `plugins/chat` | 450 kB | 466 kB | +16.1 kB |
| `src/frontend/src/app` | 136 kB | 151 kB | +15.1 kB |
| `plugins/voice` | 15 kB | 26 kB | +11.8 kB |
| `plugins/files` | 46 kB | 56 kB | +10.2 kB |
| `plugins/providers` | 17 kB | 24 kB | +6.4 kB |
| `plugins/git` | 43 kB | 49 kB | +5.1 kB |

Largest new initial sources and the commits that introduced them (sizes measured at HEAD):

| Size | Source | Introducing commit |
|--:|:--|:--|
| 45.3 kB | `plugins/workspaces/src/ui/services/conversation.service.ts` | `95e97d1a0` refactor(workspaces): give one conversation a class of its own |
| 23.7 kB | `plugins/workspaces/src/ui/services/session-list.store.ts` | `52c801c58` refactor(workspaces): take the side menu state into a list store |
| 13.3 kB | `plugins/core/src/ui/components/home-row/home-row.component.html` | `6da768832` feat(onboarding): add the work folder field and the global folder row |
| 12.1 kB | `plugins/files/src/ui/helpers/editor-languages.ts` | `37858a5bf` feat(files): edit, upload, preview and optional extras |
| 12.6 kB | `plugins/workspaces/src/ui/components/list/list.component.html` | grew with the list component |
| 11.1 kB | `plugins/workspaces/src/ui/components/harness-workspaces-list/...ts` | moved from ui/harness, rewritten |
| 10.1 / 8.6 kB | `plugins/remote/src/ui/i18n/{pt,en}.json` | `573becfa6` feat(remote): the remote plugin |
| 9.8 kB | `plugins/workspaces/src/ui/services/drafts.service.ts` | `0e44b0cc9` refactor(workspaces): keep drafts by conversation |
| 9.5 / 8.4 kB | `plugins/agents/src/ui/i18n/{pt,en}.json` | `514402766` feat(agents): draw the agents list |
| 8.8 kB | `plugins/core/src/ui/components/onboarding/onboarding.component.ts` | `3c3ca3fb6` feat(core): add the onboarding window |
| 8.6 kB | `plugins/workspaces/src/ui/services/panes.service.ts` | `95e97d1a0` |
| 8.3 kB | `plugins/workspaces/src/ui/components/projects/projects.component.ts` | `8668a3a45` feat(workspaces): add the projects settings section |
| 7.9 + 6.9 kB | `plugins/core/src/ui/components/folder-browser/folder-browser.component.*` | `66d3f7614` refactor(onboarding): share the folder field |
| 6.7 kB | `plugins/core/src/ui/components/text-editor/text-editor.component.ts` | `aec969fed` fix(core): add the shared text editor |
| 6.7 + 5.9 kB | `plugins/workspaces/src/ui/components/archived/archived.component.*` | `2536f590e` / `b67211a3f` archived conversations settings (the crossing) |
| 5.3 kB | `plugins/core/src/ui/components/shortcuts/shortcuts.component.ts` | `d6015327d` feat(shortcuts): add the keyboard shortcuts settings section |
| 4.9 kB | `plugins/voice/src/shared/models/VoiceSettings.ts` | voice plugin merged in `0cd06a8c8` / `2220bee07` |

Genuinely new initial source files (no old basename) account for 362,820 B; old source paths removed from the
bundle account for 361,838 B, of which 88,273 B have no successor basename (chiefly
`harness-workspace-sessions-list.{html,ts}` at 71.4 kB, replaced by the new list components). The net mapped
delta is +377,657 B. The new UI code is not lazy: it enters through the plugin UI barrels listed in section 4.

## 4. The eager import chains (measured with esbuild `stats.json`)

Static reachability from `src/main.ts` in the HEAD build (`--stats-json`):

```
src/main.ts
 -> src/app/app.config.ts
 -> src/app/services/harness-api.client.ts
      -> @decaf-ts/harness-core/ui          (generalSettingsValues)
           = plugins/core/src/ui/public-api.ts
 -> src/app/services/harness-api.client.ts
      -> @decaf-ts/harness-workspaces/ui    (workspaceSettingsValues)
           = plugins/workspaces/src/ui/public-api.ts
             -> plugins/workspaces/src/ui/components/chat/chat.component.ts
                -> @decaf-ts/harness-chat/ui
                   = plugins/chat/src/ui/public-api.ts
                     -> plugins/chat/src/ui/components/message/message.component.ts
                        -> @decaf-ts/harness-genui/ui
                           = plugins/gen-ui/src/ui/public-api.ts
                     -> plugins/workspaces/src/ui/undrawn/harness-workspaces-page/...
                        -> @decaf-ts/for-angular/terminal (59.3 kB)
```

and, through `plugins.generated.ts` (all 29 plugin classes imported by `app.config.ts`):

```
src/main.ts -> app.config.ts -> app/plugins/plugins.generated.ts
 -> @decaf-ts/harness-voice/ui/shell -> voice/src/ui/plugin.ts
 -> plugins/voice/src/ui/services/settings.service.ts
      -> @decaf-ts/harness-core/ui          (DcfHarnessSettingsSaveQueueService, withinLimit)
```

Reachability cuts over the stats graph (bytes of sources inside the initial outputs; estimates):

| Cut | Saved | Gone by owner |
|:--|--:|:--|
| `harness-api.client.ts` -> core/ui + workspaces/ui | 1,248.3 kB | chat 427 kB, gen-ui 415 kB, workspaces 289 kB, for-angular terminal 59 kB, twitter-text 26 kB, core-js 21 kB, micromark/mdast and others |
| + `voice/.../settings.service.ts` -> core/ui | +353.3 kB (total 1,601.6 kB) | core UI components 266 kB, micromark/mdast ~50 kB |

**Measured scratch build** (`/tmp/bundle-exp`, HEAD + those three imports redirected to
`plugins/core/src/shared/settings.ts`, `plugins/workspaces/src/shared/settings.ts` and
`plugins/core/src/ui/services/save-queue.service.ts`): initial files 4,352,137 B (4.35 MB, 922.33 kB transfer,
82 files). Saving: **1,660,895 B (1.66 MB) measured**.

The other full-barrel value imports exist in plugin code too and have the same shape, but are only reached
lazily today: `plugins/agents/src/ui/services/agents.service.ts` -> core/ui,
`plugins/providers/src/ui/services/providers.service.ts` -> core/ui,
`plugins/remote/src/ui/services/page.service.ts` -> core/ui, and 110 value-import lines across
`plugins/*/src/ui` import `@decaf-ts/harness-core/ui` (full barrel). Any of them becoming reachable from a
shell entry repeats the same regression.

## 5. Loaded initially that could be lazy

| Candidate | Measured size now | Estimated saving if lazy | Note |
|:--|--:|--:|:--|
| Full UI barrels through `harness-api.client.ts` + voice `settings.service.ts` | ~1.66 MB initial | **1,660,895 B measured** | fix by importing the helpers from light entries (`ui/common`/`ui/shell`) or exposing them under `/shared`; no UI behaviour change |
| Chat shell (`provideHarnessChat` in `app.config.ts`) -> `AgentChatService` -> `@ai-sdk/angular` -> `ai` + `@ai-sdk/provider-utils` + `zod`, plus `@decaf-ts/for-angular/diagrams` | chunk `BGDDHAZO` 252 kB + diagrams 60.4 kB | **424.3 kB (graph estimate)** | `ai` 62.7 kB, provider-utils 30.6 kB, zod 112.3 kB, diagrams 60.4 kB, `AgentChatService` and chat shell services; only needed when a chat pane opens |
| All plugin shells via `plugins.generated.ts` | 889.0 kB reachable from `app.config.ts` (graph estimate); of that 191.7 kB is plugin i18n JSON (44 files, en+pt) and 94.2 kB settings/shared models | **889.0 kB (graph estimate)** | needs plugin metadata/texts to stay available for settings/menu/notices; workspaces shell alone is 111.2 kB (services) — splitting texts by language/on demand is the low-risk part |
| `styles-VRB75CHD.css` | 416.45 kB raw / 41.01 kB transfer | not lazy-loadable as one sheet | Tailwind layer is 308.0 kB of it; trim by utilities actually used |
| `@ionic/core` + `@ionic/angular` | 649.9 kB + 52.3 kB | not practical here | pulled by `@decaf-ts/for-angular` kit components used by the shell |
| `angular-lib` (`@decaf-ts/for-angular` main) | 1,111.6 kB mapped (991.2 kB main fesm2022 + 60.4 kB diagrams + 59.3 kB terminal) | terminal and diagrams are lazy once the barrels are fixed; the 991.2 kB main entry is the shell's kit | library-level change needed to split further |

## 6. Suggested fixes, in order

1. **`harness-api.client.ts`**: import `generalSettingsValues` and `workspaceSettingsValues` from light
   entries (export them from `@decaf-ts/harness-core/ui/shell` / `ui/common` and
   `@decaf-ts/harness-workspaces/ui/shell`, or add a `/shared` source alias) — no behaviour change.
   Combined with item 2: **-1.66 MB measured** (initial 6.01 MB -> 4.35 MB).
2. **`plugins/voice/src/ui/services/settings.service.ts`**: move `DcfHarnessSettingsSaveQueueService` and
   `withinLimit` to a light entry (`ui/common` or a subpath), not the full `/ui` barrel. Same for the
   agents/providers/remote services that import core/ui values.
3. **Chat services**: defer `provideHarnessChat` parts (or `AgentChatService` + AI SDK imports) to the lazy
   chat pane; estimated 424.3 kB (graph estimate).
4. **Guard**: forbid value imports of `@decaf-ts/harness-*/ui` barrels in `ui/shell` and app shell files
   (lint rule or a structure test), so a new plugin component cannot silently enter the initial bundle again.

After items 1+2 the initial bundle (measured 4.35 MB, 922 kB transfer) is under the old 6 MB budget with room
for the new UI; the 8 MB budget in `angular.json` stays as headroom.
