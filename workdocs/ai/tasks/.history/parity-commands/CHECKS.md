# Checks, lane `commands`

Paths are of this repository.

| id | Behaviour | ours | Proof |
| --- | --- | --- | --- |
| C1 | Name rule: up to 64, `_` allowed; `:`, spaces, `/` map to `-` | `src/shared/commands/parse-command.ts` | jest `custom-command-rules` |
| C2 | Frontmatter parse/serialize, description falls back to first body line, unknown keys kept | `src/shared/commands/custom/frontmatter.ts` | jest `custom-command-rules` |
| C3 | One winner per name: built-in > project > global; losers carry `shadowedBy`; disabled removed before the contest | `src/shared/commands/custom/resolve.ts` | jest `custom-command-rules` |
| C4 | Expansion: shell blocks become a Bash note, `$ARGUMENTS`/`$1` quote-aware, `User arguments:`, `skills` header | `src/shared/commands/custom/expand.ts` | jest `custom-command-rules` |
| C5 | Files in the global and project folders; depth 12, 100 kB cap, symlinked inner dirs not followed, diagnostics | `src/core/commands/CustomCommandStore.ts` (`~/.decaf-harness/commands`, `<ws>/.harness/commands`) | jest `custom-command-store` |
| C6 | Create (name taken, invalid, empty prompt), get, update keeps extra frontmatter, delete, toggle (state file) | same store | jest `custom-command-store` |
| C7 | Path guard: only files inside the command folders; symlinks read-only | same store | jest `custom-command-store` |
| C8 | Winners are registered as commands and refreshed after boot and every change; `/name` appears in the menu | `src/server/services/CustomCommandService.ts` | jest `custom-command-service`, live run |
| C9 | Running `/name args` sends exactly one user message with the expanded prompt | service `expand` + handler; `harness-workspace-chat.component.ts` | jest, vitest, live run |
| C10 | A project command is refused outside its workspace | service `expand` | jest `custom-command-service` |
| C11 | Import scan of Claude Code, Codex, OpenCode folders; skip reasons; realpath dedupe | `src/core/commands/CustomCommandImporter.ts` | jest `custom-command-importer` |
| C12 | Import run: copy (default) or symlink; `imported-from`; never overwrites a hand-made file; source must be inside a harness folder | same importer | jest `custom-command-importer` |
| C13 | Settings > Commands entry; scope selector (User / Projects); total count; search; `Installed n` | `src/ui/harness/settings/harness-commands-settings` | vitest, screenshots |
| C14 | Row: `/name`, argument hint, description, registration error, origin badge, switch or `Overridden by`, edit button, dimmed loser | same component | vitest, screenshots |
| C15 | Loading, error with Retry, empty with hint | same component | vitest, screenshots |
| C16 | New/edit modal: name (fixed on edit), scope (fixed on edit), description, argument hint, prompt, inline errors, read-only note, Save/Cancel/Delete with confirmation | same component | vitest, live run |
| C17 | Import dialog: target, rescan, select all with `n/m`, collapsible harness groups with count and `Not installed`, skip reason, Copy/Symlink, `Import to <scope>`, result line, failures | same component | vitest, screenshots |
| C18 | Refresh button | same component | vitest |
| C19 | A plugin adds a client command with a popup: searchable options, active row, errors shown in the popup | `src/ui/agent/services/harness-client-commands.ts` | vitest |
| C20 | A client action command consumes the token and runs a callback; `/context` is one | same registry; `/context` in the workspace chat | vitest |
| C21 | A client command whose name collides with a host command is logged as an error and dropped, never shadows | same registry | vitest |

C3, C5 to C7, C9, C10, C12, C16 and C19 are replaced by the fix round below.

## Fix round

| id | Behaviour | Proof |
| --- | --- | --- |
| F1 | A command is a file; a decaf model (`CustomCommandRecord`) keeps id, origin, path, hash and switch, only for created, imported or switched files | jest `custom-command-service` (fs adapter); live walk |
| F2 | The global and the project command of one name are both usable, each with its badge; the chosen one keeps its id; typed by hand, the project one runs | jest `custom-command-service`, `command-dispatcher-service`; vitest menu and chat; live walk (menu, chosen Global) |
| F3 | A conversation lists the global commands and those of its own workspace only | jest `custom-command-service` |
| F4 | A switch on every command; edit and delete only for created ones, refused by the API otherwise; other files are never written | jest `custom-command-service`; vitest settings; live walk |
| F5 | An unreadable, oversized or non-regular file is skipped; a failed create leaves nothing; a linked `.harness` leading outside the workspace is refused | jest `custom-command-files`, `custom-command-service`; live API calls |
| F6 | Imports go to the user folder only; a re-import overwrites an earlier import, never another file | jest `custom-command-files`; live API calls |
| F7 | Delete asks in the library dialog, with the form closed behind it | vitest settings (seen failing); live walk |
| F8 | A removed file takes its record; a created command changed on disk is not overwritten or deleted until listed again | jest `custom-command-service` (seen failing) |
| F9 | A project link leaving its workspace is never read | jest `custom-command-service` (seen failing) |
| F10 | A command in flight keeps what is typed and runs the next Enter after it | vitest workspace chat (seen failing) |
