# Storyboard user-guide run log

Generated: 2026-12-12T23:50:46.639Z

| Field | Value |
|:--|:--|
| Scenario | `harness-phase2-user-guide` |
| Steps | 227 |
| Engine status | **completed** |
| Steps walked | 227 |
| Live smoke | **ok** |

## Steps per chapter

| Chapter | Steps |
|:--|--:|
| ch0-boot | 6 |
| ch1-conversation | 2 |
| ch10-board | 6 |
| ch11-slash | 8 |
| ch12-features | 11 |
| ch13-with-ai | 6 |
| ch14-plugin-live | 11 |
| ch15-ui-shell | 40 |
| ch16-ui-extensions | 7 |
| ch17-ui-inbox-audit | 5 |
| ch18-ui-workspaces | 3 |
| ch19-ui-projects | 3 |
| ch2-plugins | 6 |
| ch20-ui-board | 3 |
| ch21-ui-graph | 1 |
| ch22-ui-studio | 3 |
| ch23-ui-features | 9 |
| ch24-ui-integrations | 1 |
| ch25-ui-hierarchy | 11 |
| ch26-ui-board-github | 2 |
| ch27-ui-terminal | 4 |
| ch28-ui-board-jira | 2 |
| ch29-residual-repairs | 10 |
| ch3-graph | 7 |
| ch30-g24c-drive | 2 |
| ch4-studio | 5 |
| ch5-hierarchy | 16 |
| ch6-agentic | 5 |
| ch7-creator | 10 |
| ch8-workflows | 8 |
| ch9-scoping | 14 |

## Image verification

- copied: 227

## Warnings

None.

## Reproduction

```bash
cd harness
npx tsx workdocs/user-guide/run-ui-guide-live-jira.mts
npx tsx workdocs/user-guide/build-ui-live-residual.mts
npx tsx workdocs/user-guide/build-ui-live-jira.mts
npx tsx workdocs/user-guide/build-ui-live-g24c.mts
```
