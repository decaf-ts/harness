# Review of the git screens: result

One round, `CHANGES REQUESTED`; every refusing finding was fixed. The fixes are listed in `../REPORT.md` ("Client lane and closing").

| Finding | State |
| --- | --- |
| A blank line alone on one side of a hunk was not drawn | fixed |
| Worktree removal did not say what is lost and dropped the server warning | fixed |
| The change stream never connected again | fixed |
| Native controls where the library has one | fixed: checkbox and text buttons; rows, folds and menu items stay native |
| Example repositories named in versioned files of the feature | fixed |

## Notes left as they are

- A change of only the final newline draws an unchanged row and its note.
- Git diffs are not masked, only session operations are; Markdown reading loads external images.
- The session and commit-rows components have no spec of their own.
