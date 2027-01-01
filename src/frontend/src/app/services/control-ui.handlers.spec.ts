import { describe, expect, it, vi } from "vitest";
import { createControlUiHandlers } from "./control-ui.handlers";

function deps(overrides: Record<string, unknown> = {}) {
  const openSession = vi.fn(async () => undefined);
  const navigateByUrl = vi.fn(async (url: string) => {
    router.url = url;
    return true;
  });
  const requestRightPanelEntry = vi.fn();
  const router = { url: "/home", navigateByUrl };
  return {
    router,
    workspace: {
      activeWorkspaceId: () => "ws-active",
      sessions: () => [{ sessionId: "s-2", workspaceId: "ws-two" }],
      openSession,
    },
    rightPanelEntries: () => [{ id: "files.settings" }],
    requestRightPanelEntry,
    navigateByUrl,
    openSession,
    ...overrides,
  };
}

const targetSnapshot = {
  panels: [{ id: "files.settings", kind: "panel", title: "Files" }],
  routes: [{ route: "/home", kind: "route", title: "Home" }],
  forms: [{ id: "settings.form:1", kind: "form", source: "registry" }],
  actions: [{ id: "settings.form:1:save", kind: "action", source: "registry" }],
};

describe("control UI state handlers", () => {
  it("session.focus opens the session through the workspace store and reports the route", async () => {
    const d = deps();
    const handlers = createControlUiHandlers(d as never);
    const result = await handlers["session.focus"]({ session: "s:session:s-2" }, {});
    expect(d.openSession).toHaveBeenCalledWith("s-2", undefined, "ws-two");
    expect(result).toMatchObject({ session: "s-2", workspaceId: "ws-two", route: "/home" });
  });

  it("session.focus uses the active workspace for an unknown session and can focus a panel", async () => {
    const d = deps();
    const handlers = createControlUiHandlers(d as never);
    await handlers["session.focus"]({ session: "s-new", panel: "files.settings" }, {});
    expect(d.openSession).toHaveBeenCalledWith("s-new", undefined, "ws-active");
    expect(d.requestRightPanelEntry).toHaveBeenCalledWith("files.settings", undefined);
  });

  it("panel.open and panel.focus validate registered entries", async () => {
    const d = deps();
    const handlers = createControlUiHandlers(d as never);
    await expect(handlers["panel.open"]({ panel: "files.settings", data: { path: "a" } }, {})).resolves.toMatchObject({
      panel: "files.settings",
      opened: true,
    });
    expect(d.requestRightPanelEntry).toHaveBeenCalledWith("files.settings", { path: "a" });
    await expect(handlers["panel.focus"]({ target: "files.settings" }, {})).resolves.toMatchObject({
      panel: "files.settings",
      focused: true,
    });
    await expect(handlers["panel.open"]({ panel: "missing" }, {})).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(handlers["panel.open"]({}, {})).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("route.goto navigates with normalized paths and query params", async () => {
    const d = deps();
    const handlers = createControlUiHandlers(d as never);
    const result = await handlers["route.goto"]({ route: "workspace/ws-1", queryParams: { session: "s-1" } }, {});
    expect(d.navigateByUrl).toHaveBeenCalledWith("/workspace/ws-1?session=s-1");
    expect(result).toMatchObject({ route: "/workspace/ws-1?session=s-1" });
    await expect(handlers["route.goto"]({}, {})).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("fails with CAPABILITY_UNAVAILABLE when no panel host is attached", async () => {
    const d = deps({ requestRightPanelEntry: undefined });
    const handlers = createControlUiHandlers(d as never);
    await expect(handlers["panel.open"]({ panel: "files.settings" }, {})).rejects.toMatchObject({
      code: "CAPABILITY_UNAVAILABLE",
    });
  });

  it("ui.targets returns panels, routes, forms and actions from the attached targets source", async () => {
    const targets = vi.fn(() => targetSnapshot);
    const d = deps({ targets });
    const handlers = createControlUiHandlers(d as never);
    const result = (await handlers["ui.targets"]({}, {})) as Record<string, any>;
    expect(targets).toHaveBeenCalledOnce();
    expect(result).toEqual({
      attached: true,
      panels: targetSnapshot.panels,
      routes: targetSnapshot.routes,
      forms: targetSnapshot.forms,
      actions: targetSnapshot.actions,
    });
    expect(result["panels"][0]).not.toBe(targetSnapshot.panels[0]);
    expect(result["routes"][0]).not.toBe(targetSnapshot.routes[0]);
    expect(result["forms"][0]).not.toBe(targetSnapshot.forms[0]);
    expect(result["actions"][0]).not.toBe(targetSnapshot.actions[0]);
  });

  it("ui.targets falls back to individual target sources when no snapshot is provided", async () => {
    const d = deps({
      panels: () => [{ id: "p1" }],
      routes: () => [{ route: "/r" }],
      forms: () => [{ id: "f1" }],
      actions: () => [{ id: "a1" }],
    });
    const handlers = createControlUiHandlers(d as never);
    const result = (await handlers["ui.targets"]({}, {})) as Record<string, any>;
    expect(result).toEqual({
      attached: true,
      panels: [{ id: "p1" }],
      routes: [{ route: "/r" }],
      forms: [{ id: "f1" }],
      actions: [{ id: "a1" }],
    });
  });

  it("ui.targets filters kinds with singular, plural and page aliases", async () => {
    const d = deps({ targets: () => targetSnapshot });
    const handlers = createControlUiHandlers(d as never);
    const aliases: Array<[string, "panels" | "routes" | "forms" | "actions"]> = [
      ["panel", "panels"],
      ["panels", "panels"],
      ["route", "routes"],
      ["routes", "routes"],
      ["page", "routes"],
      ["pages", "routes"],
      ["form", "forms"],
      ["forms", "forms"],
      ["action", "actions"],
      ["actions", "actions"],
    ];
    for (const [kind, expectedKey] of aliases) {
      const result = (await handlers["ui.targets"]({ kinds: [kind] }, {})) as Record<string, any>;
      expect(result["attached"]).toBe(true);
      expect(result[expectedKey]).toHaveLength(1);
      for (const key of ["panels", "routes", "forms", "actions"]) {
        if (key !== expectedKey) expect(result[key]).toEqual([]);
      }
    }

    const combined = (await handlers["ui.targets"]({ kinds: ["FORMS", "actions"] }, {})) as Record<string, any>;
    expect(combined["forms"]).toHaveLength(1);
    expect(combined["actions"]).toHaveLength(1);
    expect(combined["panels"]).toEqual([]);
    expect(combined["routes"]).toEqual([]);
  });

  it("ui.targets validates kinds and never queries targets for invalid input", async () => {
    const targets = vi.fn(() => targetSnapshot);
    const d = deps({ targets });
    const handlers = createControlUiHandlers(d as never);
    for (const kinds of ["form", [1], ["unknown"], [""]]) {
      await expect(handlers["ui.targets"]({ kinds }, {})).rejects.toMatchObject({
        code: "VALIDATION",
      });
    }
    expect(targets).not.toHaveBeenCalled();
  });

  it("ui ops fail with CAPABILITY_UNAVAILABLE when no target bridge is attached", async () => {
    const d = deps();
    const handlers = createControlUiHandlers(d as never);
    const cases: Array<[string, Record<string, unknown>]> = [
      ["ui.targets", {}],
      ["ui.targets", { kinds: ["forms"] }],
      ["ui.form.fill", { form: "f1", values: { a: 1 } }],
      ["ui.form.submit", { form: "f1" }],
      ["ui.action.trigger", { action: "a1" }],
    ];
    for (const [op, args] of cases) {
      await expect(handlers[op](args, {})).rejects.toMatchObject({
        code: "CAPABILITY_UNAVAILABLE",
        details: { op, reason: "UI_NOT_ATTACHED" },
      });
    }
    expect(d.requestRightPanelEntry).not.toHaveBeenCalled();
    expect(d.openSession).not.toHaveBeenCalled();
    expect(d.navigateByUrl).not.toHaveBeenCalled();
  });

  it("ui.form.fill validates input, relays values and compact validation errors", async () => {
    const fillForm = vi.fn(async (form: string, values: Record<string, unknown>) => ({
      filled: Object.keys(values).filter((key) => key !== "age"),
      valid: false,
      errors: { age: "must be positive" },
      values: { ...values, age: -1 },
    }));
    const handlers = createControlUiHandlers(deps({ fillForm }) as never);

    const result = await handlers["ui.form.fill"](
      { form: " form-1 ", values: { name: "Ada", age: -1, extra: true } },
      {}
    );
    expect(fillForm).toHaveBeenCalledWith("form-1", { name: "Ada", age: -1, extra: true });
    expect(result).toMatchObject({
      form: "form-1",
      filled: ["name", "extra"],
      valid: false,
      errors: { age: "must be positive" },
      values: { name: "Ada", age: -1, extra: true },
    });

    await expect(handlers["ui.form.fill"]({ values: { name: "Ada" } }, {})).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(handlers["ui.form.fill"]({ form: "form-1" }, {})).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(
      handlers["ui.form.fill"]({ form: "form-1", values: ["name"] }, {})
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      handlers["ui.form.fill"]({ form: "form-1", values: "name" }, {})
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(fillForm).toHaveBeenCalledTimes(1);
  });

  it("ui.form.fill propagates errors from the runtime", async () => {
    const error = Object.assign(new Error("form was not found"), {
      code: "NOT_FOUND",
      details: { form: "missing" },
    });
    const fillForm = vi.fn(async () => {
      throw error;
    });
    const handlers = createControlUiHandlers(deps({ fillForm }) as never);
    await expect(
      handlers["ui.form.fill"]({ form: "missing", values: { a: 1 } }, {})
    ).rejects.toBe(error);
  });

  it("ui.form.submit validates input and relays submitted and rejected results", async () => {
    const submitForm = vi.fn(async (form: string, values?: Record<string, unknown>) => ({
      submitted: false,
      valid: false,
      errors: { name: "required" },
      received: values,
      form: "ignored",
    }));
    const handlers = createControlUiHandlers(deps({ submitForm }) as never);

    const result = await handlers["ui.form.submit"](
      { form: "form-1", values: { name: "Ada" } },
      {}
    );
    expect(submitForm).toHaveBeenCalledWith("form-1", { name: "Ada" });
    expect(result).toMatchObject({
      form: "form-1",
      submitted: false,
      valid: false,
      errors: { name: "required" },
      received: { name: "Ada" },
    });

    await handlers["ui.form.submit"]({ form: "form-1" }, {});
    expect(submitForm).toHaveBeenLastCalledWith("form-1", undefined);

    await expect(handlers["ui.form.submit"]({}, {})).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(
      handlers["ui.form.submit"]({ form: "form-1", values: "bad" }, {})
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(submitForm).toHaveBeenCalledTimes(2);
  });

  it("ui.action.trigger relays registered and DOM action outcomes", async () => {
    const triggerAction = vi
      .fn()
      .mockResolvedValueOnce({ triggered: true, result: { editing: true } })
      .mockResolvedValueOnce({ triggered: false, disabled: true })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce("done");
    const handlers = createControlUiHandlers(deps({ triggerAction }) as never);

    await expect(
      handlers["ui.action.trigger"]({ action: " action-1 ", args: { id: "p1" } }, {})
    ).resolves.toEqual({
      action: "action-1",
      triggered: true,
      result: { editing: true },
    });
    expect(triggerAction).toHaveBeenNthCalledWith(1, "action-1", { id: "p1" });

    await expect(
      handlers["ui.action.trigger"]({ action: "action-1" }, {})
    ).resolves.toEqual({ action: "action-1", triggered: false, disabled: true });
    expect(triggerAction).toHaveBeenNthCalledWith(2, "action-1", undefined);

    await expect(
      handlers["ui.action.trigger"]({ action: "action-1" }, {})
    ).resolves.toEqual({ action: "action-1", triggered: true });

    await expect(
      handlers["ui.action.trigger"]({ action: "action-1" }, {})
    ).resolves.toEqual({ action: "action-1", triggered: true, result: "done" });

    await expect(handlers["ui.action.trigger"]({}, {})).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(
      handlers["ui.action.trigger"]({ action: "action-1", args: [1] }, {})
    ).rejects.toMatchObject({ code: "VALIDATION" });
    expect(triggerAction).toHaveBeenCalledTimes(4);
  });

  it("ui.action.trigger propagates errors from the runtime", async () => {
    const error = Object.assign(new Error("action was not found"), {
      code: "NOT_FOUND",
      details: { action: "missing" },
    });
    const triggerAction = vi.fn(async () => {
      throw error;
    });
    const handlers = createControlUiHandlers(deps({ triggerAction }) as never);
    await expect(
      handlers["ui.action.trigger"]({ action: "missing" }, {})
    ).rejects.toBe(error);
  });
});
