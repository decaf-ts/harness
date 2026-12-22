# Provider registration checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src plugins/providers tests`
Run unit: `npm run build && npm run build:plugins && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest --verbose --testPathPatterns="tests/(unit/(core|plugins|structure|parity|server|cli|frontend/harness-ui)|integration/(core/credentials|core/llm|delegation|workflow-state|execution|apps|long-session|server/(providers-|ai-providers-routing|agent-profile-model-default|llm-provider-plugin-v2)))|plugins/providers/tests"`
Run front: `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY npm run test:frontend`
Plan: `workdocs/ai/specs/features/providers-plugin-registration/plan.md`

36 checks in 7 slices · 6 one-way doors · 0 open

Test names carry the check tag (`[C1]`), so each proof selects its own line. No test reaches a real
endpoint: LLM calls use a local `http://127.0.0.1` server through `HARNESS__LLM__BASE_URL`, row and
listing calls use `https` addresses with an injected `fetch`/lookup. Validation is never relaxed.

## Checks

### S1 - Listing

**C1** - No env and no rows: `GET /ai/providers` is `[]` and a message answers 400 (AC 1)
Proof: run unit | ✓ [C1]

**C2** - With only the vendor key variables set, nothing is listed and no outbound request is made (AC 2)
Proof: run unit | ✓ [C2]

**C3** - An enabled row is listed with exactly its saved models; a disabled row is not (AC 3)
Proof: run unit | ✓ [C3]

**C4** - `HARNESS__LLM__PROVIDER`+`BASE_URL`+`MODEL` lists that id (`custom`, `deepseek`, another); without `BASE_URL` it does not (AC 4)
Proof: run unit | ✓ [C4-custom]
Proof: run unit | ✓ [C4-deepseek]
Proof: run unit | ✓ [C4-other]
Proof: run unit | ✓ [C4-no-base-url]

**C5** - `POST /providers` with id `openai` and `deepseek` answers 201 (AC 5)
Proof: run unit | ✓ [C5]

### S2 - Keys

**C6** - The env key is sent only to the env base URL: row without credential, explicit other address, missing base URL and blank resolved reference send no env key (AC 6)
Proof: run unit | ✓ [C6-row]
Proof: run unit | ✓ [C6-explicit-address]
Proof: run unit | ✓ [C6-no-base-url]
Proof: run unit | ✓ [C6-blank-reference]

**C7** - `credentialEnvNames` and the shell/terminal environment still exclude `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` (AC 7)
Proof: run unit | ✓ [C7-names]
Proof: run unit | ✓ [C7-child-env]

### S3 - Ownership

**C8** - A CLI/SDK bootstrap with the plugin streams from the local server through the plugin adapter (AC 8, door 2)
Proof: run unit | ✓ [C8]

**C9** - With the plugin disabled the boot succeeds and a turn fails `LlmServiceError` naming `@decaf-ts/harness-providers` (AC 9, door 2)
Proof: run unit | ✓ [C9]

**C10** - The built server with the built plugin, on an ephemeral port, runs a turn on a saved row with the row credential, against a local https server with a self-signed certificate (`NODE_EXTRA_CA_CERTS`, `HARNESS__PROVIDERS__ALLOWED_HOSTS`) (AC 10, door 1)
Proof: run unit | ✓ [C10]

**C11** - The plugin is in `DEFAULT_ENABLED_PLUGINS`; disabled, `/providers` answers 404 and no row is listed (AC 11)
Proof: run unit | ✓ [C11]

**C25** - Disable then enable the plugin at runtime: the disabled turn fails naming the plugin, the re-enabled one succeeds with no restart (AC 25, door 2)
Proof: run unit | ✓ [C25]

**C36** - A blank key or one with white space inside is refused for any provider, `deepseek` and `openai` ids included: 400 on save, no request otherwise (AC 36)
Proof: run unit | ✓ [C36-save]
Proof: run unit | ✓ [C36-send]

**C12** - `@decaf-ts/harness/llm` exports the door 1 names and neither `src/` nor `plugins/providers/src` holds none of the removed names, `DEFAULT_MODEL_FOR` included (AC 12, door 1)
Proof: run unit | ✓ [C12]

### S4 - Models

**C13** - `POST /providers/models` answers 200 `supported: true` with the listed ids; a private host answers 403; plugin off 404 (AC 13, door 3)
Proof: run unit | ✓ [C13-200]
Proof: run unit | ✓ [C13-403]
Proof: run unit | ✓ [C13-404]

**C14** - Listing 404 and 405 give `supported: false`; 401, 403 and timeout give `supported: true`, `models: []`, `reason`; invalid body 400 (AC 14)
Proof: run unit | ✓ [C14-404]
Proof: run unit | ✓ [C14-405]
Proof: run unit | ✓ [C14-401]
Proof: run unit | ✓ [C14-403]
Proof: run unit | ✓ [C14-timeout]
Proof: run unit | ✓ [C14-400]

**C15** - A named row with a different `baseUrl` sends no stored credential (AC 15, door 3)
Proof: run unit | ✓ [C15]

**C16** - Fetched and typed model records persist and `GET /ai/providers` offers exactly their ids after a re-read (AC 16, door 5)
Proof: run unit | ✓ [C16]

**C26** - A stored row with string models and no `protocol` reads through the fs adapter as `{ id }` records and `openai-completions`, and stays listed (AC 26, door 5)
Proof: run unit | ✓ [C26-models]
Proof: run unit | ✓ [C26-protocol]

