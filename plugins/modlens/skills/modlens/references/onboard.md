# First use

Inventory the machine before suggesting anything. Do not ask the user for a key
until one is needed by the chosen engine.

## 1. What already works

- A configured inline key (`GEMINI`, `ANTHROPIC`, or `OPENAI` group under
  `MODLENS__PROVIDERS__*`).
- The Antigravity CLI: `agy` on `PATH`, signed in once.
- The Claude Code CLI: `claude` on `PATH`, signed in once.

The harness skips an engine that is disabled or unavailable; the tool's error
lists what was missing when every engine is unavailable.

## 2. Choose

- **No account, no card:** Gemini API free key from
  https://aistudio.google.com, then
  `MODLENS__PROVIDERS__GEMINI_API__API_KEY=<key>`.
- **Already use Claude Code:** keep `claude-cli` and sign in with `claude`.
- **Already use Antigravity:** keep `antigravity-cli` and sign in with `agy`.
- **Have a gateway:** configure the OpenAI-compatible provider with all three
  of key, base URL and model.

Configure only what the user chose. `references/configure.md` has every key.

## 3. Verify

Ask for a small image path and read it once. Confirm which provider answered
from `meta.attempts`. A failover warning means the preferred engine was not
usable; report that instead of silently accepting the substitute.
