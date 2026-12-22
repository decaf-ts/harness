import "reflect-metadata";
import { Component, Injectable, provideZoneChangeDetection } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import {
  TerminalComponent, TerminalSettings as UiSettings, provideTerminalPtyTransport,
  type TerminalPtyAckFrame, type TerminalPtySnapshotFrame, type TerminalPtyStateFrame, type TerminalPtyTransport,
} from "@decaf-ts/harness-terminal/ui";
import { TerminalSettings as SharedSettings } from "@decaf-ts/harness-terminal/shared";

/** In-memory shell: echoes what is typed and answers `echo <text>`. */
@Injectable()
export class FakePty implements TerminalPtyTransport {
  private lines = ["fake$ "]; private sequence = 0; private typed = "";
  private get info() { return { sessionId: "fake-1", status: { kind: "running", state: "running" } as const }; }
  private frame(): TerminalPtySnapshotFrame { return { type: "snapshot", sequence: this.sequence, screen: this.lines.join("\n"), lines: this.lines, info: this.info, writable: true }; }
  private state(): TerminalPtyStateFrame { return { type: "state", info: this.info, writable: true }; }
  async open(): Promise<TerminalPtySnapshotFrame> { return this.frame(); }
  async reconnect(): Promise<TerminalPtySnapshotFrame> { return this.frame(); }
  async input(_owner: string, id: string, data: string): Promise<TerminalPtyAckFrame> {
    this.sequence += 1;
    for (const key of data) {
      if (key === "\r") { const out = this.typed.replace(/^echo /, ""); this.typed = ""; this.lines = [...this.lines, out, "fake$ "]; }
      else { this.typed += key; this.lines = [...this.lines.slice(0, -1), `fake$ ${this.typed}`]; }
    }
    return { type: "ack", sessionId: id, accepted: true };
  }
  async resize(): Promise<TerminalPtyStateFrame> { return this.state(); }
  async close(): Promise<TerminalPtyStateFrame> { return this.state(); }
}

@Component({ selector: "app-root", imports: [TerminalComponent], template: `<div style="height:300px;width:600px"><ngx-decaf-terminal sessionId="outside" /></div><p id="same">{{ same }}</p>` })
export class App { readonly same = `one TerminalSettings class: ${UiSettings === SharedSettings}`; }

void bootstrapApplication(App, { providers: [provideZoneChangeDetection(), provideRouter([]), provideTranslateService({ lang: "en" }), provideTerminalPtyTransport(FakePty)] }).then((app) => app.injector.get(TranslateService).setTranslation("en", { harness: { workspace: { rightPanel: { terminal: { starting: "Starting terminal…", connected: "Connected", disconnected: "Disconnected", exited: "Exited", failed: "Terminal failed", new: "New terminal", reconnect: "Reconnect", emulatorLabel: "Terminal" } } } } }));
