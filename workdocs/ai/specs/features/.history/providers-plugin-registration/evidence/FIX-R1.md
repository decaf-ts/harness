# Fix round 1: providers plugin

Commit: `5b2fe65d` (7 files). Base head: `5e82f3d9`.

## 1. Referenced key with white space inside

`plugins/providers/src/backend/services/connection-test.ts:294`: refused next to the blank check; outer space still
trimmed. Tests `[C36-send]` for test and listing: `plugins/providers/tests/unit/connection-test.test.ts`.

Failing:

```
✕ [C36-send] refuses the referenced key "sk-invalid key" on test and on listing without a request
✕ [C36-send] refuses the referenced key "sk-a\nb" on test and on listing without a request
  Received promise resolved instead of rejected
```

## 2. Refused create replaced the key of a disabled provider

`plugins/providers/src/backend/services/ProvidersService.ts:513`: saved rows are searched before any key is
provisioned. Test in `providers-credential-security.test.ts`.

Failing:

```
● keeps the stored key of a disabled provider when a second create is refused
  Expected constructor: ProviderConflictError
  Received constructor: ConflictError
```

The red run stops at the error class (the old 409 comes from persistence, after the key was stored). The key
assertion itself was not seen red here; `REVIEW-R1.md` finding 2 shows the overwritten key.

## 3. Id that names an object member

The bucket is in a dependency: `node_modules/@decaf-ts/core/lib/cjs/fs/indexStore.cjs:68`
(`payload.entries[nextKey] ?? []`). So the plugin answers 400: `ProvidersService.ts:81`, called from
`normalizeId` (create) and `requireRow` (read, update, delete, test). Test with `constructor` in
`providers-service.test.ts`.

Failing:

```
✕ refuses an id that names an object member, on create and on delete
  Received promise resolved instead of rejected
```

## 4. Late listing opened a dialog

`plugins/providers/src/ui/components/models/models.component.ts:211`: id, address, protocol and key are compared
after the answer; a changed form drops it (result and error). Spec in `ProvidersLayoutModel.spec.ts:268`.

Failing:

```
× drops a listing that answers after the address changed
× drops a listing that answers after the key changed
× drops a listing that answers after the provider changed
  AssertionError: expected [ Array(1) ] to deeply equal []
  Tests  3 failed | 18 passed (21)
```

## Passing

```
plugins/providers jest:            Test Suites: 7 passed, 7 total / Tests: 134 passed, 134 total
ProvidersLayoutModel.spec.ts:      Tests 21 passed (21)
providers-registration.test.ts:    Test Suites: 1 passed, 1 total / Tests: 20 passed, 20 total
npm run build, build:plugins:      exit 0
tsc (root, frontend app):          exit 0
eslint (changed files):            exit 0
```

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: the `[C36-send]` extension lives in the plugin's `connection-test.test.ts`, vs the
  core suite `tests/unit/core/llm/chat-completions-key.test.ts`. The code under test is in the plugin.
- DECISION FLAGGED FOR REVIEW: the 400 also covers read, update, delete and test, vs create only.
- DECISION FLAGGED FOR REVIEW: a listing is also dropped when the user edits the id of a new provider while it is in
  flight, vs tracking only saved providers.

## Not verified

- The screen in a browser (owner validates).
- A changed protocol has no spec of its own: only one protocol is usable. It is in the compared values.
- Full suite, not run by order.
- Other sessions changed files during the run (`harness-provider/SKILL.md`, providers `README.md`, skills); not
  touched and not committed.

Tokens: not available.

STATUS: DONE
