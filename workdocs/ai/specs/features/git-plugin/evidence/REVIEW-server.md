# Review of the git plugin, server side: result

Two rounds, both `CHANGES REQUESTED`; every refusing finding was fixed. The fixes and their tests are listed in `../REPORT.md` ("Fix round 1", "Fix round 2", "Client lane and closing").

| Finding | State |
| --- | --- |
| A subfolder workspace wrote to the wrong file | fixed: git runs at the top of the selected checkout |
| Removal without force deleted untracked files | fixed |
| Read routes ran programs named by the repository configuration | fixed, except `filter.*`: documented limit, awaiting the owner |
| A raw `Error` was thrown | fixed |
| A detached HEAD lost commits on removal | fixed |
| The confirmation named the wrong loss | fixed: each loss is named |
| `core.worktree` moved the routes out of the workspace | fixed, a repository above included |
| Lint errors in the tests | fixed |

## Still open, not refusing

- A preview ticket opens any file of the workspace and never expires (at most 64, gone when the plugin stops); `.git` paths are refused.
- The local-only check uses the socket address: a reverse proxy on the same machine makes every caller local.
- `.gitignore` or the worktree folder as a link is followed out of the repository.
- Unstage all during a merge clears the merge state; a conflicting revert or cherry-pick has no abort route.
- Repository roots are cached 60 s, the empty answer included.
- From a subfolder workspace the routes reach the whole repository.

Not checked by the review: Windows, submodules, a repository mid-rebase, the worktree tool live.
