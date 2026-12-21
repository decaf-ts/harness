# Fix proposals: gen-ui plugin enabled by default (base dcfa109)

Three options, one per lens. None is chosen here. Every claim cites the checkout read for this
file. `TRACE.md` holds the env-proxy probe these proposals rely on.

## Shared facts

- The allowlist reaches the system in three places, and each one calls `envStringArray(env.plugins.enabled)`:
  - `src/server/bootstrap.ts:1146-1150` (`mergePluginNames`, `:1010-1017`): explicit option replaces all, else env + `--enable-plugin`.
  - `src/cli/runtime.ts:56-57`: `options.enabledPlugins ?? env`.
  - `src/cli/commands/config.ts:70`: the `harness config` snapshot.
- `PluginLoaderService.activateAll` (`src/plugins/PluginLoaderService.ts:522-575`) walks discovered plugins only.
  - `disabled` is checked before `enabled`.
  - An allowlisted name that is not discovered is ignored, so the boot does not fail.
- Discovery roots (`PluginLoaderService.ts:1154-1163`): `process.cwd()/node_modules` is added only when `roots` is empty.
  - When `pluginRoots`/`PLUGINS__ROOTS__0` is set, gen-ui from the workspace link is not discovered.
  - Example: the fixture integration tests and `bin/mmpm.cjs:131`.
- Indexed env arrays replace a seeded default from index 0 (`TRACE.md` probe).
  - The shipped `.env.template:58` `PLUGINS__ENABLED__0=` gives `[""]`.
  - `package.json:83` `start:creator` sets `PLUGINS__ENABLED__0=@decaf-ts/harness-creator`.
  - `bin/mmpm.cjs:136-138` writes `PLUGINS__ENABLED__<i>` from index 0.
  - These are real instances of scenario (c).
- Boot paths with no explicit list and default roots, which would start activating gen-ui:
  - `tests/integration/server/tools-env-indexed-boot.test.ts`
  - `tests/unit/server/reset-data-guard.test.ts`
  - `tests/e2e/harness-real-server.mjs`, `tests/e2e/p9v-plugin-contributions-server.mjs`
  - Helpers `tests/integration/server/server-support.ts` and `terminal-server-support.ts`, when callers pass neither `enabledPlugins` nor `pluginRoots`.
  - `plugins/gen-ui/lib` is built in this checkout. On such boots gen-ui adds its tools (`render_ui`, `validate_dsh_ui`) and its prompt section.
  - Tests asserting an exact tool list, an exact system prompt, or an exact `GET /plugins` set can change.
- Every option also touches `PARITY.md`, the `plugins.enabled` JSDoc in `src/core/config.ts:26-35`, and the AGENTS.md plugin notes. These are doc updates required by the project rules, not extra design.

---

## P1 - minimal and local: seed the config default and fix the template line

**Where:**
- `src/core/config.ts:152-159`: `plugins.enabled: ["@decaf-ts/harness-genui"]`.
- `.env.template:57-58`: set the line to `PLUGINS__ENABLED__0=@decaf-ts/harness-genui`, or comment it out.
  - Left as is, the empty index 0 erases the seeded default.
  - Add a comment: setting index 0 replaces the default list. Keep gen-ui by listing it, or use `PLUGINS__DISABLED__N` to turn it off.
- `bin/init-env.mjs` is unchanged. It copies the template default.

**Blast radius:**
- All three consumers see the new default with no code change, because each one reads `env.plugins.enabled`.
- `harness config` reports gen-ui in `enabled`.
- Every boot path listed in Shared facts activates gen-ui.
- `boot-config.test.ts:486-490` (STEP 8): `--enable-plugin cli-plugin` merges with env.
  - The result becomes `["@decaf-ts/harness-genui", "cli-plugin"]` unless the test clears or overrides the env. The assertion changes.
- `env-indexed-plugin-boot.test.ts:88-97` sets `PLUGINS__ENABLED__0`, which replaces the default. It stays `[FIXTURE_PLUGIN]`: unchanged.
- `genui-plugin-inactive.test.ts` passes explicit `[]`: unchanged. `genui-plugin-boot.test.ts`: unchanged.
- An existing `.env.local` that has `PLUGINS__ENABLED__0=` keeps gen-ui off until it is regenerated or edited.

