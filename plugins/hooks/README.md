# @decaf-ts/harness-hooks

Claude Code and Codex command hooks for the decaf harness. Enable the plugin and
configure hook files in **Settings > Hooks**; the files stay the source of truth
and the plugin runs their `type: "command"` hooks at the session start,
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

- Hooks are off by default and spawn no process while off.
- Project files must be trusted explicitly; trust is bound to the file sha256.
- A hook process gets a fixed environment allowlist: `PATH`, `HOME`, `USER`,
  `LANG`, `LC_ALL`, `TERM`, `TMPDIR`, `SHELL`, `CLAUDE_PROJECT_DIR`,
  `CLAUDE_PLUGIN_ROOT`, `HARNESS_SESSION_ID` plus configured `envPassthrough`
  names. `HARNESS__*`, `*_KEY`, `*_TOKEN`, `*_SECRET` and `*PASSWORD*` are
  refused even when listed.
- `/hooks/*` routes and the plugin config route answer 403 to non-local peers.

## Develop

    npm run build
    npm run lint
