# Frontend specs already failing on c89962f

Found while running the related specs for the workspace colour change. Reproduced on a clean checkout of c89962f.

- Jest `tests/unit/frontend`: failures in the harness-ui standards suites (for example B12, `menu-overrides`). C1 and C10 of `tokens-css` failed only in the temporary worktree and pass in the main checkout.
- `ng test harness-client --include='src/app/components/**/*.spec.ts'`: 11 failed, 33 passed. `right.component.spec.ts` fails with NG0201 `No provider found for ActivatedRoute`.

Next step: triage each failure; none was changed.
