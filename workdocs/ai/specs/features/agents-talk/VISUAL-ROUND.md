# Agents that talk - visual round

No screen was seen in this slice; this is the owner's browser round, one line each.

1. `/workspace/<id>` side menu: the section "Agents" sits between Pinned and Orchestrations, folds, opens "Talk to an agent" (search a name, choose one) and "New room"; a row shows working, waiting, resting or paused; with 7 conversations 5 show and "Show more" shows all.
2. `/workspace/<id>` side menu, agent row: its model appears disabled in the composer (no other model is offered); "Talk" in the agent settings opens the main conversation in the last workspace, disabled with none.
3. `/workspace/<id>` main conversation: write to the agent, publish a new agent version and write again; the answer uses the new version and the approval mode chip stays as it was.
4. `/agents` agent head: pause with a reason; the head, the list and the side menu row show paused with why and since when; the agent does not change or gain a version; write to its main conversation and it still answers.
5. `/agents` agent head: press resume; each task, review, wake or call that waited starts once.
6. `/agents` > Limits: the five chain numbers are there, save, answer back; enter 0 or 11 for depth and see the 400 naming `chainDepth`.
7. `/agents` > Agent > Tools & permissions (or agent form): the "May ask for code" switch is on for a lead and off for a leaf; turn it off and `task_code` is refused with the reason.
8. `/workspace/<id>` main conversation: ask the agent something that makes it call `task_talk`; the tool row names the asked agent and what was asked, and the notice shows the answer; the box lists the open talk with its time and Stop.
9. Tool row of `task_talk`: "Open the conversation" opens a read-only window with the asked agent's conversation, following it while it works; no composer; a missing task says it cannot be read and offers "Try again".
10. Conversation that asked, while the asked agent asks for approval: the approval dock shows the asked agent name first and the row in the side menu shows waiting.
11. Stop in the conversation with a running turn: its talks stop too, the box empties and nothing starts again.
12. `/workspace/<id>` side menu "New room": open room, empty text says to name an agent with `@`; write `@<agent>` and it answers in the room with its name and hour over the message; a second named agent answers after it and reads the first.
13. Room with nobody named: the chosen "Who answers" agent answers, else the first member; with nobody in a room the message is refused and nothing is stored.
14. Room `...` menu: "Agents in the room" lists members and takes one out; "Who answers when nobody is named" marks the lead or first member; a deleted agent shows as deleted and can be taken out.
15. Room composer: no model selector; the approval selector is the ceiling of the agents; write a message naming a paused agent (`409`) and one in an empty room (`400`); its text stays in the composer with the reason.
16. Room with an answering agent: Stop ends the round; a failed answer shows as that agent's failed answer and the next member answers.
17. `/workspace/<id>` archived list: an archived main conversation is absent from the side menu and present in the archived list of settings; opening its agent brings it back (another conversation only after deletion).
18. Settings > Agents > Limits: the five chain numbers refuse a next request with the literal text when reached; writing in the conversation that began the chain starts a new chain with the counts at zero.
