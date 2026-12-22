# BUG-22-12-2026-21-long-sessions-list-is-covered-by-the-mai

**Base commit:** `c68681e` (task commits: `6ed0d3a` test, `840aab5` fix, plus the report/evidence commit)

## Playbook: small-fix

## Root cause

The sidebar root `harnessWorkspaceSidebarTheme.root` caps the column at
`max-h-[calc(100dvh_-_25rem)]` and the sessions list scrolls in its inner
`overflow-y-auto` region, but the component host element
`ngx-decaf-harness-workspace-sessions-list` sat between them as `display: block`
with `min-height: auto`. As a flex item it refused to shrink below its content
height (848 px measured against the 500 px cap), so the inner scroll container
grew to its content (`clientHeight` 814 = `scrollHeight` 814), never scrolled,
and the extra rows painted under the main navigation (`nav[aria-label="Main
navigation"]`), which took their clicks.

## Decision

Fix once in the component that owns the host box:
`src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.scss`
turns `:host` into a shrinkable column flex container (`display: flex;
flex-direction: column; min-height: 0`). That closes the missing `min-h-0` link
between the sidebar's height cap and the list's own scroll container; the only
consumer is `HarnessWorkspaceSidebarComponent` (verified by `codegraph_explore`
and grep of the selector), so no other layout is affected and the sidebar theme
strings stay untouched.

## Files to change

- `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.scss`
- `tests/unit/frontend/harness-ui/sessions-list-host-layout.test.ts`
- `workdocs/ai/tasks/BUG-22-12-2026-21-long-sessions-list-is-covered-by-the-mai/`
  (`REPORT.md`, `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required: `tests/unit/frontend/harness-ui/sessions-list-host-layout.test.ts`
parses the component SCSS `:host` rule and asserts it declares
`display: flex`, `flex-direction: column` and `min-height: 0`. It fails at
`6ed0d3a` (host is `display: block`) and passes at `840aab5`. Layout itself is
proved live by the `evidence/REPRO.md` measurements (jsdom has no layout).

## Complexity

2/10: one `:host` block and one stylesheet contract test; no API, markup or
theme change; one consumer component.

## Resolution

### Commits

- `6ed0d3a` `DECAF-895 test(ui): reproduce the sessions list overflowing the bounded sidebar` — failing host-layout test.
- `840aab5` `DECAF-895 fix(ui): let the workspace sessions list scroll inside its bounded sidebar` — `:host` flex column with `min-height: 0` and a comment naming the reason.
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

`harness-workspace-sessions-list.component.scss` `:host` changed from
`display: block` to:

```scss
:host {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
```

The list component owns its host box; the sidebar only caps its own height.
Making the host shrinkable is the single missing link in the flex chain
(`sidebar root (max-h) -> host -> sessions-list root (flex-1 min-h-0) -> list (overflow-y-auto)`).
No class moved, so the existing `theme.ts` strings and the sidebar footer
budget (`~25rem`) are unchanged.

### Proofs (verbatim)

Failing test at `6ed0d3a`, before the fix:

```
  ● workspace sessions list host layout › declares a shrinkable column flex host so the bounded sidebar can cap it

    expect(received).toMatch(expected)

    Expected pattern: /display\s*:\s*flex/
    Received string:  "
      display: block;
    "

      at Object.<anonymous> (tests/unit/frontend/harness-ui/sessions-list-host-layout.test.ts:31:18)

Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 total
```

At the fix head (`840aab5`):

```
  workspace sessions list host layout
    ✓ declares a shrinkable column flex host so the bounded sidebar can cap it (6 ms)

Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
```

`tests/unit/frontend/harness-ui/text-contrast-css.test.ts` alongside it:
`Test Suites: 3 passed, 3 total / Tests: 6 passed, 6 total` (with the bug-19
contrast test).

Affected component spec (scratch copy at `HEAD`+fix):
`npm run test:frontend -- '../../ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.spec.ts'`
→ `Test Files 1 passed (1) / Tests 26 passed (26)`.

Live proof (`evidence/before-measurements.json` vs
`evidence/after-measurements.json`, run per `evidence/REPRO.md`):

```
before bug21-wide-dark:
  list: clientHeight 814, scrollHeight 814, overflowY auto, top 138, bottom 952
  sidebar root: height 500, maxHeight 500px, bottom 604
  host: minHeight auto, height 848
  overflow button: text "Show less", top 908, bottom 936, hitIsButton false
  rows clickable: 22/40

after bug21-wide-dark:
  list: clientHeight 480, scrollHeight 814, top 124, bottom 604
  overflow button: top 894, bottom 922 (reachable after scrolling)

after scroll check (bug21-scroll-check.json):
  {"clientHeight":480,"scrollHeight":814,"before":0,"after":334,
   "btnHit":{"top":560,"bottom":588,"hitIsButton":true,"text":"Show less"},
   "lastHit":{"hitIsRow":true,"top":531,"bottom":551}}

after Tab check (bug21-tab-check.json):
  {"reached":true,"steps":62}
```

### Evidence

`evidence/`: `before-bug21-*` and `after-bug21-*` screenshots at 1440 (`wide`)
and 390 px (`narrow390`), light and dark; `before-measurements.json`,
`after-measurements.json`; `bug21-scroll-check.json`; `bug21-tab-check.json`;
`probe.cjs`; `REPRO.md`.

### Deviations and difficulties

- The shared checkout was being edited by other agents during the run
  (`src/ui/harness/public-api.ts` and `plugins/files/**` transiently failed the
  Angular test build), so the component spec run and workflow/projects specs
  were executed in an isolated scratch copy of the tree; the proof tests ran in
  the repository checkout.
- Live run used the scratch copy recipe from `REPRO.md`; the workspace/sessions
  API is built in, so no plugin build was needed.
- Documented symbols: none (SCSS comment only; no TypeScript/JSDoc/PHPDoc
  symbol changed).

DECISION FLAGGED FOR REVIEW: `:host` flex column with `min-height: 0` in
`harness-workspace-sessions-list.component.scss` vs adding a `min-h-0 flex-1`
class to the component element in `harness-workspace-sidebar.component.html` —
the `:host` rule fixes the component's own box for every flex parent (its only
consumer is the sidebar) and keeps the sidebar template unchanged; the template
class would work today but leaves the component still broken for a future
consumer.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
