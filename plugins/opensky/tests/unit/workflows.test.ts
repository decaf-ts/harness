import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  OPEN_SKY_WORKFLOW_CONDITIONS,
  WorkflowLesson,
  bindWorkflowInputs,
  compileWorkflow,
  conditionSatisfied,
  isValidWorkflowName,
  isWorkflow,
  learningCommand,
  managesWorkflows,
  parseWorkflowCommand,
  resolveWorkflowControl,
  workflowNameFrom,
} from "../../src/shared/workflows.js";
import { controlMap, type ControlMapItem } from "../../src/shared/controls.js";

const BOUNDS = { x: 0, y: 0, width: 1000, height: 1000 };

function itemsFrom(
  controls: Array<Record<string, unknown>>
): ControlMapItem[] {
  return controlMap({ window: "Editor", controls: controls as any }, BOUNDS);
}

describe("OpenSky workflow compilation", () => {
  it("compiles local commands and control targets", () => {
    const compiled = compileWorkflow([
      "open chrome",
      "wait",
      "click Save",
      "wait for Save",
      "expect Save",
      "label Review",
    ]);
    expect(compiled.fields).toEqual([]);
    expect(compiled.usesStates).toBe(false);
    expect(compiled.steps.map((step) => step.action)).toEqual([
      "open",
      "wait",
      "click",
      "wait for",
      "expect",
      "label",
    ]);
    expect(compiled.steps[0].text).toBe("chrome");
    expect(compiled.steps[2].text).toBe("Save");
    expect(compiled.steps[3]).toMatchObject({ action: "wait for", text: "Save" });
  });

  it("rejects missing, oversized and unknown workflow lines", () => {
    for (const input of [[], "click Save", null, undefined]) {
      expect(() => compileWorkflow(input)).toThrow(/Expected 1–8 workflow steps/);
    }
    const nine = Array.from({ length: 9 }, () => "wait");
    expect(() => compileWorkflow(nine)).toThrow(/Expected 1–8 workflow steps/);
    expect(() => compileWorkflow([42])).toThrow(/Expected a local command/);
    expect(() => compileWorkflow(["x".repeat(5001)])).toThrow(/Expected a local command/);
    expect(() => compileWorkflow(["banana"])).toThrow(/Unknown workflow step/);
    expect(() => compileWorkflow(["click " + "a".repeat(97)])).toThrow(
      /Expected a control name up to 96 characters/
    );
    expect(() => compileWorkflow(["type literal text"])).toThrow(
      /Use a separate input such as type \{\{query\}\}/
    );
    expect(() => compileWorkflow(["label hello {world}"])).toThrow(
      /Use a separate input/
    );
    expect(() => compileWorkflow(["type {{1bad}}"])).toThrow(/Use a separate input/);
  });

  it("parses v2 state conditions and a named condition", () => {
    const selected = compileWorkflow(["wait for selected Save"]);
    expect(selected.usesStates).toBe(true);
    expect(selected.steps[0]).toMatchObject({
      action: "wait for",
      text: "Save",
      condition: OPEN_SKY_WORKFLOW_CONDITIONS.selected,
    });
    expect(OPEN_SKY_WORKFLOW_CONDITIONS).toEqual({
      selected: { roles: ["tab", "radio"], value: true },
      unselected: { roles: ["tab", "radio"], value: false },
      checked: { roles: ["checkbox", "switch"], value: true },
      unchecked: { roles: ["checkbox", "switch"], value: false },
      expanded: { roles: ["menuitem"], value: true },
      collapsed: { roles: ["menuitem"], value: false },
    });
    const checked = compileWorkflow(["expect checked Remember"]);
    expect(checked.steps[0]).toMatchObject({
      action: "expect",
      text: "Remember",
      condition: { roles: ["checkbox", "switch"], value: true },
    });
    const named = compileWorkflow(["wait for named Save"]);
    expect(named.usesStates).toBe(true);
    expect(named.steps[0].text).toBe("Save");
    expect(named.steps[0].condition).toBeUndefined();
    const click = compileWorkflow(["click selected Save"]);
    expect(click.usesStates).toBe(false);
    expect(click.steps[0].text).toBe("selected Save");
  });

  it("keeps state words literal for v1 workflows", () => {
    const v1 = compileWorkflow(["wait for selected Save"], false);
    expect(v1.usesStates).toBe(false);
    expect(v1.steps[0].text).toBe("selected Save");
    expect(v1.steps[0].condition).toBeUndefined();
  });

  it("collects {{field}} inputs for controls and typing", () => {
    const compiled = compileWorkflow([
      "click {{target}}",
      "type {{query}}",
      "wait for {{state}}",
    ]);
    expect(compiled.fields).toEqual(["target", "query", "state"]);
    expect(compiled.steps.map((step) => step.field)).toEqual([
      "target",
      "query",
      "state",
    ]);
    const two = compileWorkflow(["click {{target}}", "click {{target}}"]);
    expect(two.fields).toEqual(["target"]);
  });

  it("binds workflow inputs strictly from objects or a single field", () => {
    const template = compileWorkflow(["click {{target}}", "type {{query}}"]);
    const bound = bindWorkflowInputs(
      template,
      JSON.stringify({ target: "Save", query: "hello" })
    );
    expect(bound).toEqual([
      { action: "click", text: "Save" },
      { action: "type", text: "hello" },
    ]);
    expect(bound.every((step) => !("field" in step))).toBe(true);

    const singleTemplate = compileWorkflow(["click {{target}}"]);
    expect(bindWorkflowInputs(singleTemplate, undefined, "Cancel")).toEqual([
      { action: "click", text: "Cancel" },
    ]);
    expect(
      bindWorkflowInputs(singleTemplate, JSON.stringify({ target: "Save" }))
    ).toEqual([{ action: "click", text: "Save" }]);

    expect(() => bindWorkflowInputs(singleTemplate, undefined, "   ")).toThrow(
      /Expected inputs · target/
    );
    expect(() => bindWorkflowInputs(singleTemplate, "{}")).toThrow(
      /Expected inputs · target/
    );
    expect(() =>
      bindWorkflowInputs(
        singleTemplate,
        JSON.stringify({ target: "Save", extra: "no" })
      )
    ).toThrow(/Expected inputs · target/);
    expect(() =>
      bindWorkflowInputs(singleTemplate, JSON.stringify({ target: 3 }))
    ).toThrow(/Expected inputs · target/);
    expect(() => bindWorkflowInputs(singleTemplate, "{bad")).toThrow(
      /Check the workflow JSON/
    );
    expect(() => bindWorkflowInputs(singleTemplate, "[]")).toThrow(
      /Expected inputs · target/
    );
    expect(() => bindWorkflowInputs(template, undefined, "Save")).toThrow(
      /Expected inputs · target, query/
    );
    expect(() =>
      bindWorkflowInputs(singleTemplate, undefined, "a".repeat(5001))
    ).toThrow(/Expected inputs · target/);
    expect(() =>
      bindWorkflowInputs(singleTemplate, undefined, "a".repeat(97))
    ).toThrow(/Expected a control name up to 96 characters/);

    const noFields = compileWorkflow(["wait", "open chrome"]);
    expect(bindWorkflowInputs(noFields)).toEqual([
      { action: "wait" },
      { action: "open", text: "chrome" },
    ]);
    expect(bindWorkflowInputs(noFields, "{}")).toHaveLength(2);
    expect(() => bindWorkflowInputs(noFields, "[]")).toThrow(
      /This workflow takes no inputs/
    );
    expect(() => bindWorkflowInputs(noFields, undefined, "extra")).toThrow(
      /This workflow takes no inputs/
    );
  });

  it("normalizes and validates workflow names", () => {
    expect(workflowNameFrom("  My   Course ")).toBe("my-course");
    expect(isValidWorkflowName("my-course-2")).toBe(true);
    expect(isValidWorkflowName("My-Course")).toBe(false);
    expect(isValidWorkflowName("9bad")).toBe(false);
    expect(isValidWorkflowName("a".repeat(49))).toBe(false);
    expect(isValidWorkflowName("a".repeat(48))).toBe(true);
  });
});

