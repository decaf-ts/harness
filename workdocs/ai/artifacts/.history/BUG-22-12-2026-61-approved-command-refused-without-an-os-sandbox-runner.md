---
author: claude/sonnet-5.6
session: 4df26956
date: 2026-12-22
---

# An approved command is refused when no OS sandbox runner is enabled

**Symptom.** With the default plugins (no `sandbox-bwrap`), in the modes "Use agent permissions" and "Accept edits"
the page asks to approve a `shell` call, the user clicks "Allow once", and the tool answers
`[SANDBOX_UNAVAILABLE][503] the sandbox runner reported "partial" enforcement for the confined mode "workspace-write"`.
The mode menu says the opposite: "Commands are not isolated on this server: they run only after you approve them."
"Auto-approve" is expected to behave the same (same sandbox mode); only its denial was run.

**Cause.** The presets set the sandbox mode `workspace-write`; `assertSandboxEnforced`
(`src/core/tools/SandboxPolicy.ts`) refuses a confined mode that no runner enforces, approval or not.
`tests/integration/server/permission-mode-http.test.ts` covers only the refused command.

**With `@decaf-ts/harness-sandbox-bwrap` enabled** the approved command runs `os-enforced` in every mode.

**Decision for the owner.** Run an approved command unconfined on such a server, enable `sandbox-bwrap` by default,
or keep the refusal and change the menu text.

**Resolution (2026-12-22).** The owner kept the refusal: approving an ordinary call does not change it.
`shell` and `job_create` may ask to run that one call wider (`sandbox_permissions`, `justification`);
the user approves it, the prompt says when it runs without isolation, and the menu text was corrected.
