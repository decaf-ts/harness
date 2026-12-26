---
author: claude/sonnet-5.6
session: 798390432267
date: 2026-12-23
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "fixed"
resolution_note: "Templates carry only sr-only class attributes; theme slots hold the classes (commit c6557ba6). tests/unit/structure/usage-plugin-structure.test.ts C48 passes (5/5 at HEAD)."
---
# BUG: usage plugin structure spec fails on class attributes in templates

## Symptom

`tests/unit/structure/usage-plugin-structure.test.ts`, case `C48 uses the library and the tokens`,
expects the only `class="..."` written in the templates of `plugins/usage` to be `sr-only`; it also
finds `block` and `h-full`.

## Reproduce

`NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure`

## Expected

The classes move to the `theme.ts` of the component, or the owner changes the rule of the case.

## Notes

Found while running the structure suites for the approval PIN work; no file of `plugins/usage` was
changed by it.
