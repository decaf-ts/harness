# CHECKS: hooks lane (slices 4 and 5)


`be:` = `plugins/hooks/src/backend`, `sh:` = `plugins/hooks/src/shared`,
`ui:` = `plugins/hooks/src/ui/components/harness-hooks-settings`.
Status is filled in REPORT.md.

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| H1 | A later `deny` beats a hook's `ask`; the user is not asked | `src/core/tools/ToolRegistry.ts`, `be:services/HookBridgeService.ts` | unit test |
| H2 | Validation: event list, matcher regex, command 1..4096, timeout 1..600, dialect | `sh:store.ts` | unit test |
| H3 | User hooks store: create, update, delete, per-hook switch, duplicate and notFound codes; file 0600, atomic, serialized | `be:services/HookStore.ts` | unit test |
| H4 | Enabled user hooks run; switched-off ones do not | `be:services/HookBridgeService.ts` | integration test |
| H5 | Project hooks saved in `<workspace>/.harness/settings[.local].json`, unrelated keys kept, unparseable file never rewritten; `enabled: false` never runs; runs only after trust | `be:services/HookStore.ts`, `be:sources/load-sources.ts` | unit + integration |
| H6 | Creating or enabling needs `confirmed: true` on the server | `be:http/HooksController.ts` | integration test |
| H7 | Import candidates from Claude Code and Codex files (user and project), read-only; import is always switched off and re-reads the file | `be:sources/legacy-hooks.ts` | unit test |
| H8 | `~/.claude/settings.json` no longer runs as a whole, also with a saved configuration | `be:sources/load-sources.ts` | unit test |
| H9 | List returns projects, user or project rows, import candidates, per scope | `be:http/HooksController.ts` | integration test |
| S1 | Title, toolbar: scope menu (User, Projects with search), settings file select in project scope, "Hooks N" count, filter by event or command | `ui:` | spec |
| S2 | Heading "Your hooks N" / "Project hooks N" with refresh and New; loading, error with Retry, empty with hint | `ui:` | spec + screenshot |
| S3 | Row: command, "Event: X · Matcher: Y", origin and timeout, dialect badge, switch, edit, delete; off rows dimmed | `ui:` | spec + screenshot |
| S4 | New/edit dialog: event, matcher, command, timeout (digits only), runs with, saved-in on edit, enable switch; field errors before any confirmation | `ui:` | spec |
| S5 | Confirmation before enabling or importing: command, event, matcher, scope, acknowledge box; import says it stays off. Disable goes straight through | `ui:` | spec |
| S6 | Delete asks in a dialog showing the command | `ui:` | spec |
| S7 | Busy spinner per row, success message, error dialog with raw code and how to resolve; switch never flips on failure | `ui:` | spec |
| S8 | "Found in other tools": command, event, source file, tool badge, Import | `ui:` | spec + screenshot |
| S9 | Texts in en and pt, same keys | `src/frontend/src/assets/i18n/{en,pt}.json` | spec |

## Ours only, kept

- Project hooks run after sha256 trust . The notice becomes the trust state and action.
- Master switch, defaults and custom hook source files, moved to an "Advanced" group.
- Plugin-off state with "turn on" (the routes exist only while the plugin is on).

## Left out

- Protected hooks, plugin hooks and mods, row warnings, derived bridge files, `zh` texts.

## Fix round

| Id | Behaviour | Our file | Proof |
| --- | --- | --- | --- |
| F1 | The trust card lists every command the runner would run (handler type that is not a text, bare event map) | `be:services/HookStore.ts`, `sh:protocol/parse.ts` | unit test, seen failing on the old code; API and screen walk |
| F2 | User hooks and trust are `@table` models with `@expose("never")`; no JSON file is written for them | `be:models/`, `be:services/` | unit test on the RAM adapter; integration suite; records in the files adapter, kept across a restart |
| F3 | Switching a hook keeps its position, skips validation and keeps what the store does not know | `be:services/HookStore.ts` | unit test, seen failing on the old code; API and screen walk |
| F4 | Public methods of the three services take trailing arguments and call `logCtx` | `be:services/` | typecheck only; no test |
| F5 | A change through the screen to a trusted file keeps it trusted | `be:services/HookStore.ts` | existing unit test; screen walk (trust, switch, still trusted) |
