---
author: claude-code/glm-5.3-flash
session: usage-and-claude-cli-closing
date: 2026-12-23
priority: low
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Profile state of the CLIs goes stale against the login of the machine

Found on 2026-12-23 during the closing pass of the `claude-cli-provider` spec, from REVIEW-H notes 1
and 2 and REVIEW-I note 2. Not started: the closing pass only files it.

## What is missing

Three places where the stored view of a profile can disagree with the real login of the machine
(`plugins/providers/src/cli/backend/services/CliProfiles.ts`, `CliConversations.ts`):

1. The creation order of profiles rests on the id — `p` + base36 stamp + random hex — and `rows()`
   sorts with `localeCompare` (about line 443). Lexical id order equals creation order only while
   stamps keep one base36 length (until about 2059) and while `localeCompare` agrees with
   code-point order for `[0-9a-z]`. A plain `<` compare would make the claim unconditional;
   criterion 37's "the later one is repeated" leans on this order.
2. `requireUsable` takes the earlier profiles' logins from their last known row state (about lines
   423-426): a profile that signed out after its row was written still counts as repeated until its
   state is asked again.
3. A kept conversation process continues on the profile's earlier login for up to 10 idle minutes
   after a re-login with another account; `use` compares the conversation's profile id, not the
   account behind it. Including the account in the process signature costs one status question per
   message.

## What stands in its place

The error of a repeated profile names both profiles, so nothing is silent; the gaps are bounded
(10 idle minutes) or far away (2059).

## Where to start

`rows()` and `requireUsable` in `CliProfiles.ts`; the process signature in `ClaudeProcess` /
`CliConversations` for the account.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
