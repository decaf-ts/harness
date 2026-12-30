# Saving a settings page

## Saved on each change

| Page | Saves | How |
|:--|:--|:--|
| Model of a plugin (`settings`) | on each change | no Update button: a switch or select at once, text and numbers when the field is left or on Enter; the page calls `saveSettings`, reads the values again and shows a toast |
| Layout | on each change | each change is a patch sent through `DcfHarnessSettingsSaveQueueService` (`@decaf-ts/harness-core/ui`): one request at a time per key, the newest values last. Never a second queue |

A plugin declares nothing: the registry sets `autosave` on every model section. A window that creates or edits one record keeps its Save and Cancel.

```ts
queue.push("memory", values, (next) => api.save(next));
```

## A failed save

- The base `saveSettings` rejects with the text of the server and its status.
- The page keeps what was typed, shows a toast, and puts the message under the field it names; otherwise under the form. Name the field in the message of the server.
- A request is given up after 30 seconds (`SETTINGS_REQUEST_LIMIT_MS`).
- A layout shows its own failure per record (`ProviderSaveState`).

## Numbers

The form gives text for every input; the server takes numbers as numbers. Convert in the plugin, by overriding `saveSettings`. The smallest is `plugins/dummy/src/ui/plugin.ts`. From `plugins/terminal/src/ui/plugin.ts`, which also sends only what differs from what it loaded:

```ts
override async saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
  this.loaded = await super.saveSettings(api, { ...terminalSettingsFromValues(values, this.loaded) });
  return this.formValues(this.loaded);
}
```

The conversion (`terminalSettingsFromValues`, `plugins/terminal/src/ui/transport/terminal-pty.client.ts`) leaves a blank number out, keeps zero and sends the default font as an empty text, which `formValues` turns back into the default entry of the select.

A cleared select gives `null`, which the server refuses: `this.withDefaults(values, { field: default })` of `HarnessPlugin` puts the default back before the save (`plugins/gen-ui/src/ui/plugin.ts`).

## What the server does

- `GET`/`PUT /<id>/settings` in the controller of the plugin; a service, never the controller, reads and writes the row (`TerminalSettingsService`: `get` creates the row when there is none).
- The routes stop when the plugin is turned off, unless the bundle has `registerAlways`: register the settings model and the settings
  controller there with `{ always: true }`, and only those (`plugins/dummy/src/backend/bundle.ts`). `defineBundle` keeps only `register`, so
  `registerAlways` is added beside it. A server that starts with the plugin off never runs it: the route is not there until the plugin is on.
- Validate every field of a patch: unknown names, types, ranges and paths. A refusal is a `BaseError` with status 400. The screen is not a trust boundary.
- The service saves the row through `ModelService`: skill `harness-plugin`, `references/persistence.md`.

## A field added later

Rows already stored do not have it, and the adapter does not apply constructor defaults to what it reads: fill it where the row is read. A field that becomes required needs a test that a row stored without it still loads and saves.

## Prove it

Save, restart the server, open the page again.
