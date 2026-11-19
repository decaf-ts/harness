# Configuring modlens in the decaf harness

modlens is configured through the harness environment
(`Environment.accumulate`, group `modlens`). Nested `__` segments map to the
configuration object. Configuration is immutable at runtime: restart the
harness after a change.

## Defaults

| Variable | Default | Meaning |
| :-- | :-- | :-- |
| `MODLENS__ENABLED` | `true` | Master switch. `false` unregisters the tool, skill and prompt section. |
| `MODLENS__ALLOW_REMOTE_IMAGES` | `true` | Allow http(s) image inputs. Local paths always work. |
| `MODLENS__DEFAULTS__PROVIDER` | empty | Preferred provider. Empty means the provider order decides. |
| `MODLENS__DEFAULTS__MODEL` | empty | Model for the first provider tried. Failover providers run their own default. |
| `MODLENS__DEFAULTS__TIMEOUT_MS` | `180000` | Per-provider deadline. |
| `MODLENS__DEFAULTS__MAX_IMAGE_BYTES` | `26214400` | 25 MB cap on local files and remote downloads. |

## Providers

`MODLENS__PROVIDERS__ORDER` is a comma-separated provider order. The default is
`gemini-api,anthropic,openai,antigravity-cli,claude-cli`.

### Gemini API (free key)

```bash
MODLENS__PROVIDERS__GEMINI_API__API_KEY=<key>
MODLENS__PROVIDERS__GEMINI_API__MODEL=gemini-3.6-flash
MODLENS__PROVIDERS__GEMINI_API__BASE_URL=https://generativelanguage.googleapis.com
```

### Anthropic API

```bash
MODLENS__PROVIDERS__ANTHROPIC__API_KEY=<key>
MODLENS__PROVIDERS__ANTHROPIC__MODEL=claude-haiku-4-5-20251001
MODLENS__PROVIDERS__ANTHROPIC__BASE_URL=https://api.anthropic.com
```

### OpenAI-compatible endpoint

There is no default endpoint; set all three.

```bash
MODLENS__PROVIDERS__OPENAI__API_KEY=<key>
MODLENS__PROVIDERS__OPENAI__BASE_URL=https://your-gateway/v1
MODLENS__PROVIDERS__OPENAI__MODEL=<model>
MODLENS__PROVIDERS__OPENAI__STRUCTURED_OUTPUT=true
```

`STRUCTURED_OUTPUT=true` asks the gateway to enforce the vision JSON schema.
Gateways that reject `response_format` should set it to `false`; the runtime
schema check still runs.

### Antigravity CLI (default agent engine)

Install the Antigravity CLI and sign in once; modlens rides that login.

```bash
MODLENS__PROVIDERS__ANTIGRAVITY__ENABLED=true
MODLENS__PROVIDERS__ANTIGRAVITY__COMMAND=agy
MODLENS__PROVIDERS__ANTIGRAVITY__MODEL=gemini-3.6-flash-low
```

The CLI runs with a fixed argv, no shell, a scrubbed environment, and a
throwaway working directory holding only a 0600 copy of the image.

### Claude Code CLI

```bash
MODLENS__PROVIDERS__CLAUDE_CLI__ENABLED=true
MODLENS__PROVIDERS__CLAUDE_CLI__COMMAND=claude
MODLENS__PROVIDERS__CLAUDE_CLI__MODEL=haiku
```

The Claude CLI is limited to the `Read` tool and the same throwaway-working-
directory isolation.

## Tool, prompt and skill

| Variable | Default | Meaning |
| :-- | :-- | :-- |
| `MODLENS__TOOL__NAME` | `modlens_read_image` | Model-facing tool name. |
| `MODLENS__TOOL__REQUIRES_APPROVAL` | `false` | Route every read through the harness tool guard. |
| `MODLENS__PROMPTS__ENABLED` | `true` | Register the `modlens:vision-bridge` prompt section. |
| `MODLENS__SKILLS__ENABLED` | `true` | Register the bundled `modlens` skill. |

## Secrets

API keys are read from the environment block above. They are redacted from
every error and attempt record before the text reaches a tool result, the
session log or a model context. Do not put a key in `extraBody`, a test
fixture, or an issue comment.
