# What `agents-talk` changes in the slices of Teams

Written 2026-12-29 before `plan.md`, and brought to the text of Teams of that same day (slices 4B, 4C, 5B and 13B included). One engine stays: `TaskFlowService` decides what an agent does next and is the only one that wakes a conversation. A request of one agent to another is one more kind of row of `harness_tasks`, never a second table or service. This spec starts after slice 8 of `usage-budgets`.

**Nothing in Teams has to be made otherwise for this spec.**

| Teams slice | What `agents-talk` adds later | What to make otherwise now | What does not change |
| --- | --- | --- | --- |
| 0 spike | nothing | nothing | all |
| 1, 4C board | the text "Waits for a paused agent" | nothing | all |
| 2 one owner (built) | kind `talk`; `answerOnly`, `endedBy`, `chain`, `chainDepth`; `waiting.on: "paused"` | nothing: additive | thread, claim, revision |
| 3 a task runs (built) | `continueRun` may serve another task of the same pair of conversations, and its event says which | nothing: additive | status line, queues, three failures |
| 4, 4B rules and times of a team | five numbers in the one settings row, one more card; `talk` gains the value `any` | nothing | the default of `talk`; phases, instructions |
| 5, 5W lead and wake | the tools `task_talk` and `task_code`; `plan` asks whether the caller may ask for code; one fixed line in `teamText`; the text of a main conversation beside it | nothing: the wake is by conversation already | one wake, its id, its queue; an archived lead is woken; a team at work is not deleted. After a rewind the cards move as today, and the talks are cancelled |
| 5B a person stops an agent | nothing: a talk is stopped by Cancel; a pause of the agent is another thing, asked after `stoppedBy`, and `tellNow` then answers `kept` | nothing | all |
| 6 conversation on the page | the composer shows the model of any conversation that has an agent, and offers no other | nothing | all |
| 7 section in the side menu | the section "Agents", and a group `agents` beside `orchestrations` in the paged list | nothing: the component `pinned` already takes `rows`, `titleKey`, `folded` and `testId`, and slice 2 here gives it one input more, `agents` | place and behaviour |
| 8, 9 folder, checks | nothing: a talk has none, and works in the folder of who asked | nothing | all |
| 10 reviewer | a review of a paused reviewer waits in `in_review`; `readsOnly` answers true also for an agent that only answers | nothing: the guard already asks `readsOnly` | verdicts, rounds; for a card asked by an agent with no card above it, `reviewed` follows the rules of a main task |
| 11 the person decides | its component that reads a conversation is drawn in the Workspace too, by one more slot | nothing | all |
| 12 questions | `mayTalk` takes `any` as `team`; in a talk the agent asks who asked it, in its answer. `TaskFlowService.ask` is of Teams: ours is `talk` | nothing | questions of tasks |
| 13 restart and stall | a talk cut twice ends and tells who asked, in place of waiting for the person | nothing | the twelve rules |
| 13B notes and checks | nothing: a talk leaves no notes; the check every 5 minutes reads it as any run | nothing | all |
| 14 budget | the same end for a talk at a cap | nothing | caps, gate |
| 15 graph | nothing | nothing | all |
| 16 team, usage, history | the cost of the talks below an orchestration | nothing: it counts by task | the views |
| 17 workflows | nothing | nothing | all |
| 18, 18B the calls that wait | a call to a paused agent is refused, and so is a workflow with one; its wake and its text of an answer serve a talk too | nothing | the kind `consult`, `SubagentService`, all its tests |
| 19 the program of this computer | nothing: `task_talk` begins with `task_` | nothing | all |
| 20 one list, documentation | this spec writes its own part in its last slice | nothing | all |

**Changes in code already built (slices 1 to 4): none asked now.** They are additive and are made by the slices of this spec.
