# Review: the switch of a plugin that went back to off

Commits: `4ead0382`, `339a9258`, `5b8f5453`, `947115a6`. All line numbers are at `947115a6`.

**Verdict: REJECTED** for one regression (F1). The reported defect itself is fixed at its cause and each fix has a test that fails without it.

## Finding that refuses the delivery

**F1 (Major). After a settings read that never answers, turning the plugin on again cannot recover.**
`src/frontend/src/app/components/settings-menu/settings-menu.component.ts:322-331`, added by `339a9258`.

`loadUnread` returns the read under way whatever its age, and that read has no limit of its own. `applyPluginEnabled` (`src/frontend/src/app/components/main/main.component.ts:807`) stops waiting after 30 s and unlocks the switch, but the entry stays in `unreadLoads`. A new click joins the same dead promise: no new request is made, the switch is locked for another 30 s and shows off again, while the server says on. Only leaving the section and returning, or the end of the request, gets out of it.

Proof: a probe spec in a copy of `947115a6`, plugin `browser`, limit shortened from 30 s to 300 ms, first settings request never answered, second one answered at once. Values are `[checked, disabled, error shown]`.

| Moment | At `947115a6` | With the two `loadUnread` calls put back to `loadSection`, as before `339a9258` |
|:--|:--|:--|
| Before the limit | `[true, true, false]` | `[true, true, false]` |
| After the limit | `[false, false, false]` | `[false, false, false]` |
| After a second click | `[false, false, false]`, 0 settings reads | `[true, false, false]`, 1 settings read |

Expected: the second click reads the settings again and the switch ends on. The switch going to off after the limit is older than these commits; not being able to recover is new. Suggested fix: bound the shared read with `withinLimit`, or drop its entry when the limit passes, plus this case as a test.

## Answers

1. **Fixed at its owner, not hidden.** The set of active plugins compares its content (`src/ui/harness/right-panel/harness-right-panel/plugin-activity.ts:12-15`), so a read that brings the same ids starts no reader, and `followPlugin` and `publishToggle` share one read (`settings-menu.component.ts:206-208`, `:440`). No other path to the loop was found: `loadSection` reads the statuses and never the catalogue, so it cannot change `entries()`, the other thing the effect at `:183` follows. The `off` branch (`:202-204`) still starts a read of its own beside the one of `publishToggle`; from reading the code this is at most a double read, not a loop.
2. **Leave and return:** the sequence number makes the old read stale and a new one starts. Probe: ends on and unlocked, with no status read afterwards. **Toggle off while it runs:** the switch is locked during the user's own toggle. If the plugin is turned off elsewhere, see N1. **Locked for ever:** no, `TOGGLING` is always cleared, after at most 30 s for the toggle and 30 s for the read; but see F1.
3. **No listener needs each `plugins` notice.** The notice has no data (`src/shared/notices.ts:31`). The only listener that acts on it is the command catalogue (`src/frontend/src/app/transport/harness-agent-command.transport.ts:106`), which reads everything again; the workspace service and the two workspace lists ignore it, and `notices-stream.ts` only passes it on. A notice that arrives during the flush is not lost: the flush is synchronous and empties the buffer before it delivers (`plugins/core/src/ui/services/notices.service.ts:498-509`), so the notice starts a new wait. The changed expectation follows the new contract and is still exact; no rule was loosened, and the new test also proves that two `session-removed` both arrive.
4. **Yes, for each fix.** See the table below.
5. **No excess found.** `applyPluginStatuses` already compared the sets by a key (`notices.service.ts:102-106`); the comparison in the signal is still needed, because the signal is what the readers follow.

## Tests

All in a copy of `947115a6` in the scratchpad, one run at a time: `main.component.spec.ts`, `notices.service.spec.ts`, `plugin-activity.spec.ts`.

| Run | Result |
|:--|:--|
| As delivered | 124 passed |
| Without the comparison of ids (`4ead0382`) | 1 failed: `setActivePlugins` |
| Without the shared read (`339a9258`) | 6 failed: `keeps the switch of ... on`, one for each form |
| Without the clearing after a failed read (`339a9258`) | 2 failed |
| Without `switchable` in that clearing (`5b8f5453`) | 1 failed: `ends on when the turn-on is slow` |
| Without the single notice (`947115a6`) | 2 failed |
| Without the comparison and the shared read | 8 failed |

`code-reviewer` scripts: 95/100, no critical or high issue, on both ranges. No sensitive data in the four diffs.

## Notes that refuse nothing

- **N1, older than these commits.** A plugin turned off elsewhere while its settings are being read: `followPlugin` (`settings-menu.component.ts:212`) sees no difference and returns, then the read publishes the older status. Probe: server off, switch shows on. The result is the same without the shared read. It deserves a bug file, not written here because the task allows only this report.
- **N2.** The comment at `plugins/core/src/ui/plugin/provide.ts:36` says that the list is set again on every read; since `4ead0382` the same ids are no change. Not corrected because the task forbids changes and commits.

## Not checked

The running application (no browser allowed) and the count of 26 notices on a real server.

## Incident during the review

While preparing the first copy, a `node_modules` link in an existing scratchpad folder (`copy`) pointed to the real repository, so about 950 symbolic links were created by mistake inside the real `node_modules`, `plugins/*` and `harness-plugin-sdk`, at 12:49. They were removed within about a minute, matched by name, target and creation time, and a search found none left. No tracked file changed. A `vitest run tests/unit/structure tests/unit/frontend` of another agent was seen running as the cleanup ended, so a strange failure in it around 12:50 may come from this: run it again. The files of `947115a6` were also written over that `copy` folder, which another agent may have been using.

## Re-review

Difference reviewed: `95c405c4` and `1ff5fb54` only. Line numbers are at `95c405c4`, in `src/frontend/src/app/components/settings-menu/settings-menu.component.ts`.

**Verdict: APPROVED.** F1 is fixed.

| Question | Answer | Proof |
|:--|:--|:--|
| Does the shared read always end? | Yes, after at most 30 s: `withinLimit(reading)` at `:329` | The delivered test; it fails when the limit is taken out |
| Is a late answer dropped? | Yes: the load number goes up at `:332`, so the old read is stale | Probe: the error stays on screen after the late answer |
| Can the person read again? | Yes, with Retry | The delivered test: one new read, switch on |
| Left and returned | The limit of the old read touches nothing (`:331`) | Probe: past the old limit, switch on and unlocked, no error |
| Turned off elsewhere meanwhile | The error shows at the limit; Retry reads the status and draws the form that says off | Probe: `[error]`, then switch off and unlocked |

The message with Retry is right in these paths: the page does not know the settings, and an off switch would be false. It is also what any other failed read of a section shows.

Tests, in a new folder with its own `node_modules` (checked with `readlink -f` before any link): `main.component.spec.ts`, 105 passed as delivered; four probes passed; without the limit, the delivered test fails.

Notes that refuse nothing:

- **N3, older behaviour.** The read that Retry starts (`:435`) has no limit, like the first read of any section. If it never answers either, the page stays loading, with no Retry (probe: still loading after 120 s). Leaving the section and returning starts another read.
- **N4.** No delivered test covers the late answer; only the probe does.
- N2 is fixed, and N1 is recorded in `BUG-26-12-2026-04`, which describes it correctly.
