# core - reviewer

- C19 to C24 pass; struct 111/111; run core 96/96 (exit 1 from the 3 known errors of `section.component.spec.ts`).
- `tests/unit/structure/` 284/285 (known `usage > C48`); `tsc` x3 and `eslint`: 0.
- C20, C22, C23, C24 seen red on lines other than the implementer's; restored.
- Refusing findings: none. Sensitive data: none.
- Note: "leaving the field" is tested with a synthetic `change` event.
- Tokens: not available.

VERDICT: APPROVED
STATUS: DONE