**C27** - The three other protocols and an unknown one answer 400 on create, update and listing; the generated model route answers 404 (AC 27, door 5)
Proof: run unit | ✓ [C27-create]
Proof: run unit | ✓ [C27-update]
Proof: run unit | ✓ [C27-listing]
Proof: run unit | ✓ [C27-generated-route]

**C28** - After saving with a typed key the stored row holds only the reference and no view carries the key (AC 28)
Proof: run unit | ✓ [C28]

**C29** - Same model id on two providers: each session's `request/context`, pressure and compaction use its own window; without one, the table default (AC 29, door 6)
Proof: run unit | ✓ [C29-two-providers]
Proof: run unit | ✓ [C29-compaction]
Proof: run unit | ✓ [C29-fallback]

### S5 - Screen

**C17** - No rows shows the empty state, whose button goes to the form (AC 17, door 4)
Proof: run front | ✓ [C17]

**C18** - The form is drawn from the model in the three rows, with placeholder, hint and the Models section buttons (AC 18, door 4)
Proof: run front | ✓ [C18]

**C19** - The protocol select shows four labels, only the first selectable, and typing an address does not change it (AC 19)
Proof: run front | ✓ [C19]

**C20** - Edit fills the form; save shows the new values and omits an untouched key (AC 20)
Proof: run front | ✓ [C20]

**C21** - Remove confirms naming pinned sessions; test and set default work from the list (AC 21)
Proof: run front | ✓ [C21-remove]
Proof: run front | ✓ [C21-test]
Proof: run front | ✓ [C21-default]

**C22** - Plugin off: the section opens, offers enabling, and calls no `/providers` route (AC 22)
Proof: run front | ✓ [C22]

**C30** - Fetch is disabled without an address; otherwise it sends the unsaved address, protocol and key and opens the dialog with search and select all (AC 30)
Proof: run front | ✓ [C30]

**C31** - Empty list: all checked; otherwise only the listed ones (AC 31)
Proof: run front | ✓ [C31-empty]
Proof: run front | ✓ [C31-existing]

**C32** - Confirm adds checked, drops unchecked listed, keeps unlisted rows and keeps user edits (AC 32)
Proof: run front | ✓ [C32-add]
Proof: run front | ✓ [C32-drop]
Proof: run front | ✓ [C32-unlisted]
Proof: run front | ✓ [C32-edits]

**C33** - "+ Add model" adds an empty row; typed rows save when the listing is unsupported (AC 33)
Proof: run front | ✓ [C33]

**C37** - One address rule for the handler and the server: the table of accepted, corrected and refused addresses, the field message, and the saved row (AC 37)
Proof: run unit | ✓ [C37-address]
Proof: run unit | ✓ [C37-refused]
Proof: run unit | ✓ [C37-server]
Proof: run front | ✓ [C37-form]

**C35** - A structure test finds the layout model with its two parts, the list and the handler, no page nor form component, and nothing of the screen left in the app (AC 35, door 4)
Proof: run unit | ✓ [C35]

### S6 - Data

**C23** - A saved default and a session naming `openai` are byte-unchanged after boot and a refused message, which answers 400 "is not configured" (AC 23)
Proof: run unit | ✓ [C23]

### S7 - Records

**C24** - `AGENTS.md`, `src/core/AGENTS.md` and `PARITY.md` name the plugin as owner of the provider adapter, with no vendor adapter, proven by the structure and parity suites (AC 24)
Proof: run unit | ✓ [C24]

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| one-way doors (6) | door 1 C10 C12 · door 2 C8 C9 C25 · door 3 C13 C15 · door 4 C17 C18 C35 · door 5 C16 C26 C27 · door 6 C29 | - |
| `POST /providers/models` statuses (4) | 200 C13 · 400 C14 · 403 C13 · 404 C13 | - |
| `GET /ai/providers` statuses (1) | 200 C1 | - |
| listing sources (4) | row C3 · env C4 · none C1 · vendor vars only C2 | - |
| listing outcomes (6) | ok C13 · 404 C14 · 405 C14 · 401 C14 · 403 C14 · timeout C14 | - |
| screen gestures (10) | add C18 · edit C20 · remove C21 · test C21 · set default C21 · enable C22 · fetch C30 · pick C32 · type C33 · protocol C19 | - |
| protocols (4) | openai-completions C16 · openai-responses C27 · anthropic-messages C27 · google-generative-ai C27 | - |
| addresses (3) | accepted or corrected C37 · http C37 · invalid C37 | - |
| startup assemblies (3) | server C10 · CLI/SDK C8 · plugin disabled C9 | - |

## Swept

- validation: C14, C27, C36, C37
- failure modes: C9, C14
- idempotency: existing - `ProvidersService.create` refuses a duplicate id (409)
- authorization: C6, C15, C27, C28
- concurrency: n/a - no new shared write; rows keep their current single-writer service
- data lifecycle: C16, C23, C26, C28
- dependency failure: C14
- state transitions: C9, C11, C25 (unbound, bound, unbound, bound)
- observability: existing - `ProvidersService` and `LlmSelector` log through `logCtx`, never the key

## Handoff

- **Settled mid-build:** no vendor adapter (door 2); only the registration of custom providers on the screen (C34 withdrawn); layout model instead of page and form component (door 4); one address rule (C37); the owner validates in the browser
- **Dispatched:** implementer - team delegate (orchestrator dispatches)
- **Boundary:** S1 to S6 committed; S7 (records) and the final gates follow
- **Abandoned:** static value import of core from the plugin (does not resolve from the built file)
- **Walked:** none: the click list for the owner is in `REPORT.md`
