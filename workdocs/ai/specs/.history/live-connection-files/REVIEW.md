# Review: one entry for updates, proven with the Files plugin

Commits under review: `085001c5`, `ef493d28`, `14a8cb30`, `7ff8f453`. Line numbers are those of `7ff8f453`.
Runs were made on the branch while newer commits landed; the code of the entry (`src/backend`, `src/shared`, `plugins/files/src/backend`,
`plugins/core/src/ui/connection`) was the same as at `7ff8f453`. No browser was used. The probes lived outside the repository.

## Sensitive data

SENSITIVE DATA: `tests/integration/server/updates.test.ts:34` - tracked since `14a8cb30` 2026-12-26; on a remote: no

A literal bearer token. I believe it is a false positive: an invented value that only the server started by that test accepts. If it was ever used
anywhere else, it must be revoked and replaced, and the value removed before any push. There is no `secret-allowlist.md`; the owner may list it.
Nothing else was found in the four commits. This item alone does not decide the verdict.

## Architecture

The design is what the owner asked for. One part of its promise, the present state after a drop, fails for SSE (finding 1).

| Question | Answer |
| --- | --- |
| One entry for every plugin | Yes. `plugins/core/src/ui/plugin/provide.ts:45` gives `HARNESS_UPDATES` to each plugin; the server has one registry, `harness-update-sources` |
| Does a screen or plugin open a connection, know the address or the type? | No. The Files tab only calls `observe(name, id, changed)` (`tab.component.ts:1043`). `UPDATES_PATH` is used only by `ConnectionAdapter.ts`, `UpdatesController.ts` and `WebSocketUpdates.ts` |
| Type from the database, override in one line | Yes. `connection.service.ts:36,52` reads `GeneralSettings.connection`; `HarnessPlugin.connection` wins (C21). No plugin declares one today |
| What a third type touches | `CONNECTION_TYPES`, one dispatcher chosen in `ConnectionAdapter.Dispatch`, its entry in the server, and the text of the option in two languages. No screen, plugin or source |
| Asks by item | Yes (C02, C03) |
| Receives the present state after a drop | WebSocket: yes. SSE: only when the server saw the drop first. See finding 1 |
| Repeated code, excess | None worth a change. Hello timer and pings repeat `LiveConnection`, which is to be deleted with its last consumer |
| Other connections unchanged | Yes. Chat, terminal, git, browser, workflow, notices and files extras have an empty diff; only `LiveDoor.ts` changed in the old channel |

## Findings that refuse

### 1. Major: an SSE page that comes back before the server noticed the drop misses what changed

`src/backend/server/updates/UpdateSubscriptions.ts:43-49` with `src/backend/core/updates/UpdateSourceService.ts:129`.

- **Scenario:** the network of the page changes, or the computer sleeps. The page connects again with the same `cid`, while the server still
  holds the old stream. decaf lets the new stream take over, so `release()` of the old one returns `false` and `leave(page)` does not run.
  `follow(page, topics)` then finds every item in `before` and says none. The repeated `subscribe` does the same.
- **Effect:** a file created meanwhile stays out of the tree until the folder changes again, the window gets the focus, the tab is shown again
  (`tab.component.ts:579,611`) or the user reloads. A tab left in view shows an old list. The old reconnection code of the tab listed the folders
  again, so this is a regression.
- **Proof:** the real `ConnectionAdapter` through a TCP proxy that cuts the side of the page and leaves the side of the server open. One file is
  created while the page is away, then 4 s of waiting:

  | Type | Told after the return | Told after one more change | Required |
  | --- | --- | --- | --- |
  | SSE | 0 | 1 | 1, then 2 |
  | WebSocket | 1 | 2 | 1, then 2 |

  Output of the run (`npx vitest run` on a throwaway test with the boot code of `updates.test.ts`):

  ```
  PROBE P1c sse {"toldAfterReturn":0,"afterNextChange":1}
  PROBE P1c websocket {"toldAfterReturn":1,"afterNextChange":2}
  ```

  To repeat it:
  1. Start the server as `updates.test.ts` does, and a TCP proxy in front of it that writes the port of the server in the `Host` header.
  2. Observe `.` of `w1` with a `ConnectionAdapter` whose `baseUrl` is the proxy, and wait for the first update.
  3. Destroy the sockets between page and proxy, keep those between proxy and server, and create a file in `.`.
  4. Wait 4 s and count the updates; then create another file and count again.

  By hand on the route: 0 with the old stream still held; 1 when the server saw the drop first.
