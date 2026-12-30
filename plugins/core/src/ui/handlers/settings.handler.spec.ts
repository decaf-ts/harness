import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormControl, FormGroup, Validators } from "@angular/forms";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE } from "../api/harness-api.service";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { SETTINGS_REQUEST_LIMIT_MS } from "../services/save-queue.service";
import { DcfHarnessSettingsStateService } from "../services/settings-state.service";
import { HarnessSettingsHandler, settingsFailureReason, type HarnessSettingsNotice } from "./settings.handler";

type Values = Record<string, unknown>;
let stored: Values;
let load: Mock<() => Promise<Values>>;
let save: Mock<(api: object, values: Values) => Promise<Values>>;
let toasts: Mock[];
let screen: EnvironmentInjector;

class SpecHandler extends HarnessSettingsHandler {
  load = (): Promise<Values> => load();
  save = (api: object, values: Values): Promise<Values> => save(api, values);
}

const form = (): FormGroup =>
  new FormGroup({ name: new FormControl("one", Validators.required), size: new FormControl("1") }) as unknown as FormGroup;

/** A handler of a screen that has read its values, with its form. */
async function open<H extends HarnessSettingsHandler>(type: new () => H, group = form()) {
  const handler = runInInjectionContext(screen, () => new type());
  handler.attach(group);
  await handler.read();
  return { handler, group };
}
const put = (group: FormGroup, field: string, value: string): void => group.get(field)!.setValue(value);
const later = () => {
  let resolve!: (value: Values) => void;
  return { answer: new Promise<Values>((done) => (resolve = done)), resolve: (value: Values) => resolve(value) };
};

beforeEach(() => {
  stored = { name: "one", size: 1 };
  load = vi.fn(async () => ({ ...stored }));
  save = vi.fn(async (_api, values) => ({ ...(stored = { ...stored, ...values }) }));
  toasts = (["success", "error"] as const).map(
    (kind) => vi.spyOn(getNgxToast(), kind).mockResolvedValue(undefined as never) as unknown as Mock
  );
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: HARNESS_UI_API_BASE, useValue: "http://x" }],
  });
  screen = createEnvironmentInjector([DcfHarnessSettingsStateService], TestBed.inject(EnvironmentInjector));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("settingsFailureReason", () => {
  it.each([
    ["PluginDisabledByConfigError", 409, "main.pluginRefusal.disabledByConfig"],
    ["PluginNotTrustedError", 409, "main.pluginRefusal.notTrusted"],
    ["PluginNotInstalledError", 409, "main.pluginRefusal.notInstalled"],
    ["PluginMissingDependencyError", 409, "main.pluginRefusal.waiting"],
    ["PluginLoadError", 500, "main.pluginRefusal.failedToStart"],
    ["PluginToggleRefusedError", 409, "main.pluginRefusal.unknown"],
  ])("names %s in our words, masked or detailed", (name, code, key) => {
    // Production: the server sends only the masked head; the tab adds its own.
    const masked = new HarnessError(`[${name}][${code}]`, "NoticesRequestError", code);
    expect(settingsFailureReason(masked)).toBe(key);
    // Development: the message carries the reason after a single head, never another head.
    const detailed = new HarnessError(
      `[${name}][${code}] Plugin "x" was not changed: the reason`,
      "NoticesRequestError",
      code
    );
    expect(settingsFailureReason(detailed)).toBe(key);
  });

  it("gives the general text for a refusal it does not know", () => {
    expect(settingsFailureReason(new HarnessError("[SomeOtherError][409]", "NoticesRequestError", 409))).toBe(
      "main.pluginRefusal.unknown"
    );
  });

  it("keeps the readable text of another failure without an internal head", () => {
    expect(
      settingsFailureReason(new HarnessError("[BadRequestError][400] name is too long", "NoticesRequestError", 400))
    ).toBe("name is too long");
  });
});

