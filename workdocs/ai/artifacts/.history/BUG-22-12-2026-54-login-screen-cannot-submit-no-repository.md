---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Login screen cannot submit, no repository for LoginForm

Found on the browser walk of the git plugin.

**Symptom.** On `/login`, Sign in logs `No repository resolved for model LoginForm` and stays on the page. A token without upper case, digit and special character is also refused by the password rule of the field. The walk went around it: the token came from the client environment and the page was opened on `/home`.

**Start here.** `src/frontend/src/app/forms/LoginForm.ts`; the auth flow has a TODO in `app.component.ts`.
