---
author: claude/claude-opus-5-6
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-10-fieldset-of-records-has-no-place-for-ext.md"
---

# The library has no form control for a list of records edited in place

The provider form (`CustomProvider`) has a field `models`, a list of `CustomProviderModel`. `@decaf-ts/for-angular`
draws no such field: its control only holds text, and its `type` validator refuses the list. The harness has its
own field, `plugins/providers/src/ui/components/models` (`DcfHarnessProvidersModelsComponent`), which receives the
form control from the renderer, draws one row per record from the metadata of the item model, and replaces the
validators of the control.

## What to do in the library

A field for `@list(Model)` that draws the rows from the item model, validates each one, adds and removes rows, and
accepts extra actions in its header. Then the harness component keeps only the fetch and the picker.
