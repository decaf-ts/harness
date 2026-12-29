# Projects page: what must not be lost

- Date: 2026-12-29
- `P` is the product plan, `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, by section. `I` is the image `projects`. `T` is `workdocs/ai/specs/features/teams/COVERAGE.md`. The last column is a slice of `plan.md`, a named spec, or the reason why it does not fit.

| Item | Where | State in the code today | Lands in |
| --- | --- | --- | --- |
| Destination Projects with its address | P 4.1, 4.4 | page drawn, no route (`plugins/projects/src/ui/plugin.ts`) | S4, S5 |
| Projects list: cards with health, active runs, spend, open tasks, failing checks | P 5.3 | cards drawn, numbers added in the browser from the calls in memory | S3, S4 |
| Search, create, import | P 5.3 | search and create drawn; no folder from the disk | S4 |
| Project overview: numbers, last conversations and tasks, folders, team, integrations, budget | P 5.3 | absent | S3, S5 |
| "Pinned workspaces" of a project | P 5.3 | absent | S5: all its folders are listed, the main one first; a project has few |
| Settings: general, keys, integrations, budget, defaults, danger zone | P 5.3 | description, branch, folder, visibility; two panels of keys and integrations, undrawn | S6 |
| Settings: members and roles | P 5.3 | there are no accounts | does not fit: one person uses the program; agents are listed (S4) |
| Defaults: model and guard | P 5.3, I | absent | S6 |
| Defaults: theme | P 5.3 | the theme is of the application | does not fit: a page shows many projects at once |
| Switch of projects, keeping the present view in the address | P 5.3, 5.3.1, I | absent | S5 |
| Switch of projects in the rail | P 5.3 | the menu is the one of the library | list and field of the page (S4, S5), by `SCREENS.md` |
| Four numbers of the portfolio | P 5.3.1, I | four others | S3, S4 |
| Cross-project activity, by period and agent | P 5.3.1, I | five columns, no filter | S3, S4 |
| Everything of a project apart: folders, tasks | P 5.3.1 | task and folder of another project refused | S1; `teams` S2 |
| Everything of a project apart: conversations and calls | P 5.3.1 | an ordinary conversation has no project | S1 |
| Everything of a project apart: keys, integrations | P 5.3.1 | keys by project exist and ordinary conversations do not ask them | S6 |
| Everything of a project apart: budgets | P 5.3.1 | stored by project | `usage-budgets` S1, S2 |
| Everything of a project apart: columns of the board | P 5.3.1 | - | `board-columns` |
| Everything of a project apart: agents | P 5.3.1 | agents are of the installation and work in teams | does not fit: the same agent works in many projects; the owner put teams over projects (`T`, section 4) |
| A task never mounts a folder of another project | P 5.3.1 | `TaskService.assertProjectWorkspace` | S1, with many folders |
| Pause and resume all runs | P 5.3.1 | absent | S2, S4; many at once S7 |
| Archive | P 5.3.1 | absent | S2, S6, S7 |
| Export usage | P 5.3.1, I | absent | S7; the calls one by one, `usage-budgets` S6 |
| Rotate secrets of a project | P 5.3.1 | a project keeps references | the reference is changed in the panel (S6); many at once does not fit, since no secret is stored in the project |
| Views: portfolio spend, open tasks, needs attention | P 5.3.1, I | dead text | S5 |
| A paused project keeps history to read; resuming is one switch and is kept in the log | P 5.3.1 | absent | S2, S4, S6 |
| Budget of the project with its alert | I | absent | S4, S6; the window `usage-budgets` S4 |
| Unassigned: whole page kept for later | T 1 | - | this spec |
| Search in the command palette, commands `nav.projects` | P 4.3, 7.6 | the palette is undrawn | does not fit here: no page has it today; it belongs to the shell |
| Board scoped by project | P 11.3 | scope "Whole project" | `teams` S1; the page leads to it (S5) |
