import { describe, expect, it } from "vitest";
import {
  workflowTriggerRule,
  type WorkflowTriggerEvent,
} from "../../../../plugins/webhook/src/backend/workflowRule";
import type { VerifiedWebhookDelivery } from "../../../../plugins/webhook/src/shared/contracts";

function delivery(
  name: string,
  payload: Record<string, unknown>,
  overrides: { source?: string; deliveryId?: string } = {}
): VerifiedWebhookDelivery<"github"> {
  return {
    kind: "github",
    source: overrides.source ?? "primary",
    deliveryId: overrides.deliveryId ?? "delivery-1",
    event: { name, payload },
    receivedAt: 1,
  };
}

async function runRule(
  name: string,
  payload: Record<string, unknown>,
  overrides: { source?: string; deliveryId?: string } = {}
): Promise<{
  fired: WorkflowTriggerEvent[];
  answer: Awaited<ReturnType<ReturnType<typeof workflowTriggerRule>["run"]>>;
}> {
  const fired: WorkflowTriggerEvent[] = [];
  const rule = workflowTriggerRule({
    async fire(event: WorkflowTriggerEvent) {
      await Promise.resolve();
      fired.push(event);
    },
  });
  const answer = await rule.run(
    delivery(name, payload, overrides),
    new AbortController().signal
  );
  return { fired, answer };
}

describe("workflow trigger webhook rule", () => {
  it("is registered as workflow-triggers for github", () => {
    const rule = workflowTriggerRule({ fire: async () => undefined });
    expect(rule.id).toBe("workflow-triggers");
    expect(rule.kind).toBe("github");
  });

  it("makes one event for each delivery and answers null", async () => {
    const { fired, answer } = await runRule(
      "push",
      {
        ref: "refs/heads/main",
        repository: { full_name: "acme/widgets" },
        sender: { login: "octocat" },
      },
      { source: "secondary", deliveryId: "abc-1" }
    );
    expect(answer).toBeNull();
    expect(fired).toEqual([
      {
        id: "github:secondary:abc-1",
        kind: "github",
        text: "GitHub: push in acme/widgets",
        data: {
          event: "push",
          repository: "acme/widgets",
          branch: "main",
          github: {
            event: "push",
            repository: "acme/widgets",
            branch: "main",
            sender: "octocat",
          },
        },
      },
    ]);
  });

  it.each([
    {
      title: "pull_request",
      name: "pull_request",
      payload: {
        action: "opened",
        pull_request: {
          number: 42,
          title: "Fix login",
          body: "Detailed body",
          html_url: "https://github.com/acme/widgets/pull/42",
          base: { ref: "main" },
        },
        repository: { full_name: "acme/widgets" },
        sender: { login: "octocat" },
      },
      expected: {
        event: "pull_request",
        action: "opened",
        repository: "acme/widgets",
        branch: "main",
        github: {
          event: "pull_request",
          action: "opened",
          repository: "acme/widgets",
          branch: "main",
          sender: "octocat",
          title: "Fix login",
          body: "Detailed body",
          url: "https://github.com/acme/widgets/pull/42",
          number: 42,
        },
      },
      text: "GitHub: pull_request opened in acme/widgets",
    },
    {
      title: "issues",
      name: "issues",
      payload: {
        action: "opened",
        issue: {
          number: 7,
          title: "Broken link",
          body: "Steps to reproduce",
          html_url: "https://github.com/acme/widgets/issues/7",
        },
        repository: { full_name: "acme/widgets" },
        sender: { login: "octocat" },
      },
      expected: {
        event: "issues",
        action: "opened",
        repository: "acme/widgets",
        github: {
          event: "issues",
          action: "opened",
          repository: "acme/widgets",
          sender: "octocat",
          title: "Broken link",
          body: "Steps to reproduce",
          url: "https://github.com/acme/widgets/issues/7",
          number: 7,
        },
      },
      text: "GitHub: issues opened in acme/widgets",
    },
    {
      title: "release",
      name: "release",
      payload: {
        action: "published",
        release: {
          name: "v1.0.0",
          body: "Release notes",
          html_url: "https://github.com/acme/widgets/releases/tag/v1.0.0",
        },
        repository: { full_name: "acme/widgets" },
        sender: { login: "octocat" },
      },
      expected: {
        event: "release",
        action: "published",
        repository: "acme/widgets",
        github: {
          event: "release",
          action: "published",
          repository: "acme/widgets",
          sender: "octocat",
          body: "Release notes",
          url: "https://github.com/acme/widgets/releases/tag/v1.0.0",
        },
      },
      text: "GitHub: release published in acme/widgets",
    },
    {
      title: "workflow_run",
      name: "workflow_run",
      payload: {
        action: "completed",
        workflow_run: { head_branch: "feature/login" },
        repository: { full_name: "acme/widgets" },
        sender: { login: "octocat" },
      },
      expected: {
        event: "workflow_run",
        action: "completed",
        repository: "acme/widgets",
        branch: "feature/login",
        github: {
          event: "workflow_run",
          action: "completed",
          repository: "acme/widgets",
          branch: "feature/login",
          sender: "octocat",
        },
      },
      text: "GitHub: workflow_run completed in acme/widgets",
    },
  ])("maps $title", async ({ name, payload, expected, text }) => {
    const { fired, answer } = await runRule(name, payload);
    expect(answer).toBeNull();
    expect(fired).toHaveLength(1);
    expect(fired[0].id).toBe("github:primary:delivery-1");
    expect(fired[0].text).toBe(text);
    expect(fired[0].data).toEqual(expected);
  });

  it("gives no event for ping", async () => {
    const { fired, answer } = await runRule("ping", {
      zen: "Keep it logically awesome.",
      repository: { full_name: "acme/widgets" },
    });
    expect(answer).toBeNull();
    expect(fired).toEqual([]);
  });

  it("leaves out fields that are not a text or a number", async () => {
    const { fired } = await runRule("pull_request", {
      action: 5,
      ref: 4,
      repository: { full_name: 123 },
      sender: { login: ["octocat"] },
      pull_request: {
        base: { ref: 9 },
        title: 10,
        body: null,
        html_url: true,
        number: "42",
      },
    });
    expect(fired).toHaveLength(1);
    expect(fired[0].text).toBe("GitHub: pull_request");
    expect(fired[0].data).toEqual({
      event: "pull_request",
      github: { event: "pull_request" },
    });
  });

  it("cuts the body at 4,000 characters and each other text at 300", async () => {
    const { fired } = await runRule("issues", {
      action: "opened",
      issue: {
        number: 1,
        title: "t".repeat(400),
        body: "b".repeat(5000),
        html_url: `https://github.com/${"u".repeat(400)}`,
      },
      repository: { full_name: "r".repeat(400) },
      sender: { login: "s".repeat(400) },
    });
    const github = fired[0].data.github as Record<string, unknown>;
    expect((github.body as string).length).toBe(4000);
    expect((github.title as string).length).toBe(300);
    expect((github.url as string).length).toBe(300);
    expect((github.repository as string).length).toBe(300);
    expect((github.sender as string).length).toBe(300);
    expect((fired[0].data.repository as string).length).toBe(300);
  });
});
