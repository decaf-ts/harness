import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormControl, FormGroup, Validators } from "@angular/forms";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import { SETTINGS_REQUEST_LIMIT_MS } from "../services/save-queue.service";
import { DcfHarnessSettingsStateService } from "../services/settings-state.service";
import { HarnessSettingsHandler, type HarnessSettingsNotice } from "./settings.handler";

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
  save.mockRejectedValueOnce(new Error("offline"));
  put(group, "name", "two");
  handler.commit();
  await vi.waitFor(() => expect(handler.error()).toBe("offline"));
  expect(group.get("name")!.value).toBe("two");
  expect(toasts[1]).toHaveBeenCalledExactlyOnceWith("main.settingsSaveError offline");
  handler.retry();
  await vi.waitFor(() => expect(handler.error()).toBe(""));
  expect(stored["name"]).toBe("two");
});

it("puts a refusal under the field it names", async () => {
  const { handler, group } = await open(SpecHandler);
  save.mockRejectedValueOnce(new Error("[BadRequestError][400] name must be shorter"));
  put(group, "name", "two");
  handler.commit();
  await vi.waitFor(() => expect(group.get("name")!.errors).toEqual({ server: "name must be shorter" }));
  expect([handler.error(), group.get("name")!.touched]).toEqual(["", true]);
});

it("gives up on a request that is never answered", async () => {
  const { handler, group } = await open(SpecHandler);
  vi.useFakeTimers();
  save.mockImplementationOnce(() => new Promise(() => undefined));
  put(group, "name", "two");
  handler.commit();
  await vi.advanceTimersByTimeAsync(SETTINGS_REQUEST_LIMIT_MS);
  expect(handler.error()).toContain("did not answer");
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
  expect(notices[0]).toMatchObject({ kind: "failed", text: "main.settingsSaveError", values: { reason: "offline" } });
  notices[0].retry!();
  await vi.waitFor(() => expect(notices).toHaveLength(2));
  expect(notices[1]).toEqual({ kind: "saved", text: "main.settingsSavedToast" });
  for (const toast of toasts) expect(toast).not.toHaveBeenCalled();
});
