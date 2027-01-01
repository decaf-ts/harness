# Prompt Studio version history (`ngx-decaf-harness-prompt-studio-version-history`)

Version history dialog of a variant, opened from "History" in the variant menu. It reads
`GET /prompt-studio/variants/:id/versions` each time it opens.

## Consumer API

- Inputs: `open` (`model(false)`), `variantId` (required to load), `variantName` (optional title
  context), plus the component contract inputs.

## Behaviour contracts

- Versions are shown newest first (highest `number` first); the head is marked "current"
  (`harness.promptStudio.versionHistory.current`).
- Each version has a copy control that puts its text on the clipboard.
- Every version except the oldest shows a text difference to the previous (lower-number)
  version, drawn with `ngx-decaf-harness-git-artifact-diff` (`[previous]`, `[current]`); the
  first version shows no difference.
- Closing clears the load token, so a late answer of an earlier opening is dropped.

## Gotchas

- Do not regress: the first version must render no `prompt-studio-version-diff-1` block.
- The load runs in an `effect` on `open` and `variantId`; a closed dialog loads nothing.

## Contract spec

`version-history.component.spec.ts` proves C17. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/version-history/*.spec.ts'`.
