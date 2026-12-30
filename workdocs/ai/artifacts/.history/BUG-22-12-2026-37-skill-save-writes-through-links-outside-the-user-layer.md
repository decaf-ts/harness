---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Saving a skill writes through a link in the project and custom layers

## Observed

`SkillFsProvider.save` (`src/core/skills/SkillFsProvider.ts`) refuses a linked folder or `SKILL.md`
only for the `user` layer. In the `project` layer (the default of `POST /skills/:name`) and in the
`custom` layer it writes through the link.

## Reproduce

1. `<workspace>/.harness/skills/x` is a link to a folder outside the workspace.
2. `new SkillFsProvider({ projectRoots: [root] }).save("x", "OVERWRITTEN\n", "project")`.
3. The `SKILL.md` of the outside folder now holds `OVERWRITTEN`.

Discovery already leaves such an entry out of the catalog, but `save` does not check it. A cloned
repository can carry the link.

The same path writes into another agent's skill when a custom root is the global skills folder and
the entry is a linked import.

## Expected

Saving refuses a skill whose real path leaves its root, in every writable layer. A custom root that
is itself a link keeps working.

## Origin

The write was already there before the Settings > Skills work, which only closed the `user` layer.

## Resolution

2026-12-22: `SkillFsProvider.save` refuses a linked skill folder or `SKILL.md` (409) in every writable layer; a
root that is itself a link is still followed. Proof, `jest tests/unit/core/skills
tests/integration/server/skills-library.test.ts tests/integration/server/skills-parity.test.ts`:

```
Test Suites: 7 passed, 7 total
Tests:       47 passed, 47 total
```
