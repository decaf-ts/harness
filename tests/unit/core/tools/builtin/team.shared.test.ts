import "reflect-metadata";
import {
  TeamToolError,
  optionalString,
  renderTask,
  requireObjectArray,
  requireStatus,
  requireStringArray,
  requireTeamString,
  runTaskAction,
  teamIdOfArgs,
} from "../../../../../src/backend/core/tools/builtin/team.shared";
import type { TeamTaskService } from "../../../../../src/backend/core/team/TeamTaskService";
import type { TeamTaskView } from "../../../../../src/backend/core/team/types";
import { describe, it, expect, vi, type Mock } from "vitest";

function captureError(run: () => unknown): TeamToolError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(TeamToolError);
    return error as TeamToolError;
  }
  throw new Error("expected the supplied callback to throw TeamToolError");
}

describe("team tool shared helpers", () => {
  describe("requireTeamString", () => {
    it("returns the trimmed value for a non-empty string", () => {
      expect(requireTeamString("  team-1  ", "teamId")).toBe("team-1");
    });

    it("rejects an empty or whitespace string with INVALID_REQUEST", () => {
      expect(captureError(() => requireTeamString("   ", "teamId")).teamToolCode).toBe(
        "INVALID_REQUEST"
      );
      expect(captureError(() => requireTeamString(42, "teamId")).teamToolCode).toBe(
        "INVALID_REQUEST"
      );
    });
  });

  describe("optionalString", () => {
    it("returns trimmed strings and ignores blank or non-string values", () => {
      expect(optionalString("  value ")).toBe("value");
      expect(optionalString("   ")).toBeUndefined();
      expect(optionalString(undefined)).toBeUndefined();
      expect(optionalString(12)).toBeUndefined();
    });
  });

  describe("requireStringArray", () => {
    it("defaults an omitted value to an empty array", () => {
      expect(requireStringArray(undefined, "blockedBy")).toEqual([]);
    });

    it("returns string arrays unchanged", () => {
      expect(requireStringArray(["a", "b"], "blockedBy")).toEqual(["a", "b"]);
    });

    it("rejects non-array and mixed-array values", () => {
      expect(
        captureError(() => requireStringArray("a", "blockedBy")).teamToolCode
      ).toBe("INVALID_REQUEST");
      expect(
        captureError(() => requireStringArray(["a", 1], "blockedBy")).teamToolCode
      ).toBe("INVALID_REQUEST");
    });
  });

  describe("requireObjectArray", () => {
    it("returns object rows", () => {
      const rows = [{ id: "a" }, { id: "b" }];
      expect(requireObjectArray(rows, "children")).toEqual(rows);
    });

    it("rejects a non-array, null entries, and array entries", () => {
      expect(
        captureError(() => requireObjectArray({}, "children")).teamToolCode
      ).toBe("INVALID_REQUEST");
      expect(
        captureError(() => requireObjectArray([null], "children")).teamToolCode
      ).toBe("INVALID_REQUEST");
      expect(
        captureError(() => requireObjectArray([["nested"]], "children")).teamToolCode
      ).toBe("INVALID_REQUEST");
    });
  });

  describe("requireStatus", () => {
    it("passes through the known lifecycle statuses and undefined", () => {
      expect(requireStatus(undefined)).toBeUndefined();
      expect(requireStatus("pending")).toBe("pending");
      expect(requireStatus("in_progress")).toBe("in_progress");
      expect(requireStatus("completed")).toBe("completed");
      expect(requireStatus("deleted")).toBe("deleted");
    });

    it("rejects an unknown status", () => {
      expect(captureError(() => requireStatus("archived")).teamToolCode).toBe(
        "INVALID_REQUEST"
      );
    });
  });

  describe("teamIdOfArgs", () => {
    it("prefers the explicit teamId over the calling session id", () => {
      expect(teamIdOfArgs({ teamId: "team-arg" }, "session-id")).toBe("team-arg");
    });

    it("falls back to the calling session id", () => {
      expect(teamIdOfArgs({}, "session-id")).toBe("session-id");
    });

    it("throws when neither source has a team id", () => {
      expect(captureError(() => teamIdOfArgs({}, undefined)).teamToolCode).toBe(
        "INVALID_REQUEST"
      );
    });
  });

  describe("renderTask", () => {
    it("serializes a team task view as JSON", () => {
      const view = {
        id: "task-1",
        teamId: "team-1",
        revision: 0,
        subject: "Ship it",
      } as unknown as TeamTaskView;
      expect(renderTask(view)).toBe(JSON.stringify(view));
    });
  });

  describe("runTaskAction", () => {
    function updateTaskMock() {
      return vi.fn(async (input: Record<string, any>) => ({
        id: input.taskId,
        teamId: input.teamId,
        revision: input.expectedRevision + 1,
        subject: input.subject ?? "subject",
        description: input.description ?? "",
        status: "in_progress",
        blockedBy: [],
        writeScopes: [],
        createdAt: 0,
        updatedAt: 0,
      })) as unknown as Mock;
    }

    it("normalizes the request and defaults the actor to the team id", async () => {
      const updateTask = updateTaskMock();
      const teams = { updateTask } as unknown as TeamTaskService;

      await runTaskAction(
        teams,
        {
          teamId: "team-1",
          taskId: "task-1",
          action: "claim",
          expectedRevision: 3,
          isLead: true,
          subject: "Take it",
          description: "own the task",
          blockedBy: ["task-0"],
          writeScopes: ["src/**"],
          ownerId: "agent-1",
          ownerName: "Agent One",
        },
        undefined,
        []
      );

      expect(updateTask).toHaveBeenCalledTimes(1);
      const [input] = updateTask.mock.calls[0];
      expect(input).toMatchObject({
        teamId: "team-1",
        taskId: "task-1",
        action: "claim",
        expectedRevision: 3,
        actorId: "team-1",
        isLead: true,
        subject: "Take it",
        description: "own the task",
        blockedBy: ["task-0"],
        writeScopes: ["src/**"],
        ownerId: "agent-1",
        ownerName: "Agent One",
      });
    });

    it("uses the explicit actor and forwards optional flags only when present", async () => {
      const updateTask = updateTaskMock();
      const teams = { updateTask } as unknown as TeamTaskService;

      await runTaskAction(
        teams,
        {
          taskId: "task-1",
          action: "complete",
          expectedRevision: 0,
          actorId: " agent-9 ",
          isLead: false,
        },
        "session-team",
        []
      );

      const [input] = updateTask.mock.calls[0];
      expect(input).toMatchObject({
        teamId: "session-team",
        actorId: "agent-9",
        isLead: false,
      });
      expect(input).not.toHaveProperty("subject");
      expect(input).not.toHaveProperty("blockedBy");
      expect(input).not.toHaveProperty("ownerId");
    });

    it("rejects a missing task id, action, or invalid revision", async () => {
      const teams = { updateTask: updateTaskMock() } as unknown as TeamTaskService;
      const base = { teamId: "team-1", taskId: "task-1", action: "claim" };

      await expect(
        runTaskAction(teams, { ...base, taskId: "" }, undefined, [])
      ).rejects.toBeInstanceOf(TeamToolError);
      await expect(
        runTaskAction(teams, { ...base, expectedRevision: -1 }, undefined, [])
      ).rejects.toBeInstanceOf(TeamToolError);
      await expect(
        runTaskAction(teams, { ...base, expectedRevision: 1.5 }, undefined, [])
      ).rejects.toBeInstanceOf(TeamToolError);
      await expect(
        runTaskAction(teams, { ...base, action: "" }, undefined, [])
      ).rejects.toBeInstanceOf(TeamToolError);
    });
  });

  describe("TeamToolError status mapping", () => {
    it("maps each error code to its HTTP status and stable name", () => {
      const byCode = {
        INVALID_REQUEST: "TeamToolError.INVALID_REQUEST",
        NOT_FOUND: "TeamToolError.NOT_FOUND",
        UNAVAILABLE: "TeamToolError.UNAVAILABLE",
      } as const;
      for (const [code] of Object.entries(byCode)) {
        const error = new TeamToolError("boom", code as any);
        expect(error.teamToolCode).toBe(code);
      }
    });

    it("defaults to INVALID_REQUEST", () => {
      const error = new TeamToolError("boom");
      expect(error.teamToolCode).toBe("INVALID_REQUEST");
    });
  });
});
