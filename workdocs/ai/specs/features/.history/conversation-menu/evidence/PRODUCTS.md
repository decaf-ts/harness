# What the tools a user already has do

Read on 2026-12-26.

| | Claude Code, desktop and command line | Codex |
| --- | --- | --- |
| Open in | Split view or New window by the right button; the "..." menu has the installed editors and the file manager | not looked for |
| Rename | yes, in the title bar; `Ctrl+R` in the list of the command line | not looked for |
| Fork | `/branch`, `--fork-session`: a copy; the original stays | not looked for |
| Export | `/export` to a text file | not looked for |
| Archive | yes, with Unarchive; also by itself when the pull request ends | yes |
| Delete one conversation | not described in the pages read. A sweep removes transcripts after 30 days (`cleanupPeriodDays`), archived ones too; `claude purge` clears a project; `claude rm` of a background session leaves the transcript | the help says: archive first, then delete in Settings, "Archived chats"; it leaves the view at once. Users ask for a direct delete in the menu |
| Way back after a delete | none described | none described; the help says the servers remove it within 30 days |

Read for this plan: archive is the way back in both, and a delete has no bin described. Our delete is off by default and one step, behind a question; the sweep by age is not proposed.

Sources: <https://code.claude.com/docs/en/desktop> (read up to two thirds of the page), <https://code.claude.com/docs/en/sessions>, <https://help.openai.com/en/articles/20001333>, <https://community.openai.com/t/codex-app-needs-a-real-delete-thread-feature/1379288>. The two about Codex were read through search results, not opened.
