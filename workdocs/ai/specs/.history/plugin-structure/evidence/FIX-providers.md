# providers: review, round 1

Verdict: changes requested. Diff reviewed: `2cba3d38..87256691`. Full account: `REPORT.md`, S11 `### Reviewer`.

## Refusing finding

`plugins/providers/src/cli/ui/components/quota/quota.component.spec.ts` C71 does not assert two examples of AC 71.

1. `stale` -> the windows with a note. All answers have `windows: []`.
   Proof: in `quota.component.html`, `@if (view.installed && view.signedIn && !usage()?.stale)`; Run providers:
   `Test Files 10 passed (10)`, `Tests 83 passed (83)`. Required: C71 red.
2. Signed out -> sign in (`quotaSignIn`). No case has `view.signedIn: false`.
   Proof: `quotaSignIn` text replaced by `BROKEN`; C71 green, only `CliLayoutModel.spec.ts` C55 red. Required: C71 red.

Fix (spec only): one window in the `stale` answer, assert its `cli-quota-row`; a signed-out CLI, assert `text.quotaSignIn`.

## Notes

- Scripts report BLOCK for `hardcoded_secrets` in `quota.component.spec.ts:105-112`: invented placeholder, not a credential.
- DECISION FLAGGED FOR REVIEW: that hit is a note vs a refusal; the value does not look like a real token. The owner may allowlist it.
- All gates green (known C48 only); five other checks broken and seen red (C59, C61, C65, C68, C70).
- Tokens: not available.

VERDICT: CHANGES REQUESTED
STATUS: DONE
