# UPSTREAM_REFS.md — vendored upstream pin manifest

`upstream/` holds the reference-only git checkouts this port was built from:
`upstream/deepseek` is the DeepSeek harness reference behind `PARITY.md`, and
`upstream/plugins/` holds the third-party upstream plugins audited for the
capability-surface ports recorded in `PARITY.md` §4.1. Nothing under
`upstream/` is ever modified, imported, or used as a runtime, build, or publish
input (`AGENTS.md` "Upstream reference"; `PARITY.md` §5); the user deletes it
after delivery at their discretion.

This file is the canonical, committed pin record for all eight vendored
repositories; `PARITY.md` §5 cites it instead of restating pins. Every hash
below was verified with `git -C upstream/<path> rev-parse HEAD` immediately
before being written. When a pin moves, update this file in the same change as
the harness change that reconciles it (see
[Refresh procedure](#refresh-procedure)).

## Pins

### `upstream/deepseek`

- **Origin:** https://github.com/deepseek-ai/deepseek-harness.git
- **Pinned commit:** `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`
- **HEAD subject:** Merge pull request #10340 from
  deepseek-harness/worktree-release-dsh-0.3.0-alpha.1
  (2026-12-11) — release `@deepseek-ai/dsh-root@0.3.0-alpha.1`
- **Port status:** reference for the entire port — `PARITY.md` §1–§3 record the
  upstream→decaf transformation; `upstream/deepseek/AGENTS.md` states the
  reference-only rule for this tree.
- **Ported module reference — `packages/util/bwrap`:** the
  `@deepseek-ai/dsh-util-bwrap` package (`0.3.0-alpha.1`) is pinned by **this
  repository checkout** at `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90`; it is a
  package inside `upstream/deepseek`, not a separately vendored repository.
  Ported → `plugins/sandbox-bwrap/` (`@decaf-ts/harness-sandbox-bwrap`); parity
  map in `PARITY.md` §2 (P2-5). Its `sandbox-local` runner chain
  (`bwrap`, `landlock`, `seatbelt`, `windows-acl`) is reference-only — only the
  `bwrap` runner is ported. This note records the reference only and changes no
  version.

### `upstream/plugins/sidebar`

- **Origin:** https://github.com/omdsh-dev/DSH-better-sidebar
- **Pinned commit:** `3d81d619f455200d33e94d1b4bc6bcc97fdc5431`
- **HEAD subject:** Merge pull request #1334 from lpf20200901/feat/memory-delta-v1.3.5
  (2026-12-09) — `dsh-better-sidebar@0.34.0-alpha.4`
- **Port status:** **NOT ported.** Its capability is a client workbench UI (a
  per-conversation side column of file tree, editor, workspace changes, tasks,
  and side chat, plus a service other plugins use to register sidebar tabs and
  file viewers) that is absorbed by the harness client shell (`src/client/` —
  session sidebar, chat, composer, transcript, settings drawer). Nothing in
  `src/` or `plugins/` ports it; the tree is vendored for reference only.

### `upstream/plugins/memory`

- **Origin:** https://github.com/omdsh-dev/dsh-mnemon
- **Pinned commit:** `1207b95aa3d5b414d2f982a60cf739c2c8247b31`
- **HEAD subject:** Merge pull request #817 from
  omdsh-dev/feat/issue-709-skill-rename-merge
  (2026-12-11) — `dsh-mnemon@0.5.65`
- **Port status:** ported → `plugins/memory/`
  (`@decaf-ts/harness-memory`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/gen-ui`

- **Origin:** https://github.com/omdsh-dev/dsh-genui
- **Pinned commit:** `e494552e2f2aae12d6eb9e202a00dc6213b95f5d`
- **HEAD subject:** Merge pull request #493 from omdsh-dev/fix/steps-unspecified-current
  (2026-12-10) — `@changfenhuang/dsh-genui@0.18.0`
- **Port status:** ported → `plugins/gen-ui/` (`@decaf-ts/harness-genui`);
  parity map in `PARITY.md` §4.1.

### `upstream/plugins/workflow`

- **Origin:** https://github.com/l246804/dsh-pstack
- **Pinned commit:** `4f191704406ae1d5b13c9c1edb5f4a1db4bfc92f`
- **HEAD subject:** chore(skills): 升级 domain-modeling 固定版本 (#113)
  (2026-12-11) — `dsh-pstack@0.6.0-rc.3`
- **Local checkout state:** the reference-only, git-ignored
  `upstream/plugins/workflow` working tree is intentionally stale at
  `0eb27b04fa46efb9bd6503f56ce14743c2d0d736` as of 2026-12-13; it was not
  modified or re-vendored, and the pinned commit above remains the parity
  reference (`SAA-4410`).
- **Port status:** ported → `plugins/workflow/`
  (`@decaf-ts/harness-workflow`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/terminal`

- **Origin:** https://github.com/ccch1mneyyy/dsh-TUI
- **Pinned commit:** `ab1c84876da78f1b40d1022b423884cd11478c32`
- **HEAD subject:** fix(update): sync declared bundle patch files during global launcher alignment (#2220)
  (2026-12-13) — `@deepseek-harness-tui/dsh-tui@0.21.1`
- **Port status:** ported → `plugins/terminal/`
  (`@decaf-ts/harness-terminal`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/modlens`

- **Origin:** https://github.com/liustack/modlens
- **Pinned commit:** `1eb7a85cc7c38980a0619301e2519062baa8d4b9`
- **HEAD subject:** chore(release): v3.28.1 (2026-12-08) — `@liustack/modlens@3.28.1`
- **Port status:** ported → `plugins/modlens/`
  (`@decaf-ts/harness-modlens`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/files`

- **Origin:** https://github.com/FSMargoo/dsh-at-file
- **Pinned commit:** `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524`
- **HEAD subject:** fix: support current Harness client APIs (2026-09-01)
- **Port status:** ported → `plugins/files/` (`@decaf-ts/harness-files`);
  parity map in `PARITY.md` §4.1.

## Refresh record

### 2026-12-13 — SAA-4410 / SAA-4356 (P3-4 workflow bundled-skill reconciliation)

P3-4 of the DECAF-895 first-wave port (parent `SAA-4356`): reconcile the ported
`plugins/workflow/skills/` content against the already-pinned upstream
`4f191704` (`dsh-pstack@0.6.0-rc.3`) and close the bundled-skill parity gap
recorded in `PARITY.md` §4.1/§7. No backend/shared `src` change.

- `retro` removed from the vendored bundled set — `skills/vendored/retro/**`
  deleted and its `skills-lock.json` entry dropped, matching upstream change
  #109 (`refactor!: simplify docs-drift and remove retro`).
- `domain-modeling` pin moved
  `64dedfb8f9e7fa11ecdac4d0a3d11f26feabb390` →
  `de544d8daf3a6da0c6e55fee8b0c136bef0b1b8e` (upstream #113).
- Every other vendored entry and the mandated `make-bot-ui` /
  `statechart/scripts/test` drops are unchanged.
- **Local reference checkout note:** `upstream/plugins/workflow` is a
  reference-only, git-ignored tree and is intentionally stale at
  `0eb27b04fa46efb9bd6503f56ce14743c2d0d736`; it was **not** modified or
  re-vendored. The manifest pin (`4f191704`) remains the parity reference.
- No `src/**`, package, build, or release input changed; no version bump,
  publish, tag, branch, PR, or commit.

| Repository | Manifest pin | Local checkout | Upstream version | Skills reconciled |
|:--|:--|:--|:--|:--|
| `upstream/plugins/workflow` | `4f191704406ae1d5b13c9c1edb5f4a1db4bfc92f` | `0eb27b04fa46efb9bd6503f56ce14743c2d0d736` (stale, unmodified) | `dsh-pstack@0.6.0-rc.3` | `retro` removed; `domain-modeling` → `de544d8d` |

### 2026-12-13 — SAA-4368 (P3-8 pin-only refresh: terminal, modlens)

P3-8 of the DECAF-895 first-wave port (parent `SAA-4350`, plan revision
`7fef50e8`): re-resolve the `terminal` and `modlens` reference pins **only** —
no product change and no version bump. Both remote HEADs were re-resolved with
`git ls-remote <origin> HEAD` at execution time.

- `upstream/plugins/terminal` moved `1d543e01` (`0.20.2`) → `ab1c8487`
  (`0.21.1`, 9 commits). Re-vendored as a fresh checkout at the new hash (never
  edited in place), origin unchanged, and left clean
  (`git -C upstream/plugins/terminal status --porcelain` empty). The delta is
  the upstream launcher/update plumbing, the Ink chat/settings UI, the optional
  timeline and exec-host bundle projections, an i18n sweep, and the upstream
  kernel move to DSH `0.3.0-rc.1`. The audited ported-capability files
  (`src/dsh-adapter/approvals.ts`, `src/dsh-adapter/providerGuard.ts`,
  `src/dsh-adapter/question-wait-notice.ts`) are **unchanged**, so the ported
  `TerminalQuestionsService` / `TerminalApprovalService` /
  `TerminalSurfaceService` surface is unaffected — classified **pin-only**, no
  `plugins/terminal` source change.
- `upstream/plugins/modlens` re-resolved to `1eb7a85c` (`3.28.1`) — unchanged
  from the manifest pin. The tree is clean; no re-vendor needed.

| Repository | Manifest pin before | New pin | Upstream version | Ahead | State |
|:--|:--|:--|:--|:--|:--|
| `upstream/plugins/terminal` | `1d543e01ff062bc9fee9d041a385bd8d2f99a914` | `ab1c84876da78f1b40d1022b423884cd11478c32` | `@deepseek-harness-tui/dsh-tui@0.21.1` | 9 commits | clean |
| `upstream/plugins/modlens` | `1eb7a85cc7c38980a0619301e2519062baa8d4b9` | `1eb7a85cc7c38980a0619301e2519062baa8d4b9` (unchanged) | `@liustack/modlens@3.28.1` | 0 | clean |

Both touched trees end modification-free and the pins match the checkouts'
`rev-parse HEAD`. `PARITY.md` §5 pin note and §7 mirror were updated in the same
change. No `src/**`, `plugins/**`, package, build, or release input changed; no
version bump, publish, tag, branch, PR, or commit.

### 2026-12-11 — SAA-3756 (upstream reference pull + port review)

Every remote HEAD was re-resolved with `git ls-remote <origin> HEAD` at
execution time and each moved tree was fetched then checked out at the exact
new hash (`git checkout --detach <sha>`), never edited in place. All eight
repositories end clean (`git -C upstream/<repo> status --porcelain` empty) and
no file under `upstream/**` was modified. `upstream/` is git-ignored, so this
refresh cannot race another module's tracked tree. This is a reference +
manifest record only: no product source, build input, or published module
changed.

| Repository | Manifest pin before | New pin | Upstream version | Ahead | State |
|:--|:--|:--|:--|:--|:--|
| `upstream/deepseek` | `841f76d3c51966375ebed9b25512ebce4ac02079` | `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90` | `@deepseek-ai/dsh-root@0.3.0-alpha.1` | 1481 commits (0 behind) | clean |
| `upstream/plugins/sidebar` | `6e2d7f6dd48502b2a1559aeae82f1ac73826e1f4` | `3d81d619f455200d33e94d1b4bc6bcc97fdc5431` | `dsh-better-sidebar@0.34.0-alpha.4` | 15 commits | clean |
| `upstream/plugins/memory` | `acbd5b6baadc3a45a3e7e26da59b82b83252139b` | `1207b95aa3d5b414d2f982a60cf739c2c8247b31` | `dsh-mnemon@0.5.65` | 84 commits | clean |
| `upstream/plugins/gen-ui` | `28c4509bdeb98aa1f173696cdf63b7ae2501d36b` | `e494552e2f2aae12d6eb9e202a00dc6213b95f5d` | `@changfenhuang/dsh-genui@0.18.0` | 20 commits | clean |
| `upstream/plugins/workflow` | `0eb27b04fa46efb9bd6503f56ce14743c2d0d736` | `4f191704406ae1d5b13c9c1edb5f4a1db4bfc92f` | `dsh-pstack@0.6.0-rc.3` | 4 commits | clean |
| `upstream/plugins/terminal` | `4c1ecee7ac70ec2328b476d431b45ee59e1597aa` | `1d543e01ff062bc9fee9d041a385bd8d2f99a914` | `@deepseek-harness-tui/dsh-tui@0.20.2` | 5 commits | clean |
| `upstream/plugins/modlens` | `f5d3d0d626a8ebd5c7f3aadd240cd773353eb7c3` | `1eb7a85cc7c38980a0619301e2519062baa8d4b9` | `@liustack/modlens@3.28.1` | 10 commits | clean |
| `upstream/plugins/files` | `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524` | `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524` (unchanged) | `dsh-at-file@0.7.0` | 0 | clean |

No repository was unreachable; all eight resolved. The `deepseek` checkout had
silently drifted from the manifest pin to `da0d984253` (`0.2.3-alpha.4`) after
the 2026-12-05 entry without a recorded refresh, and `terminal` likewise sat at
`b4dfb575`; both drifts are contained in the old→new deltas above.

Outcome: the ported capability semantics are unchanged for `terminal`,
`modlens`, and `files`; `sidebar` remains vendored-not-ported; `memory`,
`gen-ui`, and `workflow` carry additive or reconcilable capability deltas; and
`deepseek` is a 0.2.3 → 0.3.0 breaking-change release. Per-repository change
inventories, the Decaf gap analysis, the prioritized port plan, SDK/rules
compliance, module distribution, and the sign-off list are published on
SAA-3756 as the issue document `upstream-port-plan`. The `PARITY.md` §5 pin and
§7 refresh mirror were updated in the same change; no parity source change was
made.

### 2026-12-08 — SAA-3220 (Jest baseline hygiene)

`upstream/plugins/workflow` was fast-forwarded from `a8a7311fde746b8732a55e1d3ae54bac639c4342`
to `0eb27b04fa46efb9bd6503f56ce14743c2d0d736` by a `merge origin/main` on
2026-12-08, before the SAA-3203 delivery. The checkout was verified clean
(`git -C upstream/plugins/workflow status --porcelain` empty) and re-pinned
here and in the `workflow-skills-pin` guard. The bundled-skill delta is
additive/prose only — a new `no-prose` skill plus edits to `poteto-help`,
`poteto-mode`, `domain-modeling`, and `retro`, and the refreshed
`skills-lock.json`; the ported backend/shared `src` surface is unchanged.
`plugins/workflow/skills/` was reconciled to the new pin (the mandated
`make-bot-ui` and `statechart/scripts/test` drops are preserved) and the
workflow bundled-skill completeness baseline moved 68 → 69. No file under
`upstream/**` was modified.

### 2026-12-05 — SAA-2469 (Phase 0.6 / P0-07)

Every pin was re-resolved with `git -C upstream/<repo> rev-parse HEAD` at
execution time and every tree reported clean (`git -C upstream/<repo> status
--porcelain` empty for all eight). Six pins matched the manifest; two trees had
drifted past their recorded pin and were re-pinned. This is a refs/manifest
record only — no file under `upstream/**` was touched.

| Repository | Manifest pin before | Actual HEAD (new pin) | Ahead | State |
|:--|:--|:--|:--|:--|
| `upstream/plugins/terminal` | `f3f7e7ce5fda70cd3c61e3f37c65885297aa518e` | `4c1ecee7ac70ec2328b476d431b45ee59e1597aa` | 72 commits | clean |
| `upstream/plugins/workflow` | `dbf27e87bc382b448c790f09cb0a90627cc9db9f` | `a8a7311fde746b8732a55e1d3ae54bac639c4342` | 10 commits | clean |

`upstream/deepseek` (`841f76d3`) and
`upstream/plugins/{sidebar,memory,gen-ui,modlens,files}` were unchanged and
clean. Dated drift evidence, the delta diffstat, and the port-relevance
classification are archived in
`workdocs/parity/2026-12-05-upstream-refresh-terminal-workflow.md`; the per-repo
outcome is in `PARITY.md` §7. Both moved deltas touch only dropped/host surface
or client/skill/docs content, so no decaf source change was needed.

### 2026-12-02 — SAA-2194 (parent SAA-2192 W1+W3)

Every remote HEAD was re-resolved with `git -C upstream/<repo> ls-remote origin
HEAD` at execution time. Four trees moved and were re-vendored as fresh
checkouts (never edited in place): `gen-ui`, `memory`, `modlens`, `sidebar`.
`deepseek`, `terminal`, and `workflow` had already advanced past the old pin;
their vendored checkouts were verified at the new HEAD. `files` was already
current. Every repository ends the refresh modification-free
(`git -C upstream/<repo> status --porcelain` empty for all eight).

| Repository | Old pin | New pin | Upstream version |
|:--|:--|:--|:--|
| `upstream/deepseek` | `2e39e70496aa02986ca6a820c5d497e816b69d7e` | `841f76d3c51966375ebed9b25512ebce4ac02079` | `@deepseek-ai/dsh-root@0.2.3-alpha.3` |
| `upstream/plugins/files` | `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524` | `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524` (unchanged) | `dsh-at-file@0.7.0` |
| `upstream/plugins/gen-ui` | `90c361787be188f4d463bb63ca1cb3518bfd2cd7` | `28c4509bdeb98aa1f173696cdf63b7ae2501d36b` | `@changfenhuang/dsh-genui@0.17.0` |
| `upstream/plugins/memory` | `341968ba89e68056ac15e72f5888711d82b5ce2a` | `acbd5b6baadc3a45a3e7e26da59b82b83252139b` | `dsh-mnemon@0.5.59` |
| `upstream/plugins/modlens` | `e42fc495c7366def4e3cb70040355d20c9c003c0` | `f5d3d0d626a8ebd5c7f3aadd240cd773353eb7c3` | `@liustack/modlens@3.27.6` |
| `upstream/plugins/sidebar` | `2811573c9c0bad51d77db6c3c94d78f5aed8d38a` | `6e2d7f6dd48502b2a1559aeae82f1ac73826e1f4` | `dsh-better-sidebar@0.34.0-alpha.2` |
| `upstream/plugins/terminal` | `0caaae2c2f9269b2c5a78bcf8819222af0c75881` | `f3f7e7ce5fda70cd3c61e3f37c65885297aa518e` | `@deepseek-harness-tui/dsh-tui@0.20.2` |
| `upstream/plugins/workflow` | `0d26fc4cd018e8e045f107bf1f2feb9c4163c825` | `dbf27e87bc382b448c790f09cb0a90627cc9db9f` | `dsh-pstack@0.6.0-rc.2` |

Notable upstream changes and the reconciliation outcome are recorded per
repository in `PARITY.md` §7. Summary: `deepseek`, `terminal`, and `workflow`
changed only in dropped/unported surface, host-integration, or additive
features, so no decaf source change was needed; `modlens` likewise (its delta is
the dropped attachment-id branch, host catalog re-sweep, and launcher pin);
`gen-ui` carried five existing-capability fixes that were reconciled in
`plugins/gen-ui/`; `sidebar` remains vendored-not-ported and only its pin
moved.

## Per-phase refresh gate

This manifest is not only updated when someone happens to touch the port:
**every delivery-phase exit re-runs it.** Before a phase can be marked done,
the owner must, in order:

1. Re-read all eight pins (`git -C upstream/<path> rev-parse HEAD`) and diff
   them against the [Pins](#pins) section.
2. If any pin moved, diff the delta (`git -C upstream/<path> log --oneline
   <old>..<new>` and `git diff --stat <old>..<new>`), classify each change
   against the ported surface in `PARITY.md` §4.1, and reconcile any
   ported-capability change.
3. Re-run the parity gates (`npm run parity:all`, or the scoped `parity:*`
   gate for the affected plugin) plus the plugin build/tests.
4. Record a dated entry under [Refresh record](#refresh-record) (old → new pin,
   commit count, clean state, outcome), mirror it in `PARITY.md` §7, and archive
   the raw evidence under `workdocs/parity/`.
5. Only then re-pin this file to the actual HEADs.

A phase exit with a moved pin and no dated refresh entry is incomplete.

## Refresh procedure

1. **Re-vendoring is always a fresh git checkout at the pinned hash.** Clone
   the origin, check out the exact commit recorded above, and replace the
   vendored tree with that checkout. Never edit a vendored tree in place,
   never fast-forward or rebase it, and never mix local changes into it.
2. **Re-resolve every pin on every harness port update.** For each of the
   eight repositories:

   ```sh
   git -C upstream/deepseek rev-parse HEAD
   git -C upstream/plugins/<name> rev-parse HEAD
   ```

   Diff each result against the pinned commit above. A moved upstream is a
   parity event, not a silent re-pin: reconcile it through `PARITY.md` §6 —
   diff the changed upstream areas against the §1/§2 tables and the relevant
   §4.1 per-plugin tables, make the harness change, and update
   **`UPSTREAM_REFS.md` and the `PARITY.md` §5 pin in the SAME change** — pins
   must always be current.
3. **Clean-status invariant applies to all eight repositories.** Every vendored
   repo must be modification-free:

   ```sh
   git -C upstream/<repo> status --porcelain   # must print nothing
   ```

   This covers `upstream/deepseek` and every tree under `upstream/plugins/`,
   not only the deepseek checkout.
