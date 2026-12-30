# Lane `commands`: report

Custom commands are markdown files in `<harness home>/commands` and
`<workspace>/.harness/commands`, managed in Settings > Commands and run with `/name args`.

## First delivery

Command file rules, store and importer, `/custom-commands` routes, the settings screen, the send of
the expanded prompt, client commands and `/context`. Its storage
and one-winner-per-name rule are replaced by the fix round.

## Fix round

New: the model `CustomCommandRecord` (`src/server/models`). No new component.

Changed: `CustomCommandService` is the core `@service("harness-custom-commands")`; the store class
is gone and its file helpers are `src/core/commands/commandFiles.ts`; custom commands are no longer
contributions, the command dispatcher lists and runs them per conversation.

Rule breaks fixed: state outside the persistence (`.state.json`, now not read at all); no `logCtx`
or trailing arguments; own empty state, badge and delete
confirmation; no bounds on the created content or on reads.

No migration: no released version stored anything to keep.

### Proof

```
jest (custom-command-service, command-dispatcher-service, core/commands, shared/commands)
Test Suites: 5 passed, 5 total
Tests:       40 passed, 40 total

jest integration (session-commands, task-routing-commands)
Test Suites: 2 passed, 2 total
Tests:       22 passed, 22 total

vitest (slash commands, command menu, workspace chat)
      Tests  76 passed (76)
vitest (commands settings)
      Tests  6 passed (6)

delete dialog, before the fix:  Tests  1 failed | 5 passed (6)
after:                          Tests  6 passed (6)

bad files, before the fix:
    EACCES: permission denied, open '.../home/commands/locked.md'
    Tests:       1 failed, 5 skipped, 6 total
```

One live walk on a copy of the branch (mock model, own ports, own home), with light, dark and
390 px pictures kept outside the repository: rows with edit only on the created command, delete
through the library dialog, import without a target choice, `/hel` listing the Project and the
Global command with badges, the chosen Global one sent as `global:hello`, no horizontal overflow.

### Not proven

- Seen once in the walk: text typed at once after clicking a menu row that takes an argument did not
  stay, and that Enter sent nothing. The next send carried the chosen id. Not diagnosed; the claim
  step itself was not changed. Checked: the claim clears the draft synchronously (no timer in the
  composer or in the button click), and the spec that types right after the click, before any
  render, passes.
- A typed `/name` running the project command was not seen live (unit tests only).

### Findings outside this lane

- `DcfHarnessModalComponent` sits above the library confirmation dialog, so `presentModalConfirm`
  cannot be used while that modal is open. Worked around here by closing the form first. Filed as a
  `BUG-22-12-2026-*` artifact ("harness modal covers the library confirm dialog").

### Decisions

- `DECISION FLAGGED FOR REVIEW: the record model is in src/server/models with @expose("never") vs src/core - the server service is its only owner.`
- `DECISION FLAGGED FOR REVIEW: the importer takes a logger from the service vs logCtx inside it - it is two plain functions, not a service.`
- `DECISION FLAGGED FOR REVIEW: a command whose name a contributed command holds is hidden from the menu and reported on its settings row vs listing both.`
- `DECISION FLAGGED FOR REVIEW: the web chat expands a command and sends the prompt as a normal message vs server-side dispatch.`
- `DECISION FLAGGED FOR REVIEW: diagnostics are returned by the API and not shown on the screen, as before.`

## Review round 2

- A record whose file is gone is dropped on any read, so a later file at that path is a `file`.
  Update and delete refuse (`changedOnDisk`) a created command that changed since it was last
  written or listed; a listing accepts the new content and the command stays `created`.
- A project file whose real path leaves its workspace is skipped (`outsideWorkspace`) in list, menu
  and run.
- A command line empties the composer when it is taken and lines run one after another; a failure
  gives the line back when the composer is still empty.
- A typed line starting with the chosen command replaces the chip.
- An import replaces only a target that a record says is an import.
- `projects()` takes trailing arguments and calls `logCtx`.
- The transport spec provides the workspace the catalogue reads (`BUG-22-12-2026-38`).
- A later commit of another lane dropped the new message from `en.json` and `pt.json`; a later commit
  puts it back.

Seen failing first: the two new service cases (`Tests: 2 failed, 4 passed`) and the chat case
(`expected '/review one' to be ''`). After: jest 42 of 42, vitest chat and transport 48 of 48.
The chat spec ran on a copy of the last commit plus these files, as the working tree did not
compile with other work in progress. No browser walk in this round.

No server was started.

## Documented symbols

`CustomCommandRecord`, `CustomCommandService` and its public methods, `readCommandFile`,
`assertInsideWorkspace`, `originOfPath`, `walkCommandDir`, `writeAtomic`, `scanCommandImports`,
`importCommands`, `CommandImportRequest`, `CommandImportLog`, the custom command wire types,
`ContributionRegistry.touch`, `CommandDispatcherService.list`, `CustomCommandsController`,
`CustomCommandsClient`, `DcfHarnessCommandsSettingsComponent`, `buildCommandMenuRows`.

## Tokens

implementer: not available
