# Follow a pull request: what must not be lost

- Date: 2026-12-29. Method: reading of the sources; nothing was run.
- `P` is the product plan, `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section; `F` is the orchestration of the fork, read only; `T` is `workdocs/ai/specs/features/teams`. `S` and a number is a slice of `plan.md`.

## 1. From the product plan and its images

| Item | Where | State today | Lands in |
| --- | --- | --- | --- |
| Task linked to its pull request | P 5.7.2, "PR linking" | the address is in the thread (T 11) | S2 (on the task), S4 (card and drawer) |
| Checks of the site on the task | P 5.7.2, "checks" | none | S1, S3, S4 |
| Evidence of the work in the drawer | P 5.4, image `board` | checks and verdicts of the program (T 11) | S4, a section of the pull request before them |
| State pill of a card | image `board`, "ready", "1 P1" | badge of the waiting (T 3) | S4 |
| "2 reviewers, 1 unresolved" on a card | image `board` | none | S4: the decision and what is kept for the person say what has to be done; the two counts are not drawn, the link leads to them |
| Issue and pull request chosen as a source of the board, label filters | P 5.7.2 | the board sources | spec `board-columns` |

## 2. From the orchestration of the fork

| Item | Where | Lands in |
| --- | --- | --- |
| Reading of number, state, draft, decision, conflict, checks, reviews and comments at an interval | F delivery | S1, S2. Draft is not kept: nothing branches on it |
| A failure of one does not stop the others | F delivery | S2 |
| Failed checks sent with name, conclusion, address and the last 20 lines, once for each commit and set of failures | F reactions | S3, criterion 20 |
| The log only of the checks of the site itself | F delivery | S1, criterion 4 |
| Comments of lines not solved, not of the author, once for each text, three times at most | F reactions | S3, criteria 21 and 22; better: the first comment of the author counts, since he is the person |
| Review that asks for changes, once for each text | F reactions | S3 |
| Conflict with the base told once, until it is gone | F reactions | S3, criterion 26; better: the program brings the base in, and wakes a model only when it conflicts |
| Held while the worker waits or is blocked, dropped when no longer true | F reactions | S3, criterion 25: it is read again, so nothing is held |
| What was told survives a restart | F reactions | S3, criterion 20 |
| Merged on the site: the task ends when the worker rests, its folder is cleaned, a folder with something to lose stays | F reactions | S2, criteria 11 and 12 |
| Closed without a merge: nothing more is told | F reactions | S2, criterion 13; better: the person is told |
| Switch "correct pull requests by itself" and the interval in seconds | F settings | S2, criterion 40; three choices in place of two |
| Never merges and never forces a push | F delivery | S1, criterion 32 |
| "Connect GitHub" state, with its reason | F delivery | S4, criterion 35 |
| The worker pushes by itself | F prompts | S3, criterion 27: the program pushes, after the checks and the reviewer |

## 3. From the teams spec

| Item | Where | Lands in |
| --- | --- | --- |
| Failed checks, comments, conflicts and the merge of an open pull request | T `plan.md`, out of scope | S3, S2 |
| Taking away the folder and the branch after the merge, by the choice of the person | T `plan.md`, out of scope and criterion 170 | S2, criterion 11 |
| Bringing the base up to date from the remote | T `plan.md`, out of scope | S2, criterion 43; S3, criterion 26 for the folder of the task |

## 4. The use, step by step

| Step | What may go wrong | Answer |
| --- | --- | --- |
| the approval | two approvals at once | one sends, the other is refused: S2, "two approvals at once send once" |
| the opening | the server stops after the site made it | the next approval finds the same one: S2, "an approval cut after the site made the pull request finds the same one" |
| the reading | host off, signed out, `gh` absent, git plugin off | criteria 5, 16, 19, 35 |
| the reading | hundreds of checks | 5 pages of 100, and one result for each name: criterion 2 |
| the reading | hundreds of comments | the 100 last ones; the drawer draws the 20 newest that were kept and says how many more: S4 |
| the telling | several things at once, or an agent at work | criteria 24 and 25 |
| the telling | the model of the lead does not start | the task is blocked and says it (T 5W); Try again goes on, and the message is in the conversation |
| the telling | the person stopped the agent | nothing starts it (T 5B); told after he releases it: S3 |
| the correction | it never serves | criterion 28 |
| the correction | the cap of the budget | the gate of T 14 stops the run as any other; the task says it |
| the sending | the server stops in the middle | criterion 15 |
| the sending | somebody else pushed, merged or closed | criteria 29, 12, 13 |
| the wait | the task is cancelled, or finished by hand | criteria 17 and 18 |
| the wait | the conversation of the lead is archived | the tasks go on (T 5W, part 6) |
| the wait | the conversation is deleted for good | its open tasks are cancelled (T 5W, part 6): criterion 17 |
| the wait | the conversation is rewound | the tasks go to the new one (T 5W, part 6) |
| the wait | the folder is removed by the settings of the worktrees | criterion 42; removed by hand, it does not hold the end: S2, "a folder that is gone does not hold the end" |
| the wait | the base is changed on the site | the present one is brought in: S3, "a base changed on the site is the one brought in" |
| the end | one squashed commit, branch deleted on the site | criterion 11 |
| any | a limited device | criterion 41 |
| any | a stranger writes orders in a comment | criteria 23 and 33 |
| any | two servers on one data root | only the one that owns it begins (T 13, `ownsData`): S2, "before begin nothing is read" |
