---
author: claude/neutron
session: ae35863d-212a-470d-a6e6-3df10b7c314d
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: install the Gen UI engines when the plugin is turned on

The owner's wish (2026-12-25): a user who turns Gen UI on receives its rendering engines
(Mermaid, Three.js, MapLibre) for that installation. They must not be shipped in the package of
the application.

## What is missing today

The Gen UI renderer loads each engine lazily as a script global from `GET /genui/assets/:file`
(`mermaid.js`, `three.js`, `maplibre.js`) through `GenuiAssetLoaderService`. The assets come
from `plugins/gen-ui/scripts/build-assets.mjs`, which copies the engine packages installed in
the repository into `plugins/gen-ui/dist/assets`; an engine whose package is absent is skipped
and its route answers 404. Declaring `three` and `maplibre-gl` as root devDependencies
(2026-12-25, commit with subject `DECAF-895 build(gen-ui): ...`) only helps development
checkouts: the published application package still carries no engine, and a user turning the
plugin on gets the 404s.

Until this ticket is done, what draws:

- `mermaid`: the renderer shows the localized failure and falls back to the diagram source.
- `map`: without a `styleUrl` (or when the engine fails) the component draws the offline
  schematic SVG, with no network request; a live map stays unavailable.
- `scene3d`: the renderer shows the localized `scene3d.failed` paragraph and no canvas.
- The asset route stays 404 for every absent engine; nothing crashes.

## Suggested starting point

Use the Files plugin extras as the model: `plugins/files/src/shared/extras.ts` is a fixed list
(door 7) where every entry pins the package version, the exact archive URL, its SHA-512
integrity and the only files kept from the archive; `FilesExtrasService`
(`plugins/files/src/backend/services/FilesExtrasService.ts`) downloads one at a time into
`<harness home>/externals/files/<id>/<version>/`, verifies the archive hash while receiving it,
writes the kept files to a sibling folder renamed when complete, records `INSTALLED.json` with
per-file SHA-256 hashes, checks them on every serve and on `state`, and exposes list/install/
cancel/remove routes plus the settings UI. `plugins/gen-ui/src/ui/services/genui-asset-loader.service.ts`
already has the `GENUI_ENGINE_SOURCE` token modeled after that flow (the installed `mermaid`
extra can answer the script URL; `blob:` URLs are revoked after load).

Note before starting: `plugins/gen-ui/scripts/build-assets.mjs` copies `three/build/three.min.js`,
which `three@0.170.0` no longer ships (the UMD file was removed after `0.160.0`; `0.170.0` has
`build/three.module.min.js` and `build/three.cjs`), so installing it alone makes the build skip
`three.js`. The resolution must either pin a `three` version with the classic global build or
produce the global bundle the script loader expects. Root `devDependencies` now pin `three` to
`0.160.0`, the last version with `build/three.min.js`.

The Gen UI plugin needs an equivalent fixed list for `three@0.160.0` and `maplibre-gl@4.7.1`
(and Mermaid if it is not kept delegated to the Files extras), with the same pinned SHA-512,
kept-file whitelist, integrity marker and no-script archive handling; install on the plugin's
settings page or automatically when the plugin is turned on, under the harness home, and answer
`GENUI_ENGINE_SOURCE` (or serve the files from the Gen UI asset route) so the existing loader
fetches them. MapLibre's control CSS is currently the consumer's call; decide whether the
installed extra ships it too.

Related: `plugins/gen-ui/README.md` ("Lazy engine bundles"), `plugins/gen-ui/AGENTS.md`
(Security invariants), `PARITY.md` entries for the Gen UI asset route and the Files extras.

The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session
the orchestrator's closing commit does it, after the reviewer approves.
