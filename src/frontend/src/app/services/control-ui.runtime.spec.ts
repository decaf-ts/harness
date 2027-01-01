import { afterEach, describe, expect, it, vi } from "vitest";
import {
  registerControlAction,
  registerControlForm,
  type ControlUiActionTarget,
  type ControlUiFormTarget,
} from "@decaf-ts/harness-core/ui/common";
import {
  fillBrowserForm,
  listBrowserTargets,
  submitBrowserForm,
  triggerBrowserAction,
} from "./control-ui.runtime";

const disposers: Array<() => void> = [];

function track<T extends () => void>(dispose: T): T {
  disposers.push(dispose);
  return dispose;
}

function registerForm(target: ControlUiFormTarget): void {
  track(registerControlForm(target));
}

function registerAction(target: ControlUiActionTarget): void {
  track(registerControlAction(target));
}

function append(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

afterEach(() => {
  while (disposers.length) disposers.pop()!();
  document.body.replaceChildren();
});

describe("control UI runtime target enumeration", () => {
  it("lists panels, nested routes, registered forms/actions and DOM forms/buttons", () => {
    registerForm({
      id: "test.form.registered",
      title: "Registered form",
      description: "A registered form",
      pluginId: "test",
      kind: "settings",
      fields: () => [
        { name: "name", type: "text", required: true, label: "Name" },
        { name: "age", type: "number", label: "Age", min: 0, max: 120 },
      ],
      values: () => ({ name: "Ada", age: 36 }),
      fill: () => undefined,
    });
    registerAction({
      id: "test.action.registered",
      title: "Registered action",
      pluginId: "test",
      kind: "action",
      disabled: () => false,
      run: () => undefined,
    });

    append(`
      <form data-control-form="dom.form" aria-label="DOM form" data-control-plugin="test">
        <label for="dom-name">Name</label>
        <input id="dom-name" name="name" required placeholder="Your name" />
        <select name="role">
          <option value="dev">Developer</option>
          <option value="pm" disabled>Manager</option>
        </select>
        <textarea name="bio"></textarea>
        <input type="checkbox" name="active" checked />
        <input type="radio" name="mode" value="a" checked />
        <input type="radio" name="mode" value="b" />
        <input type="password" name="password" value="hidden" />
        <input type="submit" value="Send" />
        <button type="button" data-testid="dom.form.submit">Noop</button>
      </form>
      <form id="test.form.registered"></form>
      <button data-control-action="dom.save" aria-label="Save DOM">Save</button>
      <button data-testid="dom.button" title="Toolbar">Go</button>
      <a role="button" data-testid="dom.link">Link</a>
      <button data-testid="test.action.registered">Duplicate registered</button>
      <button data-control-action="dom.disabled" disabled>Disabled</button>
    `);

    const targets = listBrowserTargets({
      panelEntries: [
        {
          id: "files.settings",
          labelKey: "panel.files",
          descriptionKey: "panel.files.description",
          icon: "folder",
          order: 2,
          pluginId: "files",
        },
      ],
      routerConfig: [
        {
          path: "",
          title: "Home",
          children: [
            {
              path: "projects",
              data: { title: "Projects" },
              children: [{ path: ":id", data: { breadcrumb: "Project" } }],
            },
          ],
        },
        { path: "**", data: { title: "Wildcard" } },
        { path: "settings", title: "Settings" },
      ],
      routerUrl: "/home",
    });

    expect(targets.panels).toEqual([
      {
        id: "files.settings",
        kind: "panel",
        labelKey: "panel.files",
        descriptionKey: "panel.files.description",
        icon: "folder",
        order: 2,
        pluginId: "files",
      },
    ]);
    expect(targets.routes).toEqual([
      { route: "/", path: "", kind: "route", title: "Home" },
      { route: "/projects", path: "projects", kind: "route", title: "Projects" },
      { route: "/projects/:id", path: "projects/:id", kind: "route", title: "Project" },
      { route: "/settings", path: "settings", kind: "route", title: "Settings" },
    ]);

    const registeredForm = targets.forms.find((form) => form["id"] === "test.form.registered");
    expect(registeredForm).toMatchObject({
      id: "test.form.registered",
      title: "Registered form",
      description: "A registered form",
      pluginId: "test",
      kind: "settings",
      source: "registry",
      values: { name: "Ada", age: 36 },
    });
    expect(registeredForm?.["fields"]).toEqual([
      { name: "name", type: "text", required: true, label: "Name" },
      { name: "age", type: "number", label: "Age", min: 0, max: 120 },
    ]);
    expect(
      targets.forms.filter((form) => form["id"] === "test.form.registered")
    ).toEqual([expect.objectContaining({ source: "registry" })]);

    const domForm = targets.forms.find((form) => form["id"] === "dom.form");
    expect(domForm).toMatchObject({
      id: "dom.form",
      title: "DOM form",
      pluginId: "test",
      kind: "form",
      source: "dom",
    });
    const domFields = domForm?.["fields"] as Array<Record<string, any>>;
    expect(domFields.map((field) => field["name"])).toEqual([
      "name",
      "role",
      "bio",
      "active",
      "mode",
      "password",
    ]);
    expect(domFields[0]).toMatchObject({
      name: "name",
      type: "text",
      label: "Name",
      required: true,
      placeholder: "Your name",
      value: "",
      schema: { type: "string", required: true },
    });
    expect(domFields[1]).toMatchObject({
      name: "role",
      type: "select",
      value: "dev",
      options: [
        { value: "dev", label: "Developer" },
        { value: "pm", label: "Manager", disabled: true },
      ],
      schema: { type: "string" },
    });
    expect(domFields[2]).toMatchObject({ name: "bio", type: "textarea", value: "" });
    expect(domFields[3]).toMatchObject({
      name: "active",
      type: "checkbox",
      value: true,
      schema: { type: "boolean" },
    });
    expect(domFields[4]).toMatchObject({
      name: "mode",
      type: "radio",
      value: "a",
      schema: { type: "boolean" },
    });
    expect(domFields[5]).toMatchObject({ name: "password", type: "password" });
    expect(domFields[5]).not.toHaveProperty("value");

    const registeredAction = targets.actions.find(
      (action) => action["id"] === "test.action.registered"
    );
    expect(registeredAction).toMatchObject({
      id: "test.action.registered",
      title: "Registered action",
      pluginId: "test",
      kind: "action",
      source: "registry",
      disabled: false,
    });
    const domActions = targets.actions.filter((action) => action["source"] === "dom");
    expect(domActions).toEqual(
      expect.arrayContaining([
        { id: "dom.save", kind: "button", source: "dom", title: "Save DOM" },
        { id: "dom.button", kind: "button", source: "dom", title: "Toolbar" },
        { id: "dom.link", kind: "button", source: "dom", title: "Link" },
        {
          id: "dom.disabled",
          kind: "button",
          source: "dom",
          title: "Disabled",
          disabled: true,
        },
      ])
    );
    expect(domActions.some((action) => action["id"] === "test.action.registered")).toBe(false);
  });
});

describe("control UI runtime form fill", () => {
  it("fills a registered form, relays target validation errors and isolates unknown fields", async () => {
    const fill = vi.fn((values: Record<string, unknown>) => ({
      filled: Object.keys(values),
      errors: { age: "must be positive" },
      values: { ...values, age: -1 },
    }));
    registerForm({
      id: "test.form.validation",
      fields: () => [
        { name: "name", type: "text", required: true },
        { name: "age", type: "number" },
      ],
      values: () => ({ name: "Old", age: 1 }),
      fill,
    });

    const result = await fillBrowserForm("test.form.validation", {
      name: "Ada",
      age: -1,
      missing: "x",
    });
    expect(fill).toHaveBeenCalledWith({ name: "Ada", age: -1 });
    expect(result).toEqual({
      form: "test.form.validation",
      filled: ["name", "age"],
      valid: false,
      errors: { missing: "field was not found", age: "must be positive" },
      values: { name: "Ada", age: -1 },
    });

    const onlyUnknown = await fillBrowserForm("test.form.validation", { missing: "x" });
    expect(onlyUnknown).toMatchObject({
      form: "test.form.validation",
      filled: [],
      valid: false,
      errors: { missing: "field was not found" },
      values: { name: "Old", age: 1 },
    });
    expect(fill).toHaveBeenCalledTimes(1);
  });

  it("uses the registered form values when fill returns no outcome", async () => {
    registerForm({
      id: "test.form.values",
      fields: () => [{ name: "name", type: "text" }],
      values: () => ({ name: "Grace" }),
      fill: () => undefined,
    });
    const result = await fillBrowserForm("test.form.values", { name: "Grace" });
    expect(result).toEqual({
      form: "test.form.values",
      filled: ["name"],
      valid: true,
      values: { name: "Grace" },
    });
    expect(result).not.toHaveProperty("errors");
  });

  it("fills real DOM controls and dispatches input and change events", async () => {
    append(`
      <form data-control-form="dom.fill">
        <input name="name" required />
        <select name="role">
          <option value="dev">Developer</option>
          <option value="pm">Manager</option>
        </select>
        <textarea name="bio"></textarea>
        <input type="checkbox" name="active" />
        <input type="radio" name="mode" value="a" checked />
        <input type="radio" name="mode" value="b" />
      </form>
    `);
    const form = document.querySelector<HTMLFormElement>('form[data-control-form="dom.fill"]')!;
    const events: Array<{ type: string; target: string }> = [];
    form.addEventListener("input", (event) => {
      events.push({
        type: "input",
        target: (event.target as HTMLInputElement).name,
      });
    });
    form.addEventListener("change", (event) => {
      events.push({
        type: "change",
        target: (event.target as HTMLInputElement).name,
      });
    });

    const result = await fillBrowserForm("dom.fill", {
      name: "Ada",
      role: "pm",
      bio: "Engineer",
      active: true,
      mode: "b",
    });
    expect(result).toEqual({
      form: "dom.fill",
      filled: ["name", "role", "bio", "active", "mode"],
      valid: true,
    });
    expect(form.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe("Ada");
    expect(form.querySelector<HTMLSelectElement>('select[name="role"]')!.value).toBe("pm");
    expect(form.querySelector<HTMLTextAreaElement>('textarea[name="bio"]')!.value).toBe("Engineer");
    expect(form.querySelector<HTMLInputElement>('input[name="active"]')!.checked).toBe(true);
    expect(form.querySelector<HTMLInputElement>('input[name="mode"][value="a"]')!.checked).toBe(false);
    expect(form.querySelector<HTMLInputElement>('input[name="mode"][value="b"]')!.checked).toBe(true);
    expect(events.filter((event) => event.type === "input").map((event) => event.target)).toEqual([
      "name",
      "role",
      "bio",
      "active",
      "mode",
    ]);
    expect(events.filter((event) => event.type === "change").map((event) => event.target)).toEqual([
      "name",
      "role",
      "bio",
      "active",
      "mode",
    ]);
  });

  it("reports unknown fields and native validation errors on DOM forms", async () => {
    append(`
      <form data-control-form="dom.invalid">
        <input name="name" required />
        <input name="email" type="email" value="not-an-email" />
        <input name="disabled" required disabled />
      </form>
    `);
    const result = await fillBrowserForm("dom.invalid", {
      unknown: "x",
      email: "still-not-an-email",
    });
    expect(result).toMatchObject({
      form: "dom.invalid",
      filled: ["email"],
      valid: false,
    });
    const errors = result["errors"] as Record<string, string>;
    expect(errors["unknown"]).toBe("field was not found");
    expect(errors["name"]).toBeTruthy();
    expect(errors["email"]).toBeTruthy();
    expect(errors).not.toHaveProperty("disabled");
  });

  it("throws NOT_FOUND when neither a registered form nor a DOM form matches", async () => {
    await expect(fillBrowserForm("missing", { name: "x" })).rejects.toMatchObject({
      code: "NOT_FOUND",
      details: { form: "missing" },
    });
  });
});

describe("control UI runtime form submit", () => {
  it("validates and submits a registered form through its handler", async () => {
    const submit = vi.fn(async (values?: Record<string, unknown>) => ({
      saved: true,
      received: values,
    }));
    registerForm({
      id: "test.form.submit",
      fields: () => [{ name: "name", type: "text", required: true }],
      values: () => ({ name: "Ada" }),
      fill: (values) => ({ filled: Object.keys(values) }),
      validate: () => undefined,
      submit,
    });

    const result = await submitBrowserForm("test.form.submit", { name: "Ada" });
    expect(submit).toHaveBeenCalledWith({ name: "Ada" });
    expect(result).toEqual({
      form: "test.form.submit",
      submitted: true,
      valid: true,
      values: { name: "Ada" },
      result: { saved: true, received: { name: "Ada" } },
    });
  });

  it("keeps a registered form unsubmitted when fill or validate returns errors", async () => {
    const submit = vi.fn(async () => ({ saved: true }));
    registerForm({
      id: "test.form.validate",
      fields: () => [{ name: "name", type: "text", required: true }],
      values: () => ({ name: "" }),
      fill: (values) => ({
        filled: Object.keys(values),
        errors: { unknown: "field was not found" },
      }),
      validate: () => ({ name: "is required" }),
      submit,
    });

    const filled = await submitBrowserForm("test.form.validate", {
      name: "Ada",
      unknown: "x",
    });
    expect(filled).toMatchObject({
      form: "test.form.validate",
      submitted: false,
      valid: false,
      errors: { unknown: "field was not found" },
    });
    expect(submit).not.toHaveBeenCalled();

    const validated = await submitBrowserForm("test.form.validate");
    expect(validated).toEqual({
      form: "test.form.validate",
      submitted: false,
      valid: false,
      errors: { name: "is required" },
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a registered form without a submit handler", async () => {
    registerForm({
      id: "test.form.no-submit",
      fields: () => [{ name: "name", type: "text" }],
      fill: () => undefined,
      validate: () => undefined,
    });
    await expect(submitBrowserForm("test.form.no-submit")).rejects.toMatchObject({
      code: "CAPABILITY_UNAVAILABLE",
      details: { form: "test.form.no-submit" },
    });
  });

  it("validates and submits a real DOM form through requestSubmit", async () => {
    append(`
      <form data-control-form="dom.submit">
        <input name="name" required />
        <button type="submit">Send</button>
      </form>
    `);
    const form = document.querySelector<HTMLFormElement>('form[data-control-form="dom.submit"]')!;
    const submitted = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", submitted);

    const invalid = await submitBrowserForm("dom.submit");
    expect(invalid).toMatchObject({
      form: "dom.submit",
      submitted: false,
      valid: false,
    });
    expect((invalid["errors"] as Record<string, string>)["name"]).toBeTruthy();
    expect(submitted).not.toHaveBeenCalled();

    const unknown = await submitBrowserForm("dom.submit", {
      name: "Ada",
      unknown: "x",
    });
    expect(unknown).toMatchObject({
      form: "dom.submit",
      submitted: false,
      valid: false,
      filled: ["name"],
      errors: { unknown: "field was not found" },
    });
    expect(submitted).not.toHaveBeenCalled();

    const result = await submitBrowserForm("dom.submit", { name: "Ada" });
    expect(result).toEqual({ form: "dom.submit", submitted: true, valid: true });
    expect(submitted).toHaveBeenCalledOnce();
  });

  it("falls back to the submit button when requestSubmit is unavailable", async () => {
    append(`
      <form data-control-form="dom.fallback">
        <input name="name" value="Ada" />
        <button type="submit">Send</button>
      </form>
    `);
    const form = document.querySelector<HTMLFormElement>('form[data-control-form="dom.fallback"]')!;
    Object.defineProperty(form, "requestSubmit", {
      configurable: true,
      value: undefined,
    });
    const submitted = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", submitted);

    await expect(submitBrowserForm("dom.fallback")).resolves.toEqual({
      form: "dom.fallback",
      submitted: true,
      valid: true,
    });
    expect(submitted).toHaveBeenCalledOnce();
  });

  it("throws NOT_FOUND when submitting an unknown form", async () => {
    await expect(submitBrowserForm("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
      details: { form: "missing" },
    });
  });
});

describe("control UI runtime action trigger", () => {
  it("runs registered actions with args and respects disabled state", async () => {
    const run = vi.fn((args?: Record<string, unknown>) => ({ editing: true, args }));
    let disabled = false;
    registerAction({
      id: "test.action.run",
      run,
      disabled: () => disabled,
    });

    await expect(
      triggerBrowserAction("test.action.run", { id: "p1" })
    ).resolves.toEqual({
      action: "test.action.run",
      triggered: true,
      result: { editing: true, args: { id: "p1" } },
    });
    expect(run).toHaveBeenCalledWith({ id: "p1" });

    disabled = true;
    await expect(triggerBrowserAction("test.action.run")).resolves.toEqual({
      action: "test.action.run",
      triggered: false,
      disabled: true,
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("clicks a rendered DOM button and honors disabled attributes", async () => {
    append(`
      <button data-control-action="dom.save">Save</button>
      <button data-testid="dom.toolbar">Toolbar</button>
      <a role="button" data-testid="dom.link">Link</a>
      <button data-control-action="dom.disabled" disabled>Disabled</button>
      <button data-control-action="dom.aria-disabled" aria-disabled="true">Busy</button>
    `);
    const save = document.querySelector<HTMLButtonElement>('[data-control-action="dom.save"]')!;
    const toolbar = document.querySelector<HTMLButtonElement>('[data-testid="dom.toolbar"]')!;
    const link = document.querySelector<HTMLElement>('[data-testid="dom.link"]')!;
    const disabled = document.querySelector<HTMLButtonElement>('[data-control-action="dom.disabled"]')!;
    const ariaDisabled = document.querySelector<HTMLButtonElement>(
      '[data-control-action="dom.aria-disabled"]'
    )!;
    const clicks = {
      save: vi.fn(),
      toolbar: vi.fn(),
      link: vi.fn(),
      disabled: vi.fn(),
      ariaDisabled: vi.fn(),
    };
    save.addEventListener("click", clicks.save);
    toolbar.addEventListener("click", clicks.toolbar);
    link.addEventListener("click", clicks.link);
    disabled.addEventListener("click", clicks.disabled);
    ariaDisabled.addEventListener("click", clicks.ariaDisabled);

    await expect(triggerBrowserAction("dom.save")).resolves.toEqual({
      action: "dom.save",
      triggered: true,
    });
    await expect(triggerBrowserAction("dom.toolbar")).resolves.toEqual({
      action: "dom.toolbar",
      triggered: true,
    });
    await expect(triggerBrowserAction("dom.link")).resolves.toEqual({
      action: "dom.link",
      triggered: true,
    });
    await expect(triggerBrowserAction("dom.disabled")).resolves.toEqual({
      action: "dom.disabled",
      triggered: false,
      disabled: true,
    });
    await expect(triggerBrowserAction("dom.aria-disabled")).resolves.toEqual({
      action: "dom.aria-disabled",
      triggered: false,
      disabled: true,
    });
    expect(clicks.save).toHaveBeenCalledOnce();
    expect(clicks.toolbar).toHaveBeenCalledOnce();
    expect(clicks.link).toHaveBeenCalledOnce();
    expect(clicks.disabled).not.toHaveBeenCalled();
    expect(clicks.ariaDisabled).not.toHaveBeenCalled();
  });

  it("throws NOT_FOUND for an unknown action id", async () => {
    append("<button data-control-action='dom.save'>Save</button>");
    await expect(triggerBrowserAction("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
      details: { action: "missing" },
    });
  });
});

describe("control UI runtime protected settings denial", () => {
  const PROTECTED_VALUES: Array<[string, Record<string, unknown>]> = [
    ["sessionPermission", { sessionPermission: "full" }],
    ["commandEnvFilter", { commandEnvFilter: [] }],
    ["startWithComputer", { startWithComputer: true }],
    ["closeToTray", { closeToTray: true }],
    ["hostControl", { hostControl: true }],
    ["hostControlFlags", { hostControlFlags: { computer: true } }],
    ["videoAcceleration", { videoAcceleration: true }],
    ["nested security mode", { security: { mode: "open" } }],
    [
      "nested approval binding",
      { values: { general: { approvalMode: "auto" } } },
    ],
  ];

  function expectProtectedDenial(error: unknown, key: string): void {
    expect(error).toMatchObject({
      code: "POLICY_DENIED",
      details: {
        reasonCode: "PROTECTED_SETTING",
        protectedKeys: expect.arrayContaining([expect.stringContaining(key)]),
      },
    });
  }

  it("rejects protected keys in form fill and submit values without invoking handlers", async () => {
    const fill = vi.fn((values: Record<string, unknown>) => ({
      filled: Object.keys(values),
    }));
    const submit = vi.fn(async () => ({ saved: true }));
    registerForm({
      id: "test.form.protected",
      fields: () => [
        { name: "title", type: "text" },
        { name: "sessionPermission", type: "text" },
        { name: "commandEnvFilter", type: "text" },
      ],
      values: () => ({
        title: "safe",
        sessionPermission: "server",
        commandEnvFilter: [],
      }),
      fill,
      validate: () => undefined,
      submit,
    });

    for (const [label, values] of PROTECTED_VALUES) {
      const key = Object.keys(values)[0] === "values" ? "approvalMode" : Object.keys(values)[0];
      const fillError = await fillBrowserForm("test.form.protected", {
        title: "safe",
        ...values,
      }).catch((error) => error);
      expectProtectedDenial(fillError, key);
      const submitError = await submitBrowserForm("test.form.protected", {
        title: "safe",
        ...values,
      }).catch((error) => error);
      expectProtectedDenial(submitError, key);
      expect(label).toBeTruthy();
    }
    expect(fill).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("omits protected fields and values from registered and DOM form targets", () => {
    registerForm({
      id: "test.form.protected-target",
      fields: () => [
        { name: "title", type: "text" },
        { name: "sessionPermission", type: "text" },
        { name: "commandEnvFilter", type: "text" },
        { name: "startWithComputer", type: "text" },
        { name: "hostControl", type: "text" },
      ],
      values: () => ({
        title: "safe",
        sessionPermission: "full",
        commandEnvFilter: ["PATH=/tmp"],
        startWithComputer: true,
        hostControl: true,
      }),
      fill: () => undefined,
    });
    append(`
      <form data-control-form="dom.protected-target">
        <input name="title" value="safe" />
        <input name="sessionPermission" value="full" />
        <input name="commandEnvFilter" value="/tmp" />
        <input name="startWithComputer" type="checkbox" checked />
        <input name="closeToTray" type="checkbox" checked />
        <input name="hostControl" type="checkbox" checked />
        <input name="videoAcceleration" type="checkbox" checked />
      </form>
    `);

    const targets = listBrowserTargets();
    const registered = targets.forms.find(
      (form) => form["id"] === "test.form.protected-target"
    );
    const registeredNames = (
      (registered?.["fields"] ?? []) as Array<Record<string, unknown>>
    ).map((field) => field["name"]);
    expect(registeredNames).toEqual(["title"]);
    expect(registered?.["values"]).toEqual({ title: "safe" });

    const dom = targets.forms.find((form) => form["id"] === "dom.protected-target");
    const domNames = ((dom?.["fields"] ?? []) as Array<Record<string, unknown>>).map(
      (field) => field["name"]
    );
    expect(domNames).toEqual(["title"]);
    const serialized = JSON.stringify(targets);
    for (const key of [
      "sessionPermission",
      "commandEnvFilter",
      "startWithComputer",
      "closeToTray",
      "hostControl",
      "videoAcceleration",
    ]) {
      expect(serialized).not.toContain(key);
    }
  });

  it("rejects protected form and action target ids", async () => {
    const fill = vi.fn();
    registerForm({
      id: "sessionPermission",
      fields: () => [{ name: "title", type: "text" }],
      fill,
    });
    const run = vi.fn();
    registerAction({ id: "commandEnvFilter", run });

    for (const id of ["sessionPermission", "commandEnvFilter", "general.hostControl"]) {
      const fillError = await fillBrowserForm(id, { title: "x" }).catch(
        (error) => error
      );
      expect(fillError, id).toMatchObject({
        code: "POLICY_DENIED",
        details: { reasonCode: "PROTECTED_SETTING" },
      });
      const submitError = await submitBrowserForm(id, { title: "x" }).catch(
        (error) => error
      );
      expect(submitError, id).toMatchObject({
        code: "POLICY_DENIED",
        details: { reasonCode: "PROTECTED_SETTING" },
      });
    }
    const actionError = await triggerBrowserAction("commandEnvFilter", {
      title: "x",
    }).catch((error) => error);
    expect(actionError).toMatchObject({
      code: "POLICY_DENIED",
      details: { reasonCode: "PROTECTED_SETTING" },
    });
    expect(fill).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects protected keys in action args without running the action", async () => {
    const run = vi.fn((args?: Record<string, unknown>) => ({ args }));
    registerAction({ id: "test.action.protected", run });

    for (const [label, args] of PROTECTED_VALUES) {
      const key = Object.keys(args)[0] === "values" ? "approvalMode" : Object.keys(args)[0];
      const error = await triggerBrowserAction("test.action.protected", {
        safe: true,
        ...args,
      }).catch((caught) => caught);
      expectProtectedDenial(error, key);
      expect(label).toBeTruthy();
    }
    expect(run).not.toHaveBeenCalled();
    await expect(
      triggerBrowserAction("test.action.protected", { safe: true })
    ).resolves.toEqual({
      action: "test.action.protected",
      triggered: true,
      result: { args: { safe: true } },
    });
  });

  it("rejects protected DOM form values without changing the rendered controls", async () => {
    append(`
      <form data-control-form="dom.protected-fill">
        <input name="title" value="safe" />
        <input name="sessionPermission" value="server" />
        <select name="commandEnvFilter">
          <option value="allow">allow</option>
          <option value="deny">deny</option>
        </select>
        <input name="hostControl" type="checkbox" />
      </form>
    `);
    const form = document.querySelector<HTMLFormElement>(
      'form[data-control-form="dom.protected-fill"]'
    )!;
    const permission = form.querySelector<HTMLInputElement>(
      'input[name="sessionPermission"]'
    )!;
    const filter = form.querySelector<HTMLSelectElement>(
      'select[name="commandEnvFilter"]'
    )!;
    const hostControl = form.querySelector<HTMLInputElement>(
      'input[name="hostControl"]'
    )!;

    for (const [label, values] of PROTECTED_VALUES) {
      const key = Object.keys(values)[0] === "values" ? "approvalMode" : Object.keys(values)[0];
      const error = await fillBrowserForm("dom.protected-fill", {
        title: "changed",
        ...values,
      }).catch((caught) => caught);
      expectProtectedDenial(error, key);
      expect(label).toBeTruthy();
    }
    expect(
      await submitBrowserForm("dom.protected-fill", {
        sessionPermission: "full",
      }).catch((caught) => caught)
    ).toMatchObject({
      code: "POLICY_DENIED",
      details: { reasonCode: "PROTECTED_SETTING" },
    });
    expect(permission.value).toBe("server");
    expect(filter.value).toBe("allow");
    expect(hostControl.checked).toBe(false);
    expect(form.querySelector<HTMLInputElement>('input[name="title"]')!.value).toBe(
      "safe"
    );
  });
});
