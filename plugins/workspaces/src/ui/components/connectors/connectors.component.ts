/**
 * @module harness-workspaces/ui/components/connectors/connectors.component
 * @description The Connectors group of the session info box.
 * @summary The failed ones first, three at a time. A program installed on this computer (`*-cli`) does not receive our
 * connectors, so nothing is asked and nothing is drawn.
 */
import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import type { SessionConnectorInfo, SessionConnectorsAnswer } from "@decaf-ts/harness/shared";
import { isCliProvider } from "@decaf-ts/harness-chat/shared";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { TranslatePipe } from "@ngx-translate/core";
import type { SessionInfoTransport } from "../../transport/session-info.transport";
import { useSessionInfoTransport } from "../../transport/use-transport";
import { harnessWorkspacesConnectorsTheme } from "./theme";

/** How many are shown before the person asks for the rest. */
const SHOWN = 3;
const STATES: readonly string[] = ["connecting", "connected", "failed", "off"];
const REASONS: readonly string[] = ["timeout", "connection", "protocol", "refused", "unavailable", "unknown"];

/**
 * @description Connectors of a conversation (`ngx-decaf-harness-workspaces-connectors`)
 * @class DcfHarnessWorkspacesConnectorsComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-connectors",
  standalone: true,
  imports: [TranslatePipe, DcfHarnessInfoGroupComponent],
  templateUrl: "./connectors.component.html",
  styleUrl: "./connectors.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesConnectorsComponent {
  protected readonly theme = harnessWorkspacesConnectorsTheme;
  protected readonly rows = harnessInfoRowTheme;

  readonly sessionId = input<string>();
  readonly provider = input<string>();
  readonly apiBaseUrl = input<string>("");
  readonly apiToken = input<string>();

  private readonly transport: () => SessionInfoTransport = useSessionInfoTransport(
    () => this.apiBaseUrl(),
    () => this.apiToken()
  );

  protected readonly answer = signal<SessionConnectorsAnswer | null>(null);
  protected readonly failed = signal(false);
  protected readonly all = signal(false);
  protected readonly isCli = computed(() => isCliProvider(this.provider()));
  private readonly sorted = computed(() =>
    [...(this.answer()?.connectors ?? [])].sort((a, b) => Number(b.state === "failed") - Number(a.state === "failed"))
  );
  protected readonly visible = computed(() => (this.all() ? this.sorted() : this.sorted().slice(0, SHOWN)));
  protected readonly hidden = computed(() => this.sorted().length - this.visible().length);
  protected readonly empty = computed(() => {
    if (this.answer()?.failed) return "harness.workspace.info.connectors.configuration";
    return this.sorted().length ? null : "harness.workspace.info.connectors.none";
  });
  private reading = 0;

  constructor() {
    effect(() => {
      if (this.sessionId() && !this.isCli()) untracked(() => void this.load());
    });
  }

  protected stateKey(connector: SessionConnectorInfo): string {
    return `harness.workspace.info.connectors.state.${STATES.includes(connector.state) ? connector.state : "failed"}`;
  }

  protected reasonKey(connector: SessionConnectorInfo): string {
    const reason = connector.reason && REASONS.includes(connector.reason) ? connector.reason : "unknown";
    return `harness.workspace.info.connectors.reason.${reason}`;
  }

  protected async load(): Promise<void> {
    const reading = ++this.reading;
    this.failed.set(false);
    try {
      const answer = await this.transport().connectors(this.sessionId()!);
      if (reading === this.reading) this.answer.set(answer);
    } catch {
      if (reading === this.reading) this.failed.set(true);
    }
  }
}