**Scenarios:**
- (a) Fresh `.env.local` from the template: on, only because the template line changes. The config default alone is not enough.
- (b) No env file (CLI, `bin/server.cjs`): on, from the seeded default.
- (c) `PLUGINS__ENABLED__0=<other>`: **gen-ui silently off**, because index 0 replaces the default.
  - This covers `start:creator` and `mmpm`. Only documentation guards it.
- (d) `PLUGINS__DISABLED__0=@decaf-ts/harness-genui`: off. Disabled wins in `activateAll`.
- (e) gen-ui not built or installed: not discovered, so skipped silently. The boot does not fail.
  - `harness config` still lists the name as enabled. That is a cosmetic mismatch.
- (f) explicit `enabledPlugins: []`: off on both the bootstrap path (`mergePluginNames`) and the CLI path (`??`).

**Pros:**
- Two-line change.
- No new code path.
- The default is visible where every other default lives.

**Cons:**
- Defaults and operator values share one array. The index-0 replace semantics make (c) a silent loss, and the ticket explicitly asks that this must not happen.
- Old `.env.local` files keep the empty slot.

**Risk:** low technical risk and medium operator risk. (c) is a silent behaviour gap, and it already happens in two in-repo scripts.

---

## P2 - at the boundary: apply a default-plugin layer where the env allowlist is read

**Where:**
- `src/core/config.ts`:
  - Add a core-owned constant of default plugin names (gen-ui only).
  - Add one resolver next to `envStringArray`. It returns `unique(defaults + env + cli)`, minus empty strings.
  - The config default `plugins.enabled` stays `[]`, so env arrays never carry seeded values.
- `src/server/bootstrap.ts:1010-1017, 1146-1150`: `mergePluginNames` uses the resolver when no explicit list is given. An explicit list still replaces everything.
- `src/cli/runtime.ts:56-57`: `options.enabledPlugins ?? resolver(env)`.
- `src/cli/commands/config.ts:70`: report the resolved list. Optionally report defaults separately so operators see where gen-ui comes from.
- `.env.template:57-58`: keep the empty slot. Document that defaults are always added and that `PLUGINS__DISABLED__N` is the only way to remove a default.
- `bin/init-env.mjs`: unchanged.
- (Weaker variant, listed for completeness: make onboarding write the value.) That covers only (a). (b) and (c) stay broken, so this note does not develop it.

**Blast radius:**
- The same boot paths as P1 activate gen-ui (Shared facts list).
- `boot-config.test.ts` STEP 8 changes to `["@decaf-ts/harness-genui", "cli-plugin"]`.
- `env-indexed-plugin-boot.test.ts:88-97` asserts the raw `envStringArray(env.plugins.enabled)`, so it stays `[FIXTURE_PLUGIN]`.
  - The fixture boot now also allowlists gen-ui. Gen-ui is not discovered there because `PLUGINS__ROOTS__0` replaces the default root, so the outcome is unchanged.
- `genui-plugin-inactive.test.ts` (explicit `[]`): unchanged.
- `start:creator` and `mmpm` get gen-ui in addition to their plugin when it is discoverable.
  - `mmpm` sets its own roots, so gen-ui is only discovered there if it is under those roots.
- Needs a new unit case: env index 0 set, and the default is still present.

**Scenarios:**
- (a) Fresh `.env.local` from the template: on. The `[""]` slot is filtered out and defaults are added.
- (b) No env file: on.
- (c) `PLUGINS__ENABLED__0=<other>`: **on, plus `<other>`**. Defaults are additive, which meets the ticket's "must not silently drop" rule.
- (d) `PLUGINS__DISABLED__0=@decaf-ts/harness-genui`: off. Disabled wins in the loader. This is the documented opt-out.
- (e) Not built or installed: skipped silently, and the boot does not fail. The `harness config` mismatch is the same as in P1.
- (f) explicit `enabledPlugins: []`: off. An explicit list replaces defaults on both paths.

**Pros:**
- Fixes the root cause in (c) at the one read seam all three consumers share.
- The env array keeps plain operator semantics.
- Old `.env.local` files work without regeneration.

