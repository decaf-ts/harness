# BUG: terminal panel registration spec C1 finds no launcher card

- Date: 2026-12-22
- Author: implementer (terminal screen fixes)
- Status: resolved

## What happens

`src/frontend/src/app/plugins/terminal-panel.registration.spec.ts`, test "C1 the terminal card mounts
the terminal panel", fails with `expected null not to be null`: the element
`harness-right-panel-card-terminal.panel` is not there.

## Reproduce

In a clean copy of `HEAD`:
`ng test --watch=false --include='app/plugins/terminal-panel.registration.spec.ts'`.

## Scope

It passed before. The later right panel commits are the likely
origin; the cause was not investigated.

## Resolution

The spec was stale, not the product: since the panel belongs to the session an empty panel
shows its launcher only once the person opens it. The spec now opens the panel before it looks for the card.
