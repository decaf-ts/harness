import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  SkillError,
  SkillRegistryService,
  type SkillSummary,
} from "../../../../src/backend/core/skills/SkillRegistryService";
import { SkillFsProvider } from "../../../../src/backend/core/skills/SkillFsProvider";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  SkillTool,
  escapeSkillAttr,
  escapeSkillText,
  parseSkillInvocation,
  registerSkillTool,
  renderSkillCatalog,
  renderSkillContent,
  skillSlashCommands,
} from "../../../../src/backend/core/tools/builtin/skill.tool";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const CONTEXT: ToolExecutionContext = {
  sessionId: "skill-session",
  workspaceRoot: process.cwd(),
  workingDirectory: process.cwd(),
};

const CATALOG: SkillSummary[] = [
  {
    name: "alpha-skill",
    description: "Handles <alpha> & \"quoted\" work",
    source: "project",
    path: "/skills/alpha-skill/SKILL.md",
    invocation: { modelInvocable: true, userInvocable: true },
  },
  {
    name: "beta-skill",
    description: "Beta helper",
    source: "user",
    invocation: { modelInvocable: true, userInvocable: true },
  },
];

async function writeSkill(
  root: string,
  directory: string,
  description: string,
  body: string
): Promise<void> {
  const content = [
    "---",
    `name: ${directory}`,
    `description: ${description}`,
    "---",
    "",
    body,
    "",
  ].join("\n");
  await mkdir(join(root, directory), { recursive: true });
  await writeFile(join(root, directory, "SKILL.md"), content, "utf8");
}

describe("skill tool rendering helpers", () => {
  it("escapes text and attribute values", () => {
    expect(escapeSkillText("a & b < c > d")).toBe("a &amp; b &lt; c &gt; d");
    expect(escapeSkillAttr('"x" & <y>')).toBe("&quot;x&quot; &amp; &lt;y&gt;");
    expect(escapeSkillText("plain")).toBe("plain");
  });

  it("parses slash invocations with and without trailing text", () => {
    expect(parseSkillInvocation("/alpha-skill")).toEqual({
      name: "alpha-skill",
      rest: "",
    });
    expect(parseSkillInvocation("  /alpha-skill  do the thing  ")).toEqual({
      name: "alpha-skill",
      rest: "do the thing",
    });
    expect(parseSkillInvocation("/alpha-skill\nline two")).toEqual({
      name: "alpha-skill",
      rest: "line two",
    });
  });

  it("rejects malformed slash invocations", () => {
    expect(parseSkillInvocation("alpha-skill")).toBeNull();
    expect(parseSkillInvocation("/Bad_Name")).toBeNull();
    expect(parseSkillInvocation("/-leading")).toBeNull();
    expect(parseSkillInvocation(42 as never)).toBeNull();
  });

  it("builds slash commands from the catalog", () => {
    expect(skillSlashCommands(CATALOG)).toEqual([
      {
        command: "/alpha-skill",
        name: "alpha-skill",
        description: CATALOG[0].description,
      },
      {
        command: "/beta-skill",
        name: "beta-skill",
        description: "Beta helper",
      },
    ]);
  });

  it("renders an empty catalog block", () => {
    expect(renderSkillCatalog([])).toBe(
      "<available_skills>\n</available_skills>"
    );
  });

  it("renders an escaped catalog block", () => {
    const rendered = renderSkillCatalog(CATALOG);
    expect(rendered).toContain("<available_skills>");
    expect(rendered).toContain('alpha-skill (project): Handles &lt;alpha&gt;');
    expect(rendered).toContain("beta-skill (user): Beta helper");
    expect(rendered).toContain("</available_skills>");
  });

  it("renders skill content with a filesystem base directory", () => {
    const rendered = renderSkillContent({
      name: "alpha-skill",
      path: "/skills/alpha-skill/SKILL.md",
      source: "project",
      content: "Do the work.",
    });
    expect(rendered).toContain('<skill_content name="alpha-skill">');
    expect(rendered).toContain("Base directory for this skill: /skills/alpha-skill");
    expect(rendered).not.toContain("/SKILL.md");
    expect(rendered).toContain("Do the work.");
  });

  it("renders skill content without a path using the source layer", () => {
    const rendered = renderSkillContent({
      name: "beta-skill",
      source: "user",
      content: "Beta body.",
    });
    expect(rendered).toContain(
      'Resources for this skill are managed by the "user" layer.'
    );
    expect(rendered).toContain("Beta body.");
  });
});

describe("SkillTool over a real filesystem skill root", () => {
  let base: string;
  let service: SkillRegistryService;
  let disposeRegistry: () => void;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "harness-skill-tool-"));
    const projectRoot = join(base, "project");
    await mkdir(projectRoot, { recursive: true });
    await writeSkill(projectRoot, "alpha-skill", "Alpha description", "ALPHA BODY");
    service = new SkillRegistryService();
    disposeRegistry = service.registerProvider(
      new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [],
        userRoots: [],
        watch: false,
      })
    );
  });

  afterEach(async () => {
    disposeRegistry();
    await rm(base, { recursive: true, force: true });
  });

  it("lists the catalog when no name is supplied", async () => {
    const tool = new SkillTool(service);
    const output = await tool.execute({}, CONTEXT);
    expect(output.content).toContain("<available_skills>");
    expect(output.content).toContain("alpha-skill");
    expect(output.meta?.commands).toEqual([
      {
        command: "/alpha-skill",
        name: "alpha-skill",
        description: "Alpha description",
      },
    ]);
    expect(output.meta?.sessionId).toBe("skill-session");
  });

  it("treats null and empty names as a catalog request", async () => {
    const tool = new SkillTool(service);
    const nullOutput = await tool.execute({ name: null }, CONTEXT);
    const emptyOutput = await tool.execute({ name: "" }, CONTEXT);
    expect(nullOutput.content).toContain("alpha-skill");
    expect(emptyOutput.content).toContain("alpha-skill");
  });

  it("loads a named skill and returns its instructions", async () => {
    const tool = new SkillTool(service);
    const output = await tool.execute({ name: "alpha-skill" }, CONTEXT);
    expect(output.content).toContain('<skill_content name="alpha-skill">');
    expect(output.content).toContain("ALPHA BODY");
    expect(output.meta?.name).toBe("alpha-skill");
    expect(output.meta?.source).toBe("project");
    expect(output.meta?.invocation).toEqual({
      command: "/alpha-skill",
      name: "alpha-skill",
    });
  });

  it("rejects a non-kebab-case skill name", async () => {
    const tool = new SkillTool(service);
    await expect(tool.execute({ name: "Bad_Name" }, CONTEXT)).rejects.toBeInstanceOf(
      SkillError
    );
  });

  it("registers and disposes through the real tool registry", async () => {
    const bus = new EventBus();
    bus.clear();
    const sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-skill-tool-${randomUUID()}`,
    });
    const registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });

    const dispose = registerSkillTool(registry, service);
    expect(registry.has("skill")).toBe(true);
    expect(registry.get("skill")).toBeInstanceOf(SkillTool);

    dispose();
    expect(registry.has("skill")).toBe(false);
    bus.clear();
  });
});