- **Required by:** the plan, "Why the item is said once when it starts" (a drop is the same case for both types), and AC 9.
- **Why the tests miss it:** C19 stops the server, which ends every old stream.
- **Fix:** when a claim takes over a page that is already connected, forget its items before following them again. Add this case to `updates.test.ts`.

### 2. Major: three unit suites that passed no longer load, because of `085001c5`

`src/backend/server/module.ts:28` now loads `UpdatesController.ts`, whose class extends `EventsController` when the file loads (`:27`).
Three suites mock `@decaf-ts/for-nest` without that export:

- `tests/unit/server/audit-inbox-exposure.test.ts`
- `tests/unit/server/controller-exposure.test.ts`
- `plugins/creator/tests/unit/creator-console-exposure.test.ts`

**Proof:** this command on a clean copy (`git archive`) of each commit:

```
npx vitest run tests/unit/server/audit-inbox-exposure.test.ts tests/unit/server/controller-exposure.test.ts plugins/creator/tests/unit/creator-console-exposure.test.ts
```


| Commit | Result |
| --- | --- |
| `1b340730` (parent of `085001c5`) | 3 files, 6 tests passed |
| `7ff8f453` | 3 files failed, no test ran: `No "EventsController" export is defined on the "@decaf-ts/for-nest" mock` |

Required: the 6 tests pass. The work of others has no part in it. The product is not broken, but these suites guard which routes are exposed, and they check nothing now.
**Fix:** complete the three mocks.

## Notes, none refuses

3. **Minor, proven: a refused WebSocket tries again every second, for ever.** `WebSocketDispatcher.ts:79` resets the wait when the socket opens, but the
   token is judged after that. With a wrong token, attempts in 12 s came at 0.1, 1.1, 2.1 ... 12 s (13); by SSE at 0.1, 1.1, 3.4 and 8 s (4).
   The class comment says the wait doubles up to 10 s. Reset it on the first message received. Worth doing together with finding 1.
4. **Minor, proven: an item whose watch failed to open is not tried again while the page keeps it.** `UpdateSourceService.ts:129,181`: the item is removed, but
   its key stays in the list of the page. In a probe, sending the list again with one more item opened only the new one. It is rare (the limit of 1024).
5. **Minor: failures are silent in the page.** `connection.service.ts:78` drops every error. If the connection code cannot be loaded, nothing updates and
   nothing is logged.
6. **Minor: documents.** `checks.md` names `tests/unit/plugins/files/folder-update-source.test.ts`, which does not exist (no check depends on it). `REPORT.md` cites
   `proofs.md` and "Full suites: below", and neither is there. The root `AGENTS.md:223` does not mention the updates entry in the module map.

**Outside this delivery:** a watched folder deleted and made again at once gets no more updates. The defect is in `FileWatchService`, older than these
commits: `workdocs/ai/artifacts/BUG-26-12-2026-01-a-watched-folder-deleted-and-made-again.md`.

## Security

| Point | Result |
| --- | --- |
| Token | `401` on the three routes, `4401` on the socket, no watch started (C05). In no address and no log line (C07) |
| Host and Origin | `403` on the stream, on both posts and on the upgrade (C06) |
| Items | workspace and folder checked before a topic is accepted; links that leave, `..` and absolute paths are out (C03) |
| Limits | 256 topics (C04), 1 MiB a message, 5 s for the first message, a page that stops reading is dropped (the last three read, not run) |
| Watches left behind | none after leaving, closing or turning the plugin off (C12, C13, C15, C16); a page that never connects starts none (C14) |
| Credentials header | only useful to listed origins: another origin gets no allow header (C09) |