it("saves only what changed, and nothing when nothing did", async () => {
  const { handler, group } = await open(SpecHandler);
  handler.commit();
  expect(save).not.toHaveBeenCalled();
  put(group, "size", "2");
  handler.commit();
  await vi.waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ baseUrl: "http://x", token: undefined }, { size: "2" }));
  await vi.waitFor(() => expect(handler.values()).toEqual({ name: "one", size: "2" }));
  expect(toasts[0]).toHaveBeenCalledExactlyOnceWith("main.settingsSavedToast");
});

it("sends fast changes one at a time and ends with the last value, also when it is the first one again", async () => {
  const { handler, group } = await open(SpecHandler);
  const first = later();
  save.mockImplementationOnce(() => first.answer);
  put(group, "name", "two");
  handler.commit();
  for (const name of ["three", "four", "one"]) {
    put(group, "name", name);
    put(group, "size", "9");
    handler.commit();
  }
  expect(save).toHaveBeenCalledTimes(1);
  first.resolve({ name: "two", size: 1 });
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.lastCall![1]).toEqual({ name: "one", size: "9" });
});

it("leaves out a field that is not valid", async () => {
  const { handler, group } = await open(SpecHandler);
  put(group, "name", "");
  put(group, "size", "2");
  handler.commit();
  await vi.waitFor(() => expect(save.mock.calls.map(([, values]) => values)).toEqual([{ size: "2" }]));
  expect(group.get("name")!.touched).toBe(true);
});

it("keeps what was typed after a failure, says it and sends it again", async () => {
  const { handler, group } = await open(SpecHandler);
  save.mockRejectedValueOnce(new Error("no space"));
  put(group, "name", "two");
  handler.commit();
  const { failures } = screen.get(DcfHarnessSettingsStateService);
  await vi.waitFor(() => expect(failures()).toMatchObject([{ text: "settings.failure.save", reason: "no space" }]));
  expect(group.get("name")!.value).toBe("two");
  expect(toasts[1]).not.toHaveBeenCalled();
  // Retried and refused again, it is still one failure.
  save.mockRejectedValueOnce(new Error("no space"));
  failures()[0].retry();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(handler.busy()).toBe(false));
  expect(failures()).toHaveLength(1);
  failures()[0].retry();
  await vi.waitFor(() => expect(failures()).toEqual([]));
  expect(stored["name"]).toBe("two");
  expect(toasts[0]).toHaveBeenCalledTimes(1);
});

it("puts a refusal under the field it names", async () => {
  const { handler, group } = await open(SpecHandler);
  save.mockRejectedValueOnce(new Error("[BadRequestError][400] name must be shorter"));
  put(group, "name", "two");
  handler.commit();
  await vi.waitFor(() => expect(group.get("name")!.errors).toEqual({ server: "name must be shorter" }));
  expect(group.get("name")!.touched).toBe(true);
  expect(screen.get(DcfHarnessSettingsStateService).failures()).toEqual([]);
  for (const toast of toasts) expect(toast).not.toHaveBeenCalled();
});

it("gives up on a request that is never answered", async () => {
  const { handler, group } = await open(SpecHandler);
  vi.useFakeTimers();
  save.mockImplementationOnce(() => new Promise(() => undefined));
  put(group, "name", "two");
  handler.commit();
  await vi.advanceTimersByTimeAsync(SETTINGS_REQUEST_LIMIT_MS);
  expect(screen.get(DcfHarnessSettingsStateService).failures()).toMatchObject([{ reason: "settings.failure.offline" }]);
  expect(handler.busy()).toBe(false);
});

it("does nothing while the plugin is off, not even with a change that waits, and saves again once it is on", async () => {
  const { handler, group } = await open(SpecHandler);
  const { on } = screen.get(DcfHarnessSettingsStateService);
  const first = later();
  save.mockImplementationOnce(() => first.answer);
  put(group, "name", "two");
  handler.commit();
  put(group, "size", "2");
  handler.commit();
  on.set(false);
  first.resolve({ name: "two", size: 1 });
  await vi.waitFor(() => expect(handler.values()).toEqual({ name: "two", size: 1 }));
  put(group, "name", "three");
  handler.commit();
  await handler.read();
  expect(await handler.submit({ name: "four" })).toBe(false);
  expect([save.mock.calls.length, load.mock.calls.length, toasts[1].mock.calls.length]).toEqual([1, 1, 0]);
  on.set(true);
  handler.commit();
  await vi.waitFor(() => expect(save.mock.lastCall![1]).toEqual({ name: "three", size: "2" }));
});