**Cons:**
- A small new helper.
- The "explicit option replaces defaults, env adds to them" asymmetry must be documented.
- The env cannot turn gen-ui off except through `DISABLED`. This is intended, but it is a new rule.
- Three call sites must all switch to the resolver. A future fourth reader that calls `envStringArray(env.plugins.enabled)` directly would miss the defaults.
  - A lint rule or a unit grep check could prevent that. It is not part of this proposal.

**Risk:** low to medium. The behaviour change is additive and covered by explicit-list tests.

---

## P3 - structural: defaults become a loader layer, separate from the allowlist

**Where:**
- `src/plugins/PluginLoaderService.ts:522-575` and its config type:
  - Activation becomes `(defaults ∪ enabled) − disabled`, with a flag (`applyDefaults`) that turns the default layer off.
  - `PluginStatus` gains an `enabledBy: "default" | "config"` field (or similar), so `GET /plugins` and `harness config` show why a plugin is on.
- Defaults come from a core-owned list of trusted first-party names, for example in `src/plugins` or `src/core/config.ts`.
  - **Not** from a self-declared `decaf.plugin` manifest flag: a manifest flag would let any npm package in a discovery root auto-activate. That bypasses the allowlist that `tests/integration/server/allowlist-transitive.test.ts` protects.
- `src/server/bootstrap.ts` and `src/cli/runtime.ts`:
  - Pass `applyDefaults: false` when an explicit `enabledPlugins` is given. This keeps (f).
  - Otherwise pass the env/cli allowlist unchanged.
- `src/cli/commands/config.ts`: report defaults, enabled, and disabled as separate lists.
- `.env.template`: document the default layer and `PLUGINS__DISABLED__N`.
  - Optional: add a `PLUGINS__DEFAULTS=false` switch for a strict allowlist. That is one new config key.
- `bin/init-env.mjs`: unchanged.
- Also removes the class: seeded defaults in any indexed env array (`roots`, `disabled`, `cors.origins`) are erased by index 0.
  - Rule: never seed defaults into env arrays, and filter empty entries in `envStringArray` (the `[""]` case).
  - The `envStringArray` filter changes behaviour for every array reader. It is a separate decision.

**Blast radius:**
- The largest of the three: the loader contract, the status DTO (`GET /plugins` shape, frontend consumers of plugin status), the CLI config output, and the boot option plumbing.
- The same boot paths as P1 and P2 activate gen-ui.
- `boot-config.test.ts` STEP 8:
  - Its `enabledPlugins` assertion stays `["cli-plugin"]`, because defaults live in the loader, not in the resolved boot config.
  - A new assertion on the default layer is needed.
- `env-indexed-plugin-boot.test.ts`: unchanged.
- `genui-plugin-inactive.test.ts` needs `applyDefaults: false` wired from explicit `[]`. That is the plumbing above; the test keeps its assertion.
- Loader unit tests for activation order and the precedence of disabled over the default layer.
- Frontend: any view that renders `PluginStatus` may show the new field.

**Scenarios:**
- (a) Fresh `.env.local` from the template: on, from the default layer. The env allowlist is irrelevant to it.
- (b) No env file: on.
- (c) `PLUGINS__ENABLED__0=<other>`: on, plus `<other>`. The allowlist and the defaults never share storage, so no override can erase them by accident.
- (d) `PLUGINS__DISABLED__0=@decaf-ts/harness-genui`: off. Disabled wins over both layers. The status shows it disabled by configuration.
- (e) Not built or installed: not discovered, so no status row and no boot failure.
  - Optional: one info log line naming the missing default. Unlike P1 and P2, `harness config` then reports the truth.
- (f) explicit `enabledPlugins: []`: off, through `applyDefaults: false`. A strict allowlist is available to embedders and tests.

**Pros:**
- Removes the "seeded default erased by indexed env" class instead of working around it.
- Explains itself at runtime through `enabledBy`.
- Future first-party defaults need one list entry.
- Gives a clean strict mode for tests.

**Cons:**
- Most files touched, and changes a public status shape.
- An extra flag on the boot options.
- More review surface for a one-plugin requirement.
- The trusted-list constraint must be enforced, or the change becomes an allowlist bypass.

**Risk:** medium. There are contract changes across the loader, the API status, and the CLI. There is a security-sensitive design point: defaults must never come from plugin manifests.