## Checks

| Checks | Result |
| --- | --- |
| C01 to C07, C09, C12 to C15, C18, C19, C22, server part of C27 | passed: 4 files, 80 tests |
| C08, C10, C11, C16, C17, C20, C21, C23, structure part of C27 | passed: 38 files, 462 tests |
| C25 | passed: 19 files, 116 tests, on the branch with the newer menu commit |
| C24, C26 | not seen by me: the browser check belongs to another agent; only the implementer's `after-walk.md` |
| Typecheck of the server and of the client, eslint of the plan's folders | exit 0 |
| `npm run build`, `npm run build:plugins` | not run, as instructed; the build on disk was used |
| Full suite | read from the implementer's log: 3 files failed (finding 2), 963 passed |

C21 runs only the rule that chooses the type. That a failed read of the settings falls back to SSE in the page was read, not run: every request in
`harness-preferences.service.ts:168-193` catches its error.

C19 passes, but does not prove the whole promise of recovery (finding 1).

The scripts of `code-reviewer` gave 40/100 on the range, which also holds commit `69184207` of another delivery. The score comes from two critical alerts, both false:
a text in `PARITY.md` read as SQL, and the test token above.

## Flagged decisions

I would keep all of them. Two comments:

- **The planner's decision 5**, no recovery code in the screens, is right only if the server always says the present state. Finding 1 breaks that condition.
- **`@decaf-ts/for-http` undeclared:** declare it with the next install. Today it works only because `for-nest` brings it.

CHANGES REQUESTED

# Re-review 1

Only the fix: `9a0b9a64`, `7661a36c`, `d8d59918`, `34cc2a72`. Run at `34cc2a72`, with uncommitted work of others in the tree. No build, no browser, no full suite.

| Finding | Result | Proof I ran |
| --- | --- | --- |
| 1. SSE misses what changed after a drop | fixed | the same proxy test: SSE and WebSocket both give 1, then 2 |
| 1. late close of the old stream | does not end the new one, leaks nothing | after the old link closed: a later change was told (3); watches 1 before, 1 after, 0 when the page left; both types |
| 2. three exposure suites | fixed | 3 files, 6 tests passed; no assertion changed, only the mocks |
| 3. refused WebSocket retried every second | fixed | attempts at 0.1, 1.1, 3, 7 and 15 s in 20 s; SSE at 0.1, 1.1, 3.5, 7.5 and 16.5 s |
| 4. silent errors in the page | fixed | read; now logged |
| 5. failed watch not tried again | fixed | the probe of the first review now opens both items |
| 6. documents | fixed | `proofs.md` written, module map and `checks.md` corrected |

```
PROBE P1c sse {"toldAfterReturn":1,"afterNextChange":2,"upstreamOpen":3,"watches":[1,1,0],"afterLateCloseAndChange":3}
PROBE P1c websocket {"toldAfterReturn":1,"afterNextChange":2,"upstreamOpen":2,"watches":[1,1,0],"afterLateCloseAndChange":3}
```

Other runs: `updates.test.ts` 26 passed, 1 skipped (a WebSocket-only case); 7 unit files, 38 passed; both typechecks and eslint of the changed folders exit 0.

- **Test token:** now reads as fake. The old value stays in the local history of `14a8cb30`; the first review saw it on no remote.
- **Flagged decisions of this round:** I would keep them.
- **New note:** `plugins/core/package.json` does not declare `@decaf-ts/logging`, which the page now imports. Declare it at the next install, as the report says.
- **Still open, not seen by me:** the full suite, the browser checks C24 and C26, and the older bug `BUG-26-12-2026-01`.
- **Before validating:** the build on disk (`lib`) is older than this fix. Start the server with `npm start`, which rebuilds it.

APPROVED
