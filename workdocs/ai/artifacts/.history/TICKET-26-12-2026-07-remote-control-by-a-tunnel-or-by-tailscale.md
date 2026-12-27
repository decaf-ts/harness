---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "plugins/remote delivers QR/PIN entry, Tailscale and Cloudflare named and temporary tunnels, access choice and session info line."
---

# Ticket: remote control of the harness, by a tunnel or by Tailscale

Requested by the owner on 2026-12-26: use the harness of this computer from another device. In the queue it comes after the pull request of the git plugin (`TICKET-26-12-2026-06`), or earlier in parallel when nothing collides.

## Wanted

- The same behaviour that the owner's reference application has, with its access by QR code and PIN.
- Two ways to connect: a Cloudflare tunnel, as there, and **Tailscale**, which is new.
- A plugin of its own. The floating box of the session info (`TICKET-26-12-2026-05`) then gains the line that turns it on and off.

## To treat in the spec

- **License.** Part of the reference code derives from a GPL-2.0 project, and this repository is AGPL-3.0. That part is not copied: the spec describes its behaviour and it is written again. What the owner's own team wrote, and MIT parts with their notice, can be copied; the spec says which file is which.
- **Trust.** A server that listens on this computer only takes approvals and a wider mode as they are when no credential is set (`AGENTS.md`, decision 15). A request that comes from outside must never pass as a local one.

The spec is written with `spec-lean`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
