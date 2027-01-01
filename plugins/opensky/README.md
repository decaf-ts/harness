# @decaf-ts/harness-opensky

OpenSky desktop and OS control surface provider for the decaf harness. The plugin depends on the
`control` plugin (`decaf.plugin.dependsOn: { "control": "^1.0.1-0" }`) and contributes only the `desktop`
control surface; the control plugin owns the `dcp-1` routes, policy, approvals and surface registry.

## Manifest

- plugin id: `opensky`
- capability: `control`
- entry: `./dist/index.js`
- exports: root (shared + backend), `./shared`, `./backend`

## What it provides

- Desktop control operations through the control surface: window listing/focus/switch/open, app
  launch, screen observation with OCR, synthetic input batches, control maps, media capture, local
  transcription, diagnostics and provider descriptors.
- Native platform drivers for Linux (X11/Wayland helpers), macOS (`osascript`) and Windows
  (PowerShell), with an optional `@decaf-ts/for-os/desktop` bridge.
- Shared, framework-free OpenSky ported logic: commands, shortcuts, languages/phrases, controls,
  risk and workflow validation, session and approval stores, providers, diagnostics and browser
  helpers.
- Backend gates, desktop approval guards, surface registration and the `openSkyBundle` bundle.

The desktop commands inherit the host command environment builder from
`ctx.commandEnvironment.childEnvironment`; provider secrets are excluded from child environments.

## Develop

```bash
npm --prefix plugins/opensky run build
npx vitest run plugins/opensky/tests
npm --prefix plugins/opensky run lint
```

## Provenance

Portions of `src/shared/` are ported from OpenSky under the MIT License; see
[`OPEN_SKY_NOTICE.md`](./OPEN_SKY_NOTICE.md).
