/**
 * @module harness-remote/ui/components/panel
 * @description Draws the state, the notice, the devices, the requests and their buttons.
 */
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { RemoteState } from "../../../shared/contracts";
import { REMOTE_TRANSPORT, type RemoteTransport } from "../../transport/remote.transport";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-panel",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfTranslatePipe],
  templateUrl: "./panel.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessRemotePanelComponent implements OnInit {
  protected readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);
  protected readonly state = signal<RemoteState | undefined>(undefined);
  protected readonly error = signal<string | undefined>(undefined);

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    try {
      this.state.set(await this.transport.state());
      this.error.set(undefined);
    } catch (error: unknown) {
      this.error.set((error as Error)?.message ?? String(error));
    }
  }

  protected async run(action: () => Promise<RemoteState>): Promise<void> {
    try {
      this.state.set(await action());
      this.error.set(undefined);
    } catch (error: unknown) {
      this.error.set((error as Error)?.message ?? String(error));
    }
  }

  protected start(): Promise<void> {
    return this.run(() => this.transport.start());
  }

  protected stop(): Promise<void> {
    return this.run(() => this.transport.stop());
  }

  protected admit(id: string): Promise<void> {
    return this.run(() => this.transport.decide(id, true));
  }

  protected deny(id: string): Promise<void> {
    return this.run(() => this.transport.decide(id, false));
  }

  protected putOut(id: string): Promise<void> {
    return this.run(() => this.transport.revokeDevice(id));
  }

  protected putOutAll(): Promise<void> {
    return this.run(() => this.transport.revokeAll());
  }

  protected secondsLeft(ms: number): number {
    return Math.max(0, Math.ceil(ms / 1000));
  }

  protected when(ms: number): string {
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return String(ms);
    }
  }
}
