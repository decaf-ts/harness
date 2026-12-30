import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it, vi } from "vitest";
import { SESSION_INFO_TRANSPORT } from "../../transport/session-info.transport";
import { DcfHarnessWorkspacesConnectorsComponent } from "./connectors.component";

const five = [
  { name: "a", state: "connected" },
  { name: "b", state: "failed", reason: "timeout" },
  { name: "c", state: "off" },
  { name: "d", state: "failed", reason: "refused", status: 401 },
  { name: "e", state: "connecting" },
];

async function mount(answer: unknown, provider = "vendor") {
  const connectors = vi.fn().mockResolvedValue(answer);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: SESSION_INFO_TRANSPORT, useValue: { connectors } }] });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesConnectorsComponent);
  fixture.componentRef.setInput("sessionId", "s1");
  fixture.componentRef.setInput("provider", provider);
  for (let turn = 0; turn < 3; turn++) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  return { fixture, connectors, root: fixture.nativeElement as HTMLElement };
}

it("C29 shows the connectors", async () => {
  const { fixture, root } = await mount({ connectors: five });
  const names = () => [...root.querySelectorAll("li span[title]")].map((element) => element.textContent);
  expect(names()).toEqual(["b", "d", "a"]);
  expect(root.textContent).toContain("connectors.reason.timeout");
  expect(root.textContent).toContain("connectors.reason.refused");
  expect(root.textContent).toContain("(401)");
  const more = root.querySelector<HTMLButtonElement>("button")!;
  expect(more.textContent).toContain("connectors.more");
  more.click();
  fixture.detectChanges();
  expect(names()).toHaveLength(5);
  expect((await mount({ connectors: [] })).root.textContent).toContain("connectors.none");
  expect((await mount({ connectors: [], failed: "configuration" })).root.textContent).toContain("connectors.configuration");
});

it("C31 says nothing of a program of this computer", async () => {
  const { root, connectors } = await mount({ connectors: five }, "x-cli");
  expect(root.textContent!.trim()).toBe("");
  expect(connectors).not.toHaveBeenCalled();
});