describe("OpenSky workflow learning and replay commands", () => {
  it("parses learning commands and rejects bad names", () => {
    expect(learningCommand("learn workflow foo")).toEqual({
      action: "learn",
      name: "foo",
    });
    expect(learningCommand("OpenSky learn workflow My Workflow")).toEqual({
      action: "learn",
      name: "my-workflow",
    });
    expect(learningCommand("learn workflow foo, please")).toEqual({
      action: "learn",
      name: "foo",
    });
    expect(learningCommand("review workflow")).toEqual({ action: "review" });
    expect(learningCommand("cancel workflow please")).toEqual({ action: "cancel" });
    expect(learningCommand("learn workflow")).toEqual({ action: "invalid" });
    expect(learningCommand("learn workflow 9bad")).toEqual({ action: "invalid" });
    expect(learningCommand("learn workflow -bad")).toEqual({ action: "invalid" });
    expect(learningCommand("learn workflow !!!")).toEqual({ action: "invalid" });
    expect(learningCommand("learn workflow " + "a".repeat(49))).toEqual({
      action: "invalid",
    });
    expect(learningCommand("click Save")).toBeUndefined();
  });

  it("recognizes workflow management requests", () => {
    expect(managesWorkflows("learn workflow foo")).toBe(true);
    expect(managesWorkflows("review workflow")).toBe(true);
    expect(managesWorkflows("save workflow foo")).toBe(true);
    expect(managesWorkflows("delete workflow foo")).toBe(true);
    expect(managesWorkflows("list workflows")).toBe(true);
    expect(managesWorkflows("click Save")).toBe(false);
    expect(isWorkflow("run workflow foo")).toBe(true);
    expect(isWorkflow("save workflow foo")).toBe(true);
    expect(isWorkflow("learn workflow foo")).toBe(true);
    expect(isWorkflow("run workflow")).toBe(true);
    expect(isWorkflow("click Save")).toBe(false);
  });

  it("parses save, delete and run commands with inputs", () => {
    expect(parseWorkflowCommand("save workflow grading")).toEqual({
      operation: "save",
      name: "grading",
      words: "grading",
      voice: false,
    });
    expect(parseWorkflowCommand("save workflow my course")).toMatchObject({
      operation: "save",
      name: "my-course",
      words: "my course",
    });
    expect(parseWorkflowCommand("run workflow grading, please")).toMatchObject({
      operation: "run",
      name: "grading",
      voice: false,
    });
    expect(parseWorkflowCommand("run workflow my course please")).toMatchObject({
      operation: "run",
      name: "my-course",
    });
    expect(
      parseWorkflowCommand("save workflow grading with hello world")
    ).toMatchObject({
      operation: "save",
      name: "grading",
      single: "hello world",
    });
    expect(
      parseWorkflowCommand('run workflow grading {"query":"hi"}')
    ).toMatchObject({
      operation: "run",
      name: "grading",
      argument: '{"query":"hi"}',
    });
    expect(parseWorkflowCommand("delete workflow old one")).toMatchObject({
      operation: "delete",
      name: "old-one",
    });
    expect(parseWorkflowCommand("run workflow grading", { voice: true })).toMatchObject(
      { operation: "run", name: "grading", voice: true }
    );
    expect(parseWorkflowCommand("save workflow grading", { draft: true })).toMatchObject(
      { operation: "save", name: "grading" }
    );
  });

  it("rejects invalid, voice-mutating, list and non-draft commands", () => {
    expect(() => parseWorkflowCommand("list workflows")).toThrow(
      /Workflow listing is not a replay command/
    );
    expect(() => parseWorkflowCommand("list workflows please")).toThrow(
      /Workflow listing is not a replay command/
    );
    expect(() => parseWorkflowCommand("learn workflow foo")).toThrow(
      /Type workflow learning commands in the bar/
    );
    expect(() =>
      parseWorkflowCommand("save workflow grading", { voice: true })
    ).toThrow(/Type changes to saved workflows in the bar/);
    expect(() =>
      parseWorkflowCommand("delete workflow grading", { voice: true })
    ).toThrow(/Type changes to saved workflows in the bar/);
    expect(() =>
      parseWorkflowCommand("run workflow grading", { draft: true })
    ).toThrow(/Check the workflow name and arguments/);
    expect(() => parseWorkflowCommand("run workflow 9bad")).toThrow(
      /Check the workflow name and arguments/
    );
    expect(() => parseWorkflowCommand("save workflow " + "a".repeat(49))).toThrow(
      /Use a short workflow name/
    );
    expect(() => parseWorkflowCommand("hello")).toThrow(
      /Check the workflow name and arguments/
    );
  });
});

