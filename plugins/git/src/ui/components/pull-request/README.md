# pull-request

`DcfHarnessGitPullRequestComponent` (`ngx-decaf-harness-git-pull-request`): the dialog that reads
where the branch stands and creates its pull request. It is never placed in the template of the
session info box nor of the branch selector: `DcfHarnessGitPullRequestStore`
(`helpers/pull-request.service.ts`) creates it with the injector of the plugin, attaches it to the
application and appends it to `document.body` when the button opens it.

- Injects the store: `store.view()` is the state shown; `store.workspaceId()` is the workspace.
- Reads the state again when it mounts and when the base changes: the base field reads once after the
  person stops typing (`PULL_REQUEST_BASE_DEBOUNCE_MS`, 400 ms) or leaves the field, never at each key;
  while a base read is pending or on its way the confirm button is off. `Check again` reads again and
  shows the form when the state is ready.
- A blocking `code` is said in words with the command to copy when the table of the plan has one
  (`no-remote`, `remote-not-github` with a host, `gh-signed-out` with a host, `repository-not-found`,
  `behind`), made from the code and the validated `host` only. An unknown code falls back to a general
  text. Once the form was open, any blocking code the state read for a base answers is said at the base
  field and the form with what was typed stays.
- A ready state shows the host, the repository that receives the pull request, the base field, the
  branch, the commits to push with their total, the files not committed, title, description and draft.
  Confirm sends the eight confirmed fields plus title, description and draft as shown; its label says what it
  does: "Create PR" with nothing to push, "Push the branch and create PR" when `push` has no row,
  "Push 1 commit and create PR" or "Push N commits and create PR". While sending it is off and says
  so; a second use sends nothing.
- `Generate` asks `POST pull-request/suggest` with `from`, `head` and the present description and
  fills both fields; it is drawn only while `commitAiEnabled` is on (`GET suggest` `enabled`).
- Created: "Pull request #n created.", or "already exists" when `created` is false, with the link
  "Open PR #n" only when its address is `https://` on the confirmed host (`helpers/pull-request-link.ts`;
  another host renders plain text), and the box reads the state again. Refused: the code in words, the
  note that the commits were already pushed when `pushed` is true, and the texts stay; `changed`
  reads the state again and asks again. A failed state read says "The state could not be read. Try
  again." (never an invalid base), keeps the confirm off while the typed base differs from the view
  shown, and an invalid branch name is refused locally before any read.
- After the confirm button or "Check again" is taken away, the focus moves to the result link / close
  button or to the form's base field, never to `BODY`.
- Escape and Cancel close the dialog through the store; the focus goes to the control whose
  `aria-controls` names the session info box.

Spec: `pull-request.component.spec.ts`.
