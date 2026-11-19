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
- **Pinned commit:** `2e39e70496aa02986ca6a820c5d497e816b69d7e`
- **HEAD subject:** Merge pull request #8736 from
  deepseek-harness/worktree-sync-release-dsh-0.2.2-0.2.2-rc.5-to-master
  (2026-11-18)
- **Port status:** reference for the entire port — `PARITY.md` §1–§3 record the
  upstream→decaf transformation; `upstream/deepseek/AGENTS.md` states the
  reference-only rule for this tree.

### `upstream/plugins/sidebar`

- **Origin:** https://github.com/omdsh-dev/DSH-better-sidebar
- **Pinned commit:** `2811573c9c0bad51d77db6c3c94d78f5aed8d38a`
- **HEAD subject:** Merge pull request #1188 from omdsh-dev/chore/code-slimming
  (2026-11-13)
- **Port status:** **NOT ported.** Its capability is a client workbench UI (a
  per-conversation side column of file tree, editor, workspace changes, tasks,
  and side chat, plus a service other plugins use to register sidebar tabs and
  file viewers) that is absorbed by the harness client shell (`src/client/` —
  session sidebar, chat, composer, transcript, settings drawer). Nothing in
  `src/` or `plugins/` ports it; the tree is vendored for reference only.

### `upstream/plugins/memory`

- **Origin:** https://github.com/omdsh-dev/dsh-mnemon
- **Pinned commit:** `341968ba89e68056ac15e72f5888711d82b5ce2a`
- **HEAD subject:** Merge pull request #682 from
  omdsh-dev/codex/fix-625-discover-profile-scope (2026-11-19)
- **Port status:** ported → `plugins/memory/`
  (`@decaf-ts/harness-memory`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/gen-ui`

- **Origin:** https://github.com/omdsh-dev/dsh-genui
- **Pinned commit:** `90c361787be188f4d463bb63ca1cb3518bfd2cd7`
- **HEAD subject:** fix: retry blank GenUI responses after validation (#458)
  (2026-11-18)
- **Port status:** ported → `plugins/gen-ui/` (`@decaf-ts/harness-genui`);
  parity map in `PARITY.md` §4.1.

### `upstream/plugins/workflow`

- **Origin:** https://github.com/l246804/dsh-pstack
- **Pinned commit:** `0d26fc4cd018e8e045f107bf1f2feb9c4163c825`
- **HEAD subject:** fix(poteto): read the toggle state from the session
  projection (#31) (2026-11-17)
- **Port status:** ported → `plugins/workflow/`
  (`@decaf-ts/harness-workflow`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/terminal`

- **Origin:** https://github.com/ccch1mneyyy/dsh-TUI
- **Pinned commit:** `0caaae2c2f9269b2c5a78bcf8819222af0c75881`
- **HEAD subject:** test(dsh-adapter): follow upstream 0.2.2 in the Host-scope
  oracle (#2062) (2026-11-18)
- **Port status:** ported → `plugins/terminal/`
  (`@decaf-ts/harness-terminal`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/modlens`

- **Origin:** https://github.com/liustack/modlens
- **Pinned commit:** `e42fc495c7366def4e3cb70040355d20c9c003c0`
- **HEAD subject:** chore(release): v3.27.5 (2026-11-15)
- **Port status:** ported → `plugins/modlens/`
  (`@decaf-ts/harness-modlens`); parity map in `PARITY.md` §4.1.

### `upstream/plugins/files`

- **Origin:** https://github.com/FSMargoo/dsh-at-file
- **Pinned commit:** `da602d1a8f1b417b8a1d8d4059e0f4cb1c353524`
- **HEAD subject:** fix: support current Harness client APIs (2026-09-01)
- **Port status:** ported → `plugins/files/` (`@decaf-ts/harness-files`);
  parity map in `PARITY.md` §4.1.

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
