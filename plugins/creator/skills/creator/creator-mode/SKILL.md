---
name: creator-mode
description: Turn a natural-language request into a decaf harness plugin, install it, turn it on and verify it. Use for creator-mode work that goes from request to a running plugin, and to know what such a plugin can and cannot do where it is written.
---

# Creator mode

## First: where is the plugin written?

| Place | Server | Tool | Settings | Screen |
|:--|:--|:--|:--|:--|
| `plugins/<id>` of the harness repository | yes | yes | page and routes | yes, after the application is rebuilt |
| Scaffolded by the creator console | yes | yes | listed by the server catalogue, routes work | **no** |

Any other folder outside the repository: `harness_plugins install` links no harness package, so a plugin that imports
one (`@decaf-ts/*`, Nest, `reflect-metadata`) fails on enable.

Every plugin's normal contributions are mirrored into an inferred dcp-1 control surface when the `control` plugin is
enabled. When creating or changing a plugin, consider and declare its control surface in `decaf.plugin.control` (forms,
actions, allowlisted commands/tools/skills, risk/tier/approval, navigation metadata); unclassified mutations stay closed.

Screens are compiled with the application, from `plugins/<id>/src/ui/plugin.ts`. Loading a screen at run time does not
exist. **Outside the repository, say it in the answer: no screen and no settings page.** Never claim a visible change.

## In the repository

Copy `plugins/dummy` (the smallest complete plugin) and follow the repository skills `harness-plugin` and
`harness-settings` (`workdocs/ai/skills/`). Remove `decaf.plugin.reference`. `harness-plugin-publish` covers build and
enable.

## Through the creator console

| Step | Do |
|:--|:--|
| 1. Look | `harness_inspect`, `harness_plugins` `{ "action": "list" }` |
| 2. Create | `harness_improve` `{ "action": "create", "prompt": "...", "target": "harness-notes" }` |
| 3. Plan | `{ "action": "plan", "id": "<id>", "parts": { "settings": true, "tool": true } }`; read `plan.summary` to the user |
| 4. Build | `{ "action": "build", "id": "<id>" }`, then `preview` / `diff` |
| 5. Approve, apply | A human, on the console (`POST /creator/requests/:id/approve` and `/apply`). Never do it yourself |
| 6. Enable | `harness_plugins` `{ "action": "enable", "target": "harness-notes" }` (asks approval) |
| 7. Verify | call `GET /<id>/ping`; check the tool and the `settings` of `GET /plugins/ui-contributions` |

The id, class, table and service keys come from the whole package name (`@acme/harness-git` gives `acme-harness-git`);
plan refuses one already in use.

Parts left out are read from the prompt: settings come unless refused; a screen and a tool only when named. A scaffold
has `GET /<id>/ping`, and with settings `GET`/`PUT /<id>/settings`. The console writes no screen, even when asked: say so.

`files` and local `source` proposals are not scaffolds: their scripts run in the confined build, which does not see the
harness packages, and they get no link to them, so outside the repository only self-contained JavaScript loads. A
plugin that needs more is changed in the repository. The console policy refuses
proposals that import `@decaf-ts/harness`, `@decaf-ts/harness/...` or `harness-core`: a screen or a model provider goes
in the repository instead.

`harness_plugins update` of a console scaffold fails (its source is gone) and restores it; the creator links it again
while it is on. Change it through the console. One that was off may need turning on again after the next restart.

Stop at the first failing step and report the command and the error. Never put a secret in a prompt, model or manifest.