it("waits for a save of a screen that was left before it reads", async () => {
  const { handler, group } = await open(SpecHandler);
  const slow = later();
  save.mockImplementationOnce(() => slow.answer);
  put(group, "name", "two");
  handler.commit();
  const next = open(SpecHandler);
  await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(1);
  slow.resolve({ name: "two", size: 1 });
  await next;
  expect(load).toHaveBeenCalledTimes(2);
});

it.each(["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"])(
  "says in our words that the server did not answer: %s",
  async (message) => {
    load.mockRejectedValueOnce(new TypeError(message));
    const { handler } = await open(SpecHandler);
    expect(handler.error()).toBe("settings.failure.offline");
    // Nothing was read: the card says it, not the page.
    expect(screen.get(DcfHarnessSettingsStateService).failures()).toEqual([]);
  }
);

it("keeps each failure until its own success, and drops it when the plugin is turned off or the screen goes", async () => {
  const { on, failures } = screen.get(DcfHarnessSettingsStateService);
  const [first, second] = [await open(SpecHandler), await open(SpecHandler)];
  save.mockRejectedValue(new Error("no space"));
  for (const { handler, group } of [first, second]) {
    put(group, "size", "2");
    handler.commit();
    await vi.waitFor(() => expect(failures().at(-1)?.owner).toBe(handler));
  }
  expect(failures()).toHaveLength(2);
  save.mockImplementation(async (_api, values) => ({ ...stored, ...values }));
  second.handler.commit();
  await vi.waitFor(() => expect(failures().map(({ owner }) => owner)).toEqual([first.handler]));
  on.set(false);
  TestBed.tick();
  expect(failures()).toEqual([]);
});

it("shares the failures of the page with the sections inside it", () => {
  const inner = createEnvironmentInjector([DcfHarnessSettingsStateService], screen);
  expect(inner.get(DcfHarnessSettingsStateService)).not.toBe(screen.get(DcfHarnessSettingsStateService));
  expect(inner.get(DcfHarnessSettingsStateService).failures).toBe(screen.get(DcfHarnessSettingsStateService).failures);
});

it("writes nothing on a screen that is gone", async () => {
  const { handler, group } = await open(SpecHandler);
  const slow = later();
  save.mockImplementationOnce(() => slow.answer);
  put(group, "name", "two");
  handler.commit();
  const { values, error } = handler;
  screen.destroy();
  slow.resolve({ name: "server", size: 5 });
  await vi.waitFor(() => expect(toasts[0]).toHaveBeenCalled());
  expect([values(), error()]).toEqual([{ name: "one", size: 1 }, ""]);
});

it("tells everything through one method: replaced, there is no toast and it gets every result", async () => {
  const notices: HarnessSettingsNotice[] = [];
  class OwnNotice extends SpecHandler {
    override notify(notice: HarnessSettingsNotice): void {
      notices.push(notice);
    }
  }
  const { handler, group } = await open(OwnNotice);
  save.mockRejectedValueOnce(new Error("offline"));
  put(group, "name", "two");
  handler.commit();
  await vi.waitFor(() => expect(notices).toHaveLength(1));
  expect(notices[0]).toMatchObject({ kind: "failed", text: "settings.failure.save", values: { reason: "offline" } });
  notices[0].retry!();
  await vi.waitFor(() => expect(notices).toHaveLength(2));
  expect(notices[1]).toEqual({ kind: "saved", text: "main.settingsSavedToast" });
  for (const toast of toasts) expect(toast).not.toHaveBeenCalled();
});
