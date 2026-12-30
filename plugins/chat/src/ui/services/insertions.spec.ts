/**
 * @module harness-chat/ui/services/insertions.spec
 * @summary The chat on screen lends its caret and its sender; a page kept behind lends neither.
 */
import "@angular/compiler";
import { Component, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import type { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import type { HarnessChatHost } from "../components/chat/host";
import { followInsertions } from "./insertions";

@Component({ selector: "test-insertions-probe", standalone: true, template: "" })
class ProbeComponent {
  readonly open = signal(true);
  readonly drawn = signal(true);
  readonly running = signal(false);
  readonly draft = signal("keep me");
  readonly sessionId = signal<string | null>("s1");
  readonly composerBusy = signal(false);
  readonly sent: string[] = [];
  readonly queue: string[] = [];
  readonly draftChanged = vi.fn();
  readonly insertAtCursor = vi.fn();
  readonly composer = {
    insertionPoint: () => ({ start: 0, end: 0, draft: this.draft() }),
    insertAtCursor: this.insertAtCursor,
  };
  readonly host: HarnessChatHost;

  constructor() {
    this.host = {
      isOpen: () => this.open(),
      sessionId: this.sessionId,
      composerBusy: this.composerBusy,
      sendMessage: async (message: string) => {
        if (this.running()) {
          this.queue.push(message);
          return;
        }
        this.sent.push(message);
      },
      draftChanged: this.draftChanged,
    } as unknown as HarnessChatHost;
    followInsertions(
      () => this.host,
      () => (this.drawn() ? (this.composer as unknown as DcfHarnessChatComposerComponent) : undefined)
    );
  }
}

describe("followInsertions", () => {
  const mount = async (): Promise<ComponentFixture<ProbeComponent>> => {
    TestBed.configureTestingModule({ providers: [] });
    const fixture = TestBed.createComponent(ProbeComponent);
    fixture.detectChanges();
    TestBed.tick();
    await fixture.whenStable();
    return fixture;
  };

  it("[GP-C11] submit sends the text through the chat on screen, queued while running, keeping the draft", async () => {
    const fixture = await mount();
    const probe = fixture.componentInstance;
    const inserts = TestBed.inject(DcfHarnessComposerInsertService);
    expect(inserts.submit("line comment")).toBe(true);
    await Promise.resolve();
    expect(probe.sent).toEqual(["line comment"]);
    expect(probe.draft()).toBe("keep me");
    expect(probe.draftChanged).not.toHaveBeenCalled();
    expect(probe.insertAtCursor).not.toHaveBeenCalled();

    probe.running.set(true);
    expect(inserts.submit("while running")).toBe(true);
    await Promise.resolve();
    expect(probe.queue).toEqual(["while running"]);
    expect(probe.sent).toEqual(["line comment"]);
    expect(probe.draft()).toBe("keep me");
  });

  it("[GP-C11] submit answers false and sends nothing without a chat on screen", async () => {
    const fixture = await mount();
    const probe = fixture.componentInstance;
    const inserts = TestBed.inject(DcfHarnessComposerInsertService);
    probe.open.set(false);
    fixture.detectChanges();
    TestBed.tick();
    await fixture.whenStable();
    expect(inserts.submit("no one")).toBe(false);
    probe.open.set(true);
    probe.drawn.set(false);
    fixture.detectChanges();
    TestBed.tick();
    await fixture.whenStable();
    expect(inserts.submit("still no one")).toBe(false);
    await Promise.resolve();
    expect(probe.sent).toEqual([]);
    expect(probe.queue).toEqual([]);
  });

  it("keeps inserting published text at the caret of the chat on screen", async () => {
    const fixture = await mount();
    const probe = fixture.componentInstance;
    const inserts = TestBed.inject(DcfHarnessComposerInsertService);
    inserts.insert("hello ");
    fixture.detectChanges();
    await fixture.whenStable();
    TestBed.tick();
    expect(probe.insertAtCursor).toHaveBeenCalledWith("hello ");
  });
});
