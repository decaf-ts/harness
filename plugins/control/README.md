# @decaf-ts/harness-control

First-grade, OpenSky-independent control plugin for the decaf harness (`dcp-1`).

## Manifest

- plugin id: `control`
- capabilities: `services`, `controllers`, `tools`, `commands`, `events`
- protocol routes (host-relative): `/control/v1/describe`, `/control/v1/query`,
  `/control/v1/execute`, `/control/v1/batch`, `/control/v1/subscriptions`,
  `/control/v1/subscriptions/:id/events`,
  `/control/v1/wait`, `/control/v1/jobs`, `/control/v1/voice/resolve`
- no dependency on `opensky`; the optional `@decaf-ts/harness-opensky` plugin
  declares `dependsOn: { "control": "^1.0.1-0" }` and contributes only the `desktop`
  surface.

## Automatic contribution-backed surfaces

When the control plugin is enabled, every enabled plugin's normal contribution
registrations are mirrored into an inferred dcp-1 surface (id derived from the
plugin id, or `decaf.plugin.control.surface`). Each surface exposes a read-only
`<surface>.catalogue` plus `panels/pages/flows/routes/controllers/commands/tools/skills/services/models/events/settings.list`,
`forms.list`/`actions.list`, navigation (`panel.open`, `panel.focus`,
`route.goto`), form fill/submit through the live host UI bridge, and generic
command/tool/skill/action invocation paths that reuse the existing dispatcher,
tool registry, skill registry and command registry under control policy,
approval and audit. It also emits `catalog.changed` on `plugin.catalog` changes.
Mutations are fail-closed by default (`risk: guarded`, `tier: admin`,
`requiresApproval: true`) and invocable items must be allowlisted by plugin
`control` metadata (`package.json#decaf.plugin.control`, a `control`
contribution, or a `control` surface entry). Explicit
`ctx.control.registerSurface(...)` surfaces are preserved and merged with the
inferred entries on the same surface id. Harness-core built-in bundle
registrations are recorded under the `harness` owner. No OpenSky dependency is
introduced.

## Controller-route parity (harness core and plugin controllers)

The control plugin also derives control operations from the live Nest controller
routes of the harness core and of enabled plugins, so user-manipulable CRUD and
actions need no hand-written provider:

- **Harness core domains:** `project.*`, `workspace.*`, `files.*`,
  `session.*`, `credential.*`, `settings.*`, `skill.*`, `plugin.*`,
  `attachment.*`, `board.*`, `eval.*`, `integration.*`, `scoping.*`,
  `hierarchy.*`, `runner.*`, `job.*`, `branding.*`, `harness-home.*`,
  `command.*`, `task.*`, `workflow.*`, `agent.*`, `budget.*`, `ai.*`,
  `inbox.*`, `approval.*` and `usage.*` are grouped into inferred `harness`
  surfaces merged over the built-in ones (built-in ops win name collisions).
- **Plugin controllers:** every registered plugin controller route becomes
  `<plugin>.<handler>` on the plugin's inferred surface (for example
  `providers.create`, `terminal.pty-open`, `git.status`, `hooks.list`).
- **Naming and arguments:** the handler name in kebab-case is the op segment
  (with CRUD aliases such as `session.detail`, `session.patch`,
  `session.delete`, `session.cancel`, `agent.create`). Path params are required
  string fields; every route accepts an optional `query` object and mutating
  routes accept an optional `body` object.
- **Risk defaults:** `GET`/`HEAD` routes are `risk: read`, `tier: read`;
  mutations default fail-closed to `risk: guarded`, `tier: admin`,
  `requiresApproval: true`. Policy still narrows/expands by allow/deny rules.
- **Authorization:** controller routes are invoked in-process through
  `harness-controller-routes`, which runs the real Nest route gates and auth
  policy and forwards the caller's `authorization`, desktop-secret and
  approval-token/PIN headers from the control request. Tool/command callers
  carry no HTTP headers and therefore fail closed for routes that require them.
- **Hard exclusions:** approval answers and human-only operations (interactions
  answer/cancel, approval respond/session, terminal interaction answers,
  creator approve/apply/rollback/unlock/lock, remote device decide/pin/tunnel
  token, approval PIN set/check, session auto-resume decide) are never exposed.
- **Protected settings:** writes to settings/config routes reject protected
  security, approval, auth, policy, tenant/RLS and secret keys; provider
  write-only `apiKey`/credential-reference fields are accepted but never
  returned. The control plugin's own config/catalog cannot be changed through
  control.
- **Secrets:** credential route results omit value-like keys (`secretValue`,
  `value`, `secret`, `plaintext`, `apiKey`); bindings return only `secretRef`
  metadata.

## Policy configuration

The policy is owned by the control plugin and evaluated server-side for every
channel (`tool`, `command`, `voice`). It follows the harness `HARNESS__...`
environment/settings conventions:

1. Built-in default policy (`createDefaultPolicy` from
   `@decaf-ts/integrations/control`): allow `tier:read` + `tier:app`, deny
   `risk:admin`, `settings.security.*`, `settings.approval.*`,
   `creator.approve`, `creator.apply`, `creator.rollback`, `workflow.publish`,
   `os.*`, `desktop.input.*`; voice channel restricted to
   `usage.cost.summary`, `inbox.list`, `session.create`, `session.focus`,
   `settings.set`, `workspace.list`.
2. `$HARNESS__HOME/control/policy.json` (or the resolved harness home), when it
   exists.
3. `HARNESS__CONTROL__POLICY` — absolute path to a JSON policy document.
4. `HARNESS__CONTROL__POLICY_JSON` — inline JSON policy document.
5. Plugin config (`decaf.plugin.config` / `POST /plugins/:id/config`) object
   field `policy` or string field `policyPath`.

Later sources replace the earlier one atomically. Every replacement bumps
`policyRev` (explicit `policyRev` in the document, otherwise `pv_<n+1>`),
invalidates derived caches and command projections, and is audited. There is no
control route that writes policy.

## Commands and voice

- Generic: `/control <surface> <op> [json]`
- Curated (registered only when the op is allowed for the `command` channel):
  `/costs [project] [from to]`, `/pending [questions]`, `/new [workspace]`,
  `/setting <key> <value>`
- Voice: `POST /control/v1/voice/resolve` with `{ utterance }` returns
  `{ surface, op, args }` or `null`; only ops allowed on the `voice` channel are
  matched. Dictation never auto-sends.

## Audit

Every allow/deny/call decision is recorded with principal, channel, policyRev,
op, target, decision and reason; secrets/tokens are never recorded. Records are
kept in memory and appended as JSON lines to
`$HARNESS__HOME/control/audit.jsonl` when the harness home is available.
