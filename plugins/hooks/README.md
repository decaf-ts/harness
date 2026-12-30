# @decaf-ts/harness-hooks

Claude Code and Codex command hooks for the decaf harness. Enable the plugin and
manage hooks in **Settings > Hooks**: create, edit, switch per hook, and import
(switched off) what Claude Code and Codex keep. User hooks and project trust
are records in the harness persistence, project hooks stay in
`<workspace>/.harness/settings[.local].json`, and configured hook files stay
supported. The settings are kept there too (`harness_hooks_settings`, one row):
they are saved through `POST /hooks/settings`, apply without a restart, and the
plugin configuration is only the initial value while no row exists. The plugin
runs `type: "command"` hooks at the session start,
prompt-submit, pre/post-tool, stop and subagent points.

## Events

| Event | Dialect | Moment |
|:--|:--|:--|
| `SessionStart` | both | session created (context reaches the next request) |
| `UserPromptSubmit` | both | prompt enters a turn; `block` / exit 2 ends the turn |
| `PreToolUse` | both | before a tool runs; `deny` / exit 2 stops it, `ask` opens approval |
| `PostToolUse` | both | after a tool ran; `block` / exit 2 appends feedback |
| `Stop` | both | turn about to end; `block` forces one more step (default cap 3) |
| `SubagentStart` / `SubagentStop` | `claude-code` | subagent child lifecycle |

## Matchers and tool names

Matchers accept the harness tool name and the Claude Code tool name, so a
`Bash` guard from an existing file matches `shell`, `bash_persistent`,
`job_create` and a `pty` `write`; `Write` matches `fs_write`; `Edit` matches
`fs_edit`, `str_replace` and every file of an `apply_patch`. A `pty` write
carries typed input that may arrive in pieces, so a `Bash` guard sees each
write with the `data` received so far.

## Input and output

A hook receives the event JSON on stdin and runs as `/bin/sh -c <command>` in
the session directory. Exit 2 blocks with stderr as the reason; exit 0 with JSON
stdout reads `decision`, `reason`, `continue`, `hookSpecificOutput` and
`additionalContext`. `updatedInput`, `systemMessage` and `continue: false` are
recorded only.

## Security

- The plugin is off by default; while it, or its master switch, is off no hook
  process is spawned.
- A managed hook runs only after a confirmed switch-on. `~/.claude/settings.json`
  and `~/.codex/hooks.json` are never run as sources, only imported.
- Project files must be trusted explicitly; trust is bound to the file sha256.
- A hook process gets the same environment as a command: every server variable
  except the harness internal names and the configured command environment
  filter, plus `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`, `HARNESS_SESSION_ID`
  and the configured `envPassthrough` names as explicit entries. The map is
  isolated: every withheld server name is an `undefined` tombstone, so the
  runner's `process.env` spread drops it.
- `/hooks/*` routes and the plugin config route answer 403 to non-local peers.

## Model tools and the local-user boundary

The manifest marks this plugin `localUserOnly: true`. The model-facing
`harness_plugins` tool refuses `enable`, `disable`, `install`, `update`,
`remove` and `update_config` for it with a 403 `PluginLocalOnlyError`, and
non-local peers get 403 from its settings/config routes.

Because the model may still have an unsandboxed shell as the same OS user, the
following stay open and are not closable by this plugin:

- direct file writes to the harness plugin config store, to the hook, trust and
  settings records under the persistence root (file adapter) and to user hook source
  files (including
  `~/.claude/...`);
- loopback HTTP calls from that shell to the plugin config, enable/disable and
  settings routes when the server has no `HARNESS__AUTH__TOKEN` configured,
  because the peer-address check cannot distinguish the model's shell from the
  owner's browser.

Set `HARNESS__AUTH__TOKEN` and run the model shell inside a sandbox to close
those paths.

## Develop

    npm run build
    npm run lint