describe("OpenSky workflow state conditions and resolution", () => {
  it("checks role and state against the selected condition", () => {
    const items = itemsFrom([
      { id: "1", role: "tab", name: "Home", x: 10, y: 10, width: 80, height: 30, state: true },
      { id: "2", role: "tab", name: "Other", x: 110, y: 10, width: 80, height: 30, state: false },
      { id: "3", role: "checkbox", name: "Remember", x: 10, y: 100, width: 30, height: 30, state: true },
      { id: "4", role: "menuitem", name: "File", x: 10, y: 200, width: 60, height: 30, state: true },
    ]);
    expect(conditionSatisfied(items[0], OPEN_SKY_WORKFLOW_CONDITIONS.selected)).toBe(true);
    expect(conditionSatisfied(items[1], OPEN_SKY_WORKFLOW_CONDITIONS.selected)).toBe(false);
    expect(conditionSatisfied(items[1], OPEN_SKY_WORKFLOW_CONDITIONS.unselected)).toBe(true);
    expect(conditionSatisfied(items[2], OPEN_SKY_WORKFLOW_CONDITIONS.checked)).toBe(true);
    expect(conditionSatisfied(items[2], OPEN_SKY_WORKFLOW_CONDITIONS.selected)).toBe(false);
    expect(conditionSatisfied(items[3], OPEN_SKY_WORKFLOW_CONDITIONS.expanded)).toBe(true);
    expect(conditionSatisfied(items[3], OPEN_SKY_WORKFLOW_CONDITIONS.collapsed)).toBe(false);
  });

  it("resolves a unique, visible control satisfying its condition", () => {
    const items = itemsFrom([
      { id: "1", role: "tab", name: "Home", x: 10, y: 10, width: 80, height: 30, state: true },
      { id: "2", role: "button", name: "Save", x: 200, y: 10, width: 80, height: 30 },
    ]);
    expect(
      resolveWorkflowControl(items, {
        action: "click",
        text: "Save",
      })?.name
    ).toBe("Save");
    expect(
      resolveWorkflowControl(items, {
        action: "wait for",
        text: "Home",
        condition: OPEN_SKY_WORKFLOW_CONDITIONS.selected,
      })?.name
    ).toBe("Home");
    expect(
      resolveWorkflowControl(items, {
        action: "wait for",
        text: "Home",
        condition: OPEN_SKY_WORKFLOW_CONDITIONS.unselected,
      })
    ).toBeNull();
    expect(resolveWorkflowControl(items, { action: "click", text: "Missing" })).toBeNull();
    expect(resolveWorkflowControl(items, { action: "click" })).toBeNull();

    const covered = itemsFrom([
      { id: "1", role: "button", name: "Save", x: 100, y: 100, width: 100, height: 100 },
      { id: "2", role: "link", name: "Cover", x: 100, y: 100, width: 150, height: 150 },
    ]);
    expect(resolveWorkflowControl(covered, { action: "click", text: "Save" })).toBeNull();
  });
});

