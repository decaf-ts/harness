---
author: claude-code/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
date: 2026-12-24
status: open
---

# Modlens accepts a private IPv4 address embedded in an IPv6 one

Found by the review of `91aa550` (`@decaf-ts/integrations`, the fix of `BUG-23-12-2026-10`). By reading the code, not run.

## Symptom

The egress rule of the plugin was a separate copy of the one of `@decaf-ts/integrations` and had the same gap. The details stay out of this file until
the fixed version is published.

## Closing condition

The code in this checkout is approved and delegates to `isBlockedAddress` of
`@decaf-ts/integrations/web`, but the published `@decaf-ts/integrations` 1.8.1 does not have the
fix yet. Close this bug only after the integrations release that carries the fix, when the root
`package.json`, `plugins/modlens/package.json` and `package-lock.json` ask for that version.
