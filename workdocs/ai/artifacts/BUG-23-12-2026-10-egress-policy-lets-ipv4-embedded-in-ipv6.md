---
author: claude/claude-opus-5-6
session: not available
date: 2026-12-23
---

# The shared egress policy lets a link-local IPv4 address through when an IPv6 form embeds it

## Context

Found on 2026-12-23 while reviewing the providers commits `db2f9da3`, `8d3e83f6` and `13ed7d3a` (`DECAF-895`). It is older
than those commits and belongs to the library `@decaf-ts/integrations`, not to the providers plugin.

## Symptom

With an empty allowlist, `resolveEgressTarget` (`node_modules/@decaf-ts/integrations/lib/esm/web/egress.js`) accepts:

- `https://[64:ff9b::a9fe:a9fe]/v1` (NAT64 form of `169.254.169.254`)
- `https://[::a9fe:a9fe]/v1` (deprecated IPv4-compatible form)

A provider connection test also accepts `http://[2002:a9fe:a9fe::]/v1` (6to4 form). The IPv4-mapped form
(`[::ffff:169.254.169.254]`), the decimal, hex and octal forms are refused.

The policy was run with a check of the address only; no request reached a metadata server. Whether one does depends on the
network: NAT64, 6to4 or IPv4-compatible routing has to exist on the host.

## Where to start

`isBlockedAddress` in `node_modules/@decaf-ts/integrations/lib/esm/web/allowlist.js`: read the IPv4 address embedded in
`64:ff9b::/96`, `2002::/16` and `::/96` and judge it with the IPv4 rules. The fix goes in the library repository.

## Status on 2026-12-24

Fixed in the library: commit `91aa550`, branch `fix/egress-embedded-ipv4`, reviewed, not pushed nor published. The harness `node_modules` holds that build for now; the next `npm install` can bring 1.8.1 back. Close this bug when the harness depends on the published version.