describe("OpenSky WorkflowLesson templates", () => {
  it("templates supported steps into reusable fields and phrases", () => {
    const lesson = new WorkflowLesson("demo");
    expect(lesson.template({ action: "type", text: "hello" })).toBe("type {{text}}");
    expect(lesson.template({ action: "click", text: "Save" })).toBe(
      "click {{control}}"
    );
    expect(lesson.template({ action: "press", text: "primary+t" })).toBe("new tab");
    expect(lesson.template({ action: "press", text: "primary+a" })).toBe("select all");
    expect(lesson.template({ action: "press", text: "tab" })).toBe("press tab");
    expect(lesson.template({ action: "press", text: "escape" })).toBe("press escape");
    expect(lesson.template({ action: "press", text: "f13" })).toBeUndefined();
    expect(lesson.template({ action: "open", text: "chrome" })).toBe("open chrome");
    expect(lesson.template({ action: "open", text: "hidden-app" })).toBeUndefined();
    expect(lesson.template({ action: "scroll", dy: -600 })).toBe("scroll up 600");
    expect(lesson.template({ action: "scroll", dy: 400 })).toBe("scroll down 400");
    expect(lesson.template({ action: "scroll", dy: 0 })).toBeUndefined();
    expect(lesson.template({ action: "scroll", x: 10, y: 10, dy: 400 })).toBeUndefined();
    expect(lesson.template({ action: "wait" })).toBe("wait");
    expect(lesson.template({ action: "box", x: 1, y: 2, w: 3, h: 4 })).toBeUndefined();
  });

  it("builds a draft command, increments fields and fails on unsupported steps", () => {
    const lesson = new WorkflowLesson("demo");
    lesson.add([
      { action: "type", text: "one" },
      { action: "click", text: "Save" },
      { action: "type", text: "two" },
      { action: "click", text: "Cancel" },
    ]);
    expect(lesson.draft()).toBe(
      'save workflow demo ["type {{text}}","click {{control}}","type {{text2}}","click {{control2}}"]'
    );

    const waitOnly = new WorkflowLesson("wait");
    waitOnly.add([{ action: "wait" }]);
    expect(waitOnly.draft()).toBeUndefined();

    const broken = new WorkflowLesson("broken");
    broken.add([{ action: "type", text: "one" }]);
    broken.add([{ action: "box", x: 1, y: 2, w: 3, h: 4 }]);
    expect(broken.lines).toEqual([]);
    expect(broken.draft()).toBeUndefined();
    broken.add([{ action: "wait" }]);
    expect(broken.lines).toEqual([]);
    expect(broken.draft()).toBeUndefined();

    const tooLong = new WorkflowLesson("long");
    tooLong.add(
      Array.from({ length: 9 }, (_, index) => ({
        action: "type" as const,
        text: `value ${index}`,
      }))
    );
    expect(tooLong.draft()).toBeUndefined();
  });
});
