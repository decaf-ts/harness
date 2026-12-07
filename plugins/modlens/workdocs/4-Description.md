### Description

Vision bridge for the decaf harness: typed image evidence from local files and SSRF-guarded remote URLs through inline API providers or agent CLIs, plus the modlens skill

Vision bridge for the decaf harness, ported from upstream `@liustack/modlens`
3.27.5 (`SAA-2057`, verdict CLEAN; capability-surface port only).

- **Tool:** `modlens_read_image` accepts a local path or an http(s) URL and
  returns typed evidence: summary, layout outline in reading order, full
  transcription, semantics, and uncertainty.
- **Providers:** Gemini API, Anthropic API, OpenAI-compatible endpoints,
  Antigravity CLI and Claude Code CLI. The chain fails over and reports every
  attempt with a redacted error.
- **Input gates:** magic-byte type sniffing, a 25 MB streaming cap, and an
  SSRF guard (private/reserved ranges, redirect re-validation, DNS pinning) on
  every remote download.
- **Agent isolation:** agent CLIs run in a throwaway cwd with only a 0600 copy
  of the image, fixed argv, no shell, and a scrubbed environment.
- **Skill:** the bundled `modlens` skill explains when to call the tool and how
  to configure providers.

Configuration is `Environment.accumulate` under the `modlens` group
(`MODLENS__PROVIDERS__*`, `MODLENS__DEFAULTS__*`, `MODLENS__TOOL__*`). Loading
is allowlist-gated by `PluginLoaderService`; see `AGENTS.md` for the binding
security invariants and dropped upstream surface.
