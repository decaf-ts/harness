# Reviewer: the side panel, step B: the switch

Read `REPORT.md` (step B) and `workdocs/ai/reports/REPORT-side-panel-b.md` first, then `plan.md` and `checks.md` in this folder, "Re-review 2" of `REVIEW.md`, and the whole diff of the commits the report names. Others commit in the same branch: judge only those commits.
You change no code and commit nothing; your verdict goes at the end of `REVIEW.md`, under `# Step B`. Skills: the table `## Skills` of the plan, in its order.

## Steps (playbook refactoring)

1. Run the pin at the head; check out the pin commit and run it there too: green on both.
2. No behaviour change: any difference shown by the pin or the equivalence proof is a refusing finding.
3. A diff that does not make the code simpler anywhere is a note for the owner (not a refusal: it has no run proof).
4. Then the flow's review: `code-reviewer`, the gates of the flow's "Gates" section, the refusal rule of the session contract.

Here the pin is C15 and C21. Do not check out anything in this tree, where others work: the base is the baseline of `REPORT.md`; when you need to run it, use `git archive` of the commit into a temporary folder outside the repository. With the default settings nothing may differ; the three settings changed are new behaviour, and the criteria judge them.

## Look at this first

First the shape, then the tests. Answer each one with file and line.

- **One owner for each decision.** Is "whose tab is it" answered in one place, for open and closed tabs? Do the three settings live only in the state service, with no constant left beside them and no caller that decides by itself?
- **The switch is one commit** and the old folder is gone in it. Does somebody still reach an old registry, by a relative path, a string or an alias? Do the server, the application, the front-end specs, the Node tests and the lock file all resolve the plugin?
- **The specs of the users**: compare each with its version at the base. Every difference must be an import, a name, or the way the page is given. An expectation changed, a test deleted or weakened, a longer wait: refuse, unless it is flagged with a reason that you confirmed.
- **The Workspace as a page**: is it registered for the whole life of the plugin and taken back with it? Is `WorkspaceService` built by the first reading, and not inside a reactive context? Does a second page over it give the panel back when it leaves?
- **Criteria 1 to 3**, by tests of your own: two sessions of one page with different folders; a guest of a session in another workspace, with the panel closed; a rename with two pages with no workspace.
- **Settings**, by tests of your own: "open in a new conversation" with a conversation that exists, with one the person closed, with settings that arrive late, and in a narrow window; "close with the last tab" off with a panel opened only by a guest, with Close all in two panes, and in a hidden session; a smaller number of closed tabs.
- **First load**: does the light entry reach a component? Does `src/ui` take more than the registry?
- **Tests and rules**: did a structure rule get looser beyond the contract of `plugin-list`, the two entries in the test of the browser and the rows of the settings? Is something new in a table of pending work?
- **Documents**: does one still say that the panel runs in `src/ui`, or that the plugin is a reference? Is the ticket still open for "Open with"?
- **Excess**: a class, option, file or dependency the plan does not name.
- In the committed files: a secret, a private name, a path outside the repository, a line that names an AI, and `environment.ts` or work of others inside a commit.

## Gates

The `Build:` line and every proof of `checks.md`, one run at a time on the machine; look first whether somebody else is running tests. Builds allowed: `npm run build` and `npm --prefix plugins/side-panel run build`; put `src/frontend/src/environments/environment.ts` back after them.
The two whole suites: read the result in the report and run again only what failed there or what your findings touch. The baseline is in `REPORT.md`.

Forbidden: push, install, `rm -rf`, `git stash`, `reset`, `rebase`, `amend`, `checkout` or `restore`, a browser, `npm start`, writing in `node_modules`, stopping the ports 3080, 3480, 4210, 4270 and 6007 or a process you did not start, opening `.env*`, `.npmtoken` or `.token`. You do it yourself, with no other agent.

## Refusal

Refuse only with proof you ran: a behaviour of today that differs with the default settings, a criterion that is false or whose proof would pass if it were false, a gate green in the baseline and red by these commits, a caller that goes around the owner of a decision, a rule or an expectation made weaker. Sensitive data refuses by its presence.
Each finding: severity, file and line, what happens, how to see it, the smallest correction. A finding against `## Decision` goes back to the planner. What is outside this work, or was already so at the base, is reported apart and refuses nothing. How it looks is for the owner: list what he must look at.

End with `APPROVED` or `CHANGES REQUESTED`, the result of each gate, your tokens or `not available`, and as the last line `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
