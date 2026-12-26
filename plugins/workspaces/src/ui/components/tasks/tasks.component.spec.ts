import { TestBed } from "@angular/core/testing";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SESSION_INFO_TRANSPORT } from "../../transport/session-info.transport";
import { DcfHarnessWorkspacesTasksComponent, formatElapsed } from "./tasks.component";

beforeEach(() => vi.useFakeTimers({ now: 100_000 }));
afterEach(() => vi.useRealTimers());

it("C30 follows and stops a task", async () => {
  let changed = (): void => undefined;
  const stopWatching = vi.fn();
  const task = { id: "j1", kind: "command", label: "build", startedAt: 100_000, stopping: false };
  const tasks = vi.fn().mockResolvedValue({ running: [task], ended: 2 });
  const stopTask = vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue({ stopped: true });
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: SESSION_INFO_TRANSPORT, useValue: { tasks, stopTask } },
      {
        provide: HARNESS_UPDATES,
        useValue: {
          observe: (name: string, id: string, call: () => void) => {
            expect([name, id]).toEqual(["SessionTasks", "s1"]);
            changed = call;
            call();
            return stopWatching;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesTasksComponent);
  fixture.componentRef.setInput("sessionId", "s1");
  const settle = async (ms = 0): Promise<void> => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };
  await settle(1);
  const root = fixture.nativeElement as HTMLElement;
  const button = (): HTMLButtonElement => root.querySelector("li button")!;
  expect(root.textContent).toContain("0:00");
  await settle(65_000);
  expect(root.textContent).toContain("1:05");
  expect(tasks).toHaveBeenCalledTimes(1);
  expect(button().getAttribute("aria-label")).toBe("harness.workspace.info.tasks.stopName");

  button().click();
  await settle();
  expect(button().getAttribute("aria-disabled")).toBeNull();
  expect(root.querySelector('[role="alert"]')!.textContent).toContain("tasks.refused");

  button().click();
  await settle();
  expect(button().getAttribute("aria-disabled")).toBe("true");
  expect(button().textContent).toContain("tasks.stopping");
  button().click();
  expect(stopTask).toHaveBeenCalledTimes(2);

  tasks.mockResolvedValue({ running: [], ended: 3 });
  changed();
  await settle();
  expect(root.querySelector("li")).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  fixture.destroy();
  expect(stopWatching).toHaveBeenCalled();
});

it("F2 forgets a stopped task once it leaves the list", async () => {
  let changed = (): void => undefined;
  const task = { id: "j1", kind: "subagent", label: "agent", startedAt: 100_000, stopping: false };
  const tasks = vi.fn().mockResolvedValue({ running: [task], ended: 0 });
  const stopTask = vi.fn().mockResolvedValue({ stopped: true });
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: SESSION_INFO_TRANSPORT, useValue: { tasks, stopTask } },
      {
        provide: HARNESS_UPDATES,
        useValue: {
          observe: (_name: string, _id: string, call: () => void) => {
            changed = call;
            call();
            return () => undefined;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesTasksComponent);
  fixture.componentRef.setInput("sessionId", "s1");
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const button = (): HTMLButtonElement => root.querySelector("li button")!;
  button().click();
  await settle();
  expect(button().getAttribute("aria-disabled")).toBe("true");
  tasks.mockResolvedValue({ running: [], ended: 1 });
  changed();
  await settle();
  expect(root.querySelector("li")).toBeNull();
  tasks.mockResolvedValue({ running: [task], ended: 1 });
  changed();
  await settle();
  expect(button().getAttribute("aria-disabled")).toBeNull();
  button().click();
  await settle();
  expect(stopTask).toHaveBeenCalledTimes(2);
  fixture.destroy();
});

it("F3 says it is waiting while the list cannot be followed", async () => {
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: SESSION_INFO_TRANSPORT, useValue: { tasks: vi.fn().mockResolvedValue({ running: [], ended: 0 }) } },
      { provide: HARNESS_UPDATES, useValue: { observe: () => () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesTasksComponent);
  fixture.componentRef.setInput("sessionId", "s1");
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector('[role="status"]')).not.toBeNull();
  expect(root.textContent).toContain("harness.workspace.rightPanel.loading");
  fixture.destroy();
});

it("shows zero below zero and hours from one hour", () => {
  expect(formatElapsed(-5)).toBe("0:00");
  expect(formatElapsed(3_723_000)).toBe("1:02:03");
});
