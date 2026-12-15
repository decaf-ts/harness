// SAA-4566/SAA-4572 — pure projection of chat-session graph involvement.
//
// `projectSessionInvolvement` is framework-free: it folds the durable session
// log plus the optional `rootTaskId` context into the single `involved` gate
// the shell, inspector and workflow panel use to decide whether the graph
// surfaces render. A normal conversation that only used ordinary tools stays
// uninvolved; workflow/team lifecycle events, workflow/team tool calls, an
// explicit backend flag or a task-subtree root mark it involved.
import type { InvolvementEvent } from "../../../../src/client/app/pages/chat/session-involvement";
import { projectSessionInvolvement } from "../../../../src/client/app/pages/chat/session-involvement";

function event(
  type: string,
  payload: Record<string, any> = {},
): InvolvementEvent {
  return { type, payload };
}

function toolCall(name: string): InvolvementEvent {
  return event("tool/call", { call: { id: `call-${name}`, name, args: {} } });
}

describe("projectSessionInvolvement", () => {
  it("leaves an empty log uninvolved", () => {
    const result = projectSessionInvolvement([]);
    expect(result.involved).toBe(false);
    expect(result.workflows).toBe(false);
    expect(result.teams).toBe(false);
    expect(result.reasons).toEqual([]);
  });

  it("leaves a normal conversation that only used ordinary tools uninvolved", () => {
    const result = projectSessionInvolvement([
      event("user/message", { content: "Read the file" }),
      toolCall("read_file"),
      event("tool/result", { call: { id: "call-read_file", name: "read_file" } }),
      event("assistant/message", { message: { content: [] } }),
      event("turn/end"),
    ]);
    expect(result.involved).toBe(false);
    expect(result.workflows).toBe(false);
    expect(result.teams).toBe(false);
  });

  it("marks workflow lifecycle events involved", () => {
    const result = projectSessionInvolvement([event("workflow/start")]);
    expect(result.involved).toBe(true);
    expect(result.workflows).toBe(true);
    expect(result.reasons).toContain("workflow/start");
  });

  it("marks team lifecycle events involved", () => {
    const result = projectSessionInvolvement([event("team/spawned")]);
    expect(result.involved).toBe(true);
    expect(result.teams).toBe(true);
    expect(result.reasons).toContain("team/spawned");
  });

  it.each([
    ["team_run", "teams"],
    ["team_task_create", "teams"],
    ["pstack_subagent", "workflows"],
    ["subagent_spawn", "teams"],
    ["workflow_run", "workflows"],
  ] as const)("marks a %s tool call involved", (name, bucket) => {
    const result = projectSessionInvolvement([toolCall(name)]);
    expect(result.involved).toBe(true);
    expect(result[bucket]).toBe(true);
    expect(result.reasons).toContain(`tool:${name}`);
  });

  it("reads the tool name from a tool/result payload too", () => {
    const result = projectSessionInvolvement([
      event("tool/result", { call: { id: "call-team", name: "team_run" } }),
    ]);
    expect(result.involved).toBe(true);
    expect(result.teams).toBe(true);
  });

  it("honours an explicit positive involvement signal", () => {
    const result = projectSessionInvolvement([
      event("session/involvement", { involved: true }),
    ]);
    expect(result.involved).toBe(true);
  });

  it("honours an explicit negative involvement signal", () => {
    const result = projectSessionInvolvement([
      event("session/involvement", { involved: false }),
      toolCall("read_file"),
    ]);
    expect(result.involved).toBe(false);
  });

  it("honours the graphInvolved alias on session/context", () => {
    const result = projectSessionInvolvement([
      event("session/context", { graphInvolved: true }),
    ]);
    expect(result.involved).toBe(true);
  });

  it("marks a session opened on a task subtree involved through rootTaskId", () => {
    const result = projectSessionInvolvement([], { rootTaskId: "task-42" });
    expect(result.involved).toBe(true);
    expect(result.reasons).toContain("rootTaskId");
  });

  it("lets an explicit negative signal win over rootTaskId", () => {
    const result = projectSessionInvolvement(
      [event("session/involvement", { involved: false })],
      { rootTaskId: "task-42" },
    );
    expect(result.involved).toBe(false);
  });

  it("does not mark an ordinary tool called read_file involved", () => {
    const result = projectSessionInvolvement([toolCall("read_file")]);
    expect(result.involved).toBe(false);
    expect(result.workflows).toBe(false);
    expect(result.teams).toBe(false);
  });

  // Precedence documentation (SAA-4651 N9 / SAA-4566):
  // The JSDoc on `SessionInvolvementSignals.graphInvolved` says the explicit
  // signal "wins", but in `projectSessionInvolvement` an explicit `false` only
  // overrides `rootTaskId` / the absence of evidence: observed workflow/team
  // lifecycle events and workflow/team tool calls still mark the session
  // involved. This test pins that current precedence so any intentional change
  // (suppressing all involvement on explicit false) is a visible behaviour
  // change rather than an untested drift.
  it("keeps workflow evidence involved even when an explicit negative signal exists", () => {
    const result = projectSessionInvolvement([
      event("session/involvement", { involved: false }),
      event("workflow/start"),
    ]);
    expect(result.involved).toBe(true);
    expect(result.workflows).toBe(true);
    expect(result.reasons).toContain("workflow/start");
  });

  it("keeps team tool evidence involved even when an explicit negative signal exists", () => {
    const result = projectSessionInvolvement([
      event("session/involvement", { involved: false }),
      toolCall("team_run"),
    ]);
    expect(result.involved).toBe(true);
    expect(result.teams).toBe(true);
    expect(result.reasons).toContain("tool:team_run");
  });

  it("lets explicit negative suppress rootTaskId but not workflow events", () => {
    const result = projectSessionInvolvement(
      [
        event("session/involvement", { involved: false }),
        event("workflow/completed"),
      ],
      { rootTaskId: "task-42" },
    );
    expect(result.involved).toBe(true);
    expect(result.workflows).toBe(true);
    expect(result.reasons).toContain("workflow/completed");
    expect(result.reasons).toContain("rootTaskId");
  });
});
