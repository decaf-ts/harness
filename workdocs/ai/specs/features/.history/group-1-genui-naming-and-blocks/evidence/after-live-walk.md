# AFTER — live walk (implementer, 2026-12-21)

Worktree `.claude/worktrees/genui`, branch `task/genui-2f58d598`, head `aa62a6c` (walk ran on the
same code plus the row-hover template commit). API `127.0.0.1:3987`, web `127.0.0.1:4210`, isolated
`PERSISTENCE__ROOT` and `HARNESS__HOME` under the job scratch directory (`/home/demerson/.claude/jobs/a05f7941/tmp/genui-walk`,
removed with the job session scratch), real `custom` provider / model `pdm` loaded from the main
checkout `.env.local` through a temporary `.env.genui-walk` symlink (removed), key never printed or
written. `src/frontend/node_modules -> ../../node_modules` symlink created for the run and removed;
`src/frontend/src/environments/environment.ts` restored from `HEAD`. Servers stopped with the
session teardown (ports 3987/4210 free afterwards).

## C23 — real-model table turn

Prompt: "Reply with a small table UI inside a decaf-ui fenced block: a table comparing two options
in two columns with two rows. Use the decaf-ui fence and validate it first. Do not ask questions."

Session `agent-chat-1797838747604-1`; durable events (25) recorded `turn/start` with
`{"provider":"custom","model":"pdm"}`, `tool/call` name `skill` (`genui`), `tool/call` name
`validate_decaf_ui`, and an `assistant/message` text content with:

```
```decaf-ui
{"items":[{"type":"table","columns":["Option A","Option B"],"rows":[["Lightweight, fewer dependencies","Feature-rich, larger footprint"],["Fast setup","More configuration"]],"wrap":true}]}
```
```

No `dsh-ui` fence and no `validate_dsh_ui` tool call in the turn. The browser rendered the table
(`aria` table "Generated interface", column headers "Option A"/"Option B", body rows present), not
a raw code block.

Screenshots: `after-table-light-wide.png`, `after-table-hover-dark-wide.png`.

## C29 — table row hover in both palettes

Measured with a real pointer hover on the first body row and a cell, then pointer moved away
(`getComputedStyle(...).backgroundColor`):

| Palette | Target | Hover | Rest |
| --- | --- | --- | --- |
| light (`dcf-palette-dark` absent) | `tr` | `oklch(0.985 0.002 247.839)` | `rgba(0, 0, 0, 0)` |
| light | `td` | `oklch(0.985 0.002 247.839)` | `rgba(0, 0, 0, 0)` |
| dark (`dcf-palette-dark` on `html`) | `tr` | `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)` | `rgba(0, 0, 0, 0)` |
| dark | `td` | `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)` | `rgba(0, 0, 0, 0)` |

Row class on hover: `hover:bg-gray-50 dark:hover:bg-white/5`; cell class carries
`hover:bg-gray-50 dark:hover:bg-white/5` from `TABLE_CELL_BASE`. No hex/rgb literal added.

## C28 — two-fence identity and reload (partial: restore not proven)

Prompt asked for two separate `decaf-ui` fences in one text part: block 1 a text input with
`id: "first"` / label `First`, block 2 a text input with `id: "second"` / label `Second` plus a
button `Confirm second` with action `confirm_second`. Session `283cf4a8-6913-4403-8120-31d53aa37e76`.

Live rendered DOM before reload:

```
[[data-genui-block]] = ["text:4","text:4"]
[[data-genui-spec]]  = ["text:4:inline:0","text:4:inline:1"]
```

Typed `alpha` in `First` and `beta` in `Second`; localStorage showed distinct keys and values:

```
decaf.genui.state:283cf4a8-6913-4403-8120-31d53aa37e76:text:4:text:4:inline:0
  {"fields":{"first":"alpha"},"numericValues":{"first":"alpha"},...}
decaf.genui.state:283cf4a8-6913-4403-8120-31d53aa37e76:text:4:text:4:inline:1
  {"fields":{"second":"beta"},"numericValues":{"second":"beta"},...}
```

Reload of `?sessionId=283cf4a8-6913-4403-8120-31d53aa37e76`: both blocks rendered with replay part
id `text:1` (`data-genui-spec` `text:1:inline:0` and `text:1:inline:1`) and both inputs were empty
while the `text:4` storage entries remained untouched. Root cause is outside this spec's files:
`AgentChatService.projectParts` keys text parts by array index (`id: \`text:${index}\``,
`src/ui/agent/services/AgentChatService.ts:399`); the live assistant parts array placed the text
part at index 4, the replayed one at index 1, so `DcfChatMessageComponent.genuiContext`'s
`blockId: part.id` differs live vs replay. Single-fence parts show the same pre-existing drift
(observed table session keys `text:6` live and `text:1` after reload). Action relay body after
reload was therefore not verified and the entry was not triggered.

## C24 — legacy dsh-ui fence (not walked)

Not proven live: the boot used the RAM session adapter and the job scratch directory was removed
when the session ended, so the session store could not be seeded with a legacy `dsh-ui` assistant
message and the server was no longer running. The legacy alias paths are proven by Jest instead:
`C1`, `C4`, `C5`, `C6`, `C8`, `C13` (and the paused spec cases added for the legacy fence).

## Permission prompt

The cleanup command that was waiting for approval and was denied by the automated check was
`git show HEAD:src/frontend/src/environments/environment.ts > src/frontend/src/environments/environment.ts && rm -f .env.genui-walk src/frontend/node_modules && rm -rf .playwright-mcp && ...`
(blocked because of `rm -rf`). Environment restore and symlink removal were then run separately;
`.playwright-mcp/` (gitignored) was left in place.
