import "reflect-metadata";
import { BranchCoordinator } from "../../../../src/backend/core/devops/BranchCoordinator";
import { BranchCoordinationError } from "../../../../src/backend/core/devops/errors";
import { describe, it, expect } from "vitest";

function captureBranchError(run: () => unknown): BranchCoordinationError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(BranchCoordinationError);
    return error as BranchCoordinationError;
  }
  throw new Error("expected the supplied callback to throw BranchCoordinationError");
}

describe("BranchCoordinator planning", () => {
  const coordinator = new BranchCoordinator();

  it("plans a spec-named branch from the task id and project base", () => {
    const plan = coordinator.planForTask({
      task: { id: "SAA-4323", projectId: "proj-1" },
      project: { id: "proj-1", key: "SAA", defaultBranch: "develop" },
    });
    expect(plan).toMatchObject({
      branch: "SAA-4323",
      base: "develop",
      taskId: "SAA-4323",
      projectId: "proj-1",
      source: "spec",
      identity: "SAA-4323",
    });
  });

  it("prefers a Jira identity for a Jira-sourced task", () => {
    const plan = coordinator.planForTask({
      task: { id: "task-9", source: "jira", externalId: "DECAF-895" },
    });
    expect(plan).toMatchObject({
      branch: "DECAF-895",
      base: "main",
      identity: "DECAF-895",
      source: "jira",
    });
  });

  it("drops the Jira identity when Jira is disabled", () => {
    const plan = coordinator.planForTask({
      task: { id: "task-9", source: "jira", externalId: "DECAF-895" },
      jiraEnabled: false,
    });
    expect(plan.source).toBe("spec");
    expect(plan.branch).toBe("task-9");
  });

  it("carries the existing branch recorded on the task", () => {
    const plan = coordinator.planForTask({
      task: { id: "task-1", branch: "feature/existing" },
    });
    expect(plan.existing).toBe("feature/existing");
  });

  it("rejects a task without a usable identity", () => {
    expect(
      captureBranchError(() => coordinator.planForTask({ task: { id: "   " } }))
        .branchCode
    ).toBe("BRANCH_IDENTITY_MISSING");
  });

  it("rejects a derived branch that collides with the base", () => {
    expect(
      captureBranchError(() =>
        coordinator.planForTask({ task: { id: "main" } })
      ).branchCode
    ).toBe("BRANCH_NAME_INVALID");
  });

  it("binds a workspace path to the plan", () => {
    const plan = coordinator.planTaskWorkspace({
      task: { id: "task-2" },
      workspacePath: "  /tmp/task-2  ",
    });
    expect(plan.workspacePath).toBe("/tmp/task-2");
    expect(plan.branch).toBe("task-2");
  });

  it("rejects a workspace plan without a workspace path", () => {
    expect(
      captureBranchError(() =>
        coordinator.planTaskWorkspace({ task: { id: "task-2" }, workspacePath: "" })
      ).branchCode
    ).toBe("BRANCH_REPO_INVALID");
  });
});
