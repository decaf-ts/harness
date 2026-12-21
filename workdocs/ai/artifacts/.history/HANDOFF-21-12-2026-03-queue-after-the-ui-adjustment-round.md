---
generated_at: 2026-12-21T15:45:00Z
author: claude/sonnet-5.5
session: 8cd09092-e091-4a95-b2a6-1a56ed8906b5
goal: "work the queue left by the UI adjustment round"
resolved_by: "claude/sonnet-5.5"
resolved_session: "14bbc4d1-6f56-42f4-b8a5-2cc6f6cae830"
resolved_at: "2026-12-21"
resolution: "resumed"
---

# Handoff — 2026-12-21

> A fresh agent reads this to continue the work.
> Reference artifacts by path; do not duplicate them.

## Goal of next session

Work the queue below. The owner picks who runs it; ask before dispatching.

## State of play

- Done on `spec/harness-ui-tokens-and-elements` (see `git log 9b90208..HEAD`): internal router host
  and stray screenshot removed; sidebar header, rail and toggle; approval selector and mic on the
  library button; resize marker; harness colour tokens on screens, inputs and cards; turn header
  size; right panel minimum width; aligned top bars; turn rail with a threshold setting; context
  ring colour input; chat footer counters; mock provider mark and badge; READMEs.
- Most of the UI commits had no reviewer and were not all checked visually; the owner validates.
- `angular-lib` was re-synced from the for-angular branch `DECAF-26_control-size-tokens`
  (`bin/lib-sync.sh` expects `DECAF-26_newForAngular` unless `DECAF_FOR_ANGULAR_BRANCH` is set), and
  the global 36px input override was removed: inputs now take the library control height.
- The session worktree `.claude/worktrees/f49ca29c` (branch `task/f49ca29c`) still exists with
  untracked evidence; ask the owner before removing it.
- Untracked screenshots and data dumps under `workdocs/ai/specs/**/.history/` are not committed
  (public repository). Never commit or delete them without the owner's order.

## Queue

1. "Open with" plugin: implement `workdocs/ai/specs/features/open-with-plugin/` (TICKET-21-12-2026-14).
2. Terminal: component in for-angular (`TICKET-21-12-2026-04` in that repository), then wire it to
   the right panel.
3. Sessions: TICKET-21-12-2026-13 (fork/rewind not listed) and BUG-21-12-2026-12 (GenUI state).
4. Plugins: BUG-21-12-2026-13 and BUG-21-12-2026-14.
5. Settings and providers: BUG-21-12-2026-16 and -20.
6. BUG-21-12-2026-19: frontend specs already failing.
7. Library gaps: TICKET-21-12-2026-15, -16 and -18.
8. BUG-21-12-2026-23: server type errors after the `refactoring` merge (unpublished `for-nest`
   APIs) and the Ionic 9 peer conflict that breaks `npm ci`.

## Open decisions (owner)

- Hide the `mock` provider unless configured.
- Ignore images under `workdocs/ai/` (no rule today; some are already tracked).
- Remove the reference application material tracked under `workdocs/ai/analisys/`.
- Rebuild the right panel launcher with harness and library components (it uses native buttons and
  the Tailwind type scale).

## Skills to use

- `decaf-angular-consumer` and `decaf-angular-styling` — any UI item.
- `harness-plugin` — open-with and the two plugin bugs.
- `decaf-angular-testing` — BUG-19.

## Artifacts

- `workdocs/ai/artifacts/` (open bugs and tickets)
- `workdocs/ai/specs/features/open-with-plugin/`
- Branch `spec/harness-ui-tokens-and-elements`
