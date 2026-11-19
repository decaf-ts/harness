# modlens runtime reference

How the decaf harness reads an image, which engines can run, and how a
failover is reported. There is no external launcher: the plugin is the engine.

## Input contract

`modlens_read_image` accepts one image per call.

1. **Resolve** the input: an http(s) URL is remote; a `file://` URL or a plain
   path is local.
2. **Load** the bytes: local files are stat-checked and read; remote URLs are
   downloaded with the SSRF guard (blocked hostnames, private/reserved v4 and
   v6 ranges, per-hop redirect validation, DNS pinning to the validated IP).
3. **Gate** the content: the image type is sniffed from the file header (PNG,
   JPEG, GIF, WebP, HEIC/HEIF `ftyp` brands). The extension and any
   `content-type` are never trusted. The 25 MB cap is enforced while streaming,
   not from `content-length` alone.
4. **Read** the bytes with the provider chain.

## Provider chain

Order comes from `MODLENS__PROVIDERS__ORDER`; a preferred
`MODLENS__DEFAULTS__PROVIDER` moves to the front. A provider is skipped when it
is disabled or unavailable:

- **Inline API providers** need an API key; the OpenAI-compatible provider also
  needs `baseUrl` and `model`.
- **Agent CLI providers** need their command on `PATH`.

`MODLENS__DEFAULTS__PROVIDER` pins one provider with no fallback. An unknown
name or a provider with no execution path is a configuration error, not a
silent skip.

## Inline providers

| Provider | Structured output |
| :-- | :-- |
| `gemini-api` | `responseJsonSchema` |
| `anthropic` | forced tool call with the vision `input_schema` |
| `openai` | `response_format` when `structuredOutput` is on |

Inline providers receive base64 bytes and the image media type. Remote URLs are
downloaded locally first, so a vendor never fetches an attacker-chosen URL.

## Agent CLI providers

| Provider | Command | Isolation |
| :-- | :-- | :-- |
| `antigravity-cli` | `agy -p <prompt> --dangerously-skip-permissions --output-format json --json-schema <schema> --model <m> --print-timeout <s>s` | throwaway cwd, 0600 image copy |
| `claude-cli` | `claude -p <prompt> --output-format json --json-schema <schema> --allowedTools Read --model <m>` | throwaway cwd, 0600 image copy |

Both spawn with an argv array, `shell: false`, `windowsHide: true`, an
explicitly constructed environment (runtime essentials only), and a
SIGTERM-to-SIGKILL backstop. The image is a real copy in a fresh temp
directory, never a hardlink.

## Schema check

Every provider answer goes through the portable vision-schema check before it
can count as evidence. `null` on an optional field is the same as omitting it
and is dropped. A structurally broken answer fails that provider and failover
continues; when no provider produces a valid answer the tool reports the
failures.

## Accounting

- `meta.attempts` — every provider tried this run, in order, with duration and
  the redacted failure.
- `meta.warnings` — failover notices. Relay them when the engine that answered
  would surprise the user.
- `meta.model` — the model of the provider that answered; `null` only when the
  provider never names one.
