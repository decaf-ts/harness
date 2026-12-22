---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-22
---

# TICKET: feature - onboarding on the first run, which collects the first settings

Idea of the owner on 2026-12-22, **for later, not now**. Needs a plan reviewed by the owner before the code.

## Current situation

- A fresh install starts with DeepSeek as the built-in and default provider, listed even with no key
  (`src/core/llm/LlmSelector.ts:76`, `src/core/config.ts:134`, `src/shared/llm/models.ts`).
- Nothing in the application leads a new user to configure a provider.
- Most of a first version was already built by tiago, and its screen was later removed: see the next section.

## What tiago already did (read in the code on 2026-12-22)

Two commits of 2026-12-15: `b901f831` (server) and `58db35df` (screen). Read the screen with
`git show 58db35df:src/client/app/pages/providers/first-provider.page.ts`.

**The flow of the screen**
- It was the page of the empty path (`/`), so it was the first thing to open. States: checking, needs a provider, error with Retry,
  redirecting.
- It showed itself only when the list of providers was empty. With one provider, or with the `providers` plugin off (or answering 404), it
  went straight to the chat.
- "Step 1 of 4": provider, project, workspace folder, session. Only the provider was done in the page; the other three were links to
  the screens of projects and workspaces. It kept no progress and had no language, theme or plugins step.
- The provider form was the existing manager, opened by itself, with the credential required and `pdm.ai` filled in.
- Saving: creates the provider, sets it and its first model as the default, goes to the chat. If the provider is saved and the default
  fails, it says exactly that and stays on the page.

**What is still in the repository**

| Part | State |
|:--|:--|
| Server: the key is encrypted, tied to the organization, never sent back, rotated on update; default provider and model kept after a restart (`plugins/providers/src/services/ProvidersService.ts`, `src/core/credentials/secretStore.ts`, `src/core/scoping/`) | In use |
| Routes of providers: list, create, change, remove, test, read and set the default (`plugins/providers/src/http/ProvidersController.ts`) | In use |
| The form (`src/ui/harness/providers/harness-provider-manager`), with `autoOpen`, `requireCredential`, `initialDraft` and `successMessage`, the inputs the page used | In use, ready for it |
| Texts `harness.firstProvider.*` in en and pt | There, used by nobody. The pt ones are in the Portuguese of Portugal and name `pdm.ai` |
| Integration tests `provider-credential-onboarding` and `first-run-persistence` | There |
| Browser test `tests/e2e/saa-4622-first-open-flow.e2e.ts`, its config and two servers | There, but it opens the old client (`dist/client/browser`, `/providers`, `/chat`), which no longer exists |
| The page and its 9 unit tests | Removed in `c252eed2` (2026-12-17). Good source of cases: `git show 58db35df:tests/unit/client/providers/first-provider-page.test.ts` |

**What to reuse and what to change**
- Reuse: the condition to appear, the form with its inputs, the order save, default, continue, the separate message when only the default
  fails, and the unit cases.
- Do again: the screen itself (native elements, `styles` in the component and class names that the present rules forbid), the steps, which
  become real ones and not links, and the browser test.
- Check first: the condition depended on the `providers` plugin being on. If it is off in a fresh install, the onboarding would never
  show.

## Wanted

- The first run opens an onboarding that collects the initial data. **The provider is one of the steps** (owner).
- A provider is listed only when it is configured, with a key or an address. None is the default out of the box. DeepSeek becomes one
  among the others; who has its key keeps using it.
- The data goes to the settings that already exist, through their own models and services: no second place for the same data. A key goes
  to the credential store only.

## To decide with the owner, in the plan

- The other steps. Proposed: language, theme, first workspace, approval mode of new conversations, plugins to turn on.
- Which steps can be skipped, and what the application shows with no provider (proposed: it opens, and the composer says that a provider
  is missing, with a link).
- Existing installs: proposed, no onboarding when a provider is already configured; a way to open it again from the settings.

## Depends on

The provider change (listed only when configured, no default) is NOT part of this ticket: the owner ordered it before, on its own.
The language step needs a way to change the
language, which does not exist yet (`src/frontend/src/app/app.config.ts:68`).
