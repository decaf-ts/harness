# Review: live walks at head (reviewer, 2026-12-21)

- Head: `77e32aa`, branch `task/genui-2f58d598`; base `cf7d325230df8f697295a87bbe5ed4c188410364`.
- Gates at head: `npm --workspace @decaf-ts/harness-genui run build` exit 0; `npx tsc -p
  tsconfig.json --noEmit` exit 0; frontend typecheck non-TS6059 errors = 0; scoped `eslint`
  exit 0 (no issues); `Run jest` line 20 suites / 184 tests passed (log `review-head-jest.log`).
- Boot: worktree dev app on free loopback ports with isolated `PERSISTENCE__ROOT` and
  `HARNESS__HOME` under the job scratch directory, `PERSISTENCE__ADAPTER=fs`, real `custom`
  provider / model `pdm` loaded through a temporary `--env` symlink (removed); key never printed
  or written. `src/frontend/node_modules -> ../../node_modules` symlink created then removed;
  `src/frontend/src/environments/environment.ts` restored from `HEAD`; servers stopped by process
  group.

## C23 — real-model table turn

Prompt: "Reply with a small table UI inside a decaf-ui fenced block: a table comparing two
options in two columns with two rows. Use the decaf-ui fence and validate it first. Do not ask
questions."

- Session `agent-chat-1797839431047-1`, 25 durable events; `turn/start` model
  `{"provider":"custom","model":"pdm"}`.
- `tool/call` `validate_decaf_ui` -> `tool/result` `isError: false`, content contains
  `status=valid`; no `validate_dsh_ui` call, no `dsh-ui` fence in any event.
- Final `assistant/message` text has a closed ```decaf-ui table fence (Option A/Option B;
  rows Fast/Cheap, Simple/Flexible). Browser rendered `table "Generated interface"` with
  column headers Option A/Option B and no raw code block.
- Screenshot: `review-head-table-light-wide.png`.

## C24 — legacy dsh-ui fence and validate_dsh_ui call

Seeded persisted session `legacy-dsh-ui-review-1` (fs store, attached to the workspace) with:
`user/message`; `assistant/message` carrying a `validate_dsh_ui` tool-call; durable `tool/call`
and `tool/result` named `validate_dsh_ui`; final `assistant/message` text with a closed
```dsh-ui fence whose body is a `callout` ("Legacy callout" / "Rendered from a legacy dsh-ui
fence").

- Opened `?sessionId=legacy-dsh-ui-review-1`: the browser rendered the GenUI component
  (`[data-genui-block="text:0"][data-genui-spec="text:0:inline"]`, `ngx-decaf-alert` callout
  with the title/content); no `<pre>` fallback and no raw fence text; the historical tool row
  shows `validate_dsh_ui`. Screenshot: `review-head-c24-legacy-callout.png`.
- Isolated boot of the built lib (`lib/esm`, RAM adapter, genui plugin enabled) executed a
  `validate_dsh_ui` call through `ToolRegistry`: `toolName: "validate_dsh_ui"`,
  `isError: false`, content `[genui-validation]` / `status=valid` / `rendered=1` /
  `next=emit_fence`. Output: `review-head-c24-toolregistry.txt`.

## C28 — two-fence identity, action relay and reload

Session `9ab73f70-532b-46a4-aa84-2145b82e6383`, real-model reply with two separate
`decaf-ui` fences in one assistant text part (text inputs `first`/`second` and a
`confirm_second` button).

- Live DOM: `data-genui-block` both `text:6`; `data-genui-spec` `text:6:inline:0` and
  `text:6:inline:1`. Typed `alpha` / `beta`; distinct localStorage entries:
  `decaf.genui.state:9ab73f70-532b-46a4-aa84-2145b82e6383:text:6:text:6:inline:0` ->
  `{"fields":{"first":"alpha"},...}` and `...:inline:1` -> `{"fields":{"second":"beta"},...}`.
- Clicking `Confirm second` posted `POST /genui/actions` (201) body:
  `{"sessionId":"9ab73f70-532b-46a4-aa84-2145b82e6383","name":"confirm_second","payload":{"label":"Confirm second"},"specId":"text:6:inline:1","blockId":"text:6"}`.
- Reload (`?sessionId=9ab73f70-532b-46a4-aa84-2145b82e6383`): replayed blocks are
  `text:0` / `text:0:inline:0` and `text:0:inline:1`; both inputs empty; the `text:6` storage
  entries remain untouched. Root cause and base proof are in
  `workdocs/ai/artifacts/BUG-21-12-2026-12-genui-block-state-does-not-restore-after.md`:
  `AgentChatService.projectParts` line 399 assigns `text:${index}` and is identical at base
  `cf7d325`; base `genuiContext` also used `part.id`; `AgentChatService.ts` and
  `harness-session-transcript.ts` are untouched by this diff. Pre-existing, not caused or newly
  reached by this change; filed as BUG-21-12-2026-12 instead of refusing.
- Single-fence identity: C23 live block `text:5` / `text:5:inline` with key
  `decaf.genui.state:agent-chat-1797839431047-1:text:5:text:5:inline` (base convention unchanged).
- Screenshot: `review-head-c28-before-reload.png`.

## C29 — table row hover, light and dark

Real pointer hover (`page.locator(...).hover()`), computed `background-color`:

| Palette | Target | Hover | Rest |
| --- | --- | --- | --- |
| light | hovered cell `td` | `oklch(0.985 0.002 247.839)` | `rgba(0, 0, 0, 0)` |
| light | row `tr` | `oklch(0.985 0.002 247.839)` | `rgba(0, 0, 0, 0)` |
| dark (`dcf-palette-dark` on `html`) | hovered cell `td` | `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)` | `rgba(0, 0, 0, 0)` |
| dark | row `tr` | `oklab(0.999994 0.0000455678 0.0000200868 / 0.05)` | `rgba(0, 0, 0, 0)` |

Hovering a row at its center lands on the second cell; measured the hovered cell and the row.
Row class `hover:bg-gray-50 dark:hover:bg-white/5`; cell class carries the same pair from
`TABLE_CELL_BASE`. Screenshot: `review-head-table-hover-dark-wide.png`.

## Panel publication and static checks

- `panel: true` publication is unaffected: `GenuiFenceComponent`'s panel effect still publishes
  by `context.sessionId` with the same fingerprint, and the template's panel branch is untouched;
  the paused fence spec panel cases only switched to the `decaf-ui` label.
- `tests/integration/server/saa-3804-background-flows.test.ts` FLOW-28 calls
  `validate_decaf_ui` for the valid spec and keeps one legacy `validate_dsh_ui` call for the
  invalid spec; `fixtures/p9v-plug-rows.ts` row `PLUG-gen-ui-49` expects `validate_decaf_ui`
  and `P9V_ROWS` stays 123 (`C12` Jest proof).
- Extra observation: while a multi-fence reply streams, the first completed fence is briefly
  rendered alone and writes an empty state under the base `...:text:6:text:6:inline` key before
  the second fence switches both blocks to `:0`/`:1`; harmless empty entry, recorded as a note.
