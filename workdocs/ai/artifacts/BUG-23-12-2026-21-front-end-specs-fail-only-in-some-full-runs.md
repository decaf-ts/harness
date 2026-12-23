# Front-end specs that fail in some full runs and pass alone

Found on 2026-12-23 with `npm run test:frontend` on `spec/harness-chat-plugin`. Each passed when run alone.

- `src/frontend/src/app/services/harness-api.approval.spec.ts`, 3 tests: an unexpected `POST /approvals/session`, then
  `Cannot configure the test module when the test module has already been instantiated`.
- `plugins/files/src/ui/plugin.spec.ts`, "has one Files tab while on, and only its card while off": same TestBed error.
- `plugins/files/src/ui/helpers/buffers.spec.ts`, "keeps unsaved text by file and folder ...":
  `beforeunload` removal never called.

The specs share one process, so the likely cause is state left by another spec. Not confirmed.
