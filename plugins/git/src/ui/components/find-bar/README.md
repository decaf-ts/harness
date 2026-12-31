# DcfHarnessGitFindBarComponent

`ngx-decaf-harness-git-find-bar`: Find in changes bar drawn over the diff list.

| Binding | Kind | Meaning |
|:--|:--|:--|
| `query` | model | search text, two-way bound with the panel |
| `current`, `total` | input | zero-based current match and total count; shows `n of m` or `0 of 0` |
| `openedOnly` | input | shows "Only opened files were searched" after a whole-scope 413 |
| `step` | output | `1` for Enter / next, `-1` for Shift+Enter / previous |
| `closeEvent` | output | Escape or close button |

The input takes focus when the bar renders; previous and next are disabled while total is zero.
The panel owns matching, expansion and scroll; the bar only emits.

The previous, next and close icon buttons use the kit tooltip `[ngx-decaf-tooltip]` and keep their
`aria-label` (no native `title`).

Spec: `find-bar.component.spec.ts`.
