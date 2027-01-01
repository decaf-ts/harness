import type { ControlUiBridgeService } from "../services/ControlUiBridgeService.js";

export class ControlUiSource {
  readonly name = "ControlUi";

  constructor(private readonly bridge: ControlUiBridgeService) {}

  async check(id: string): Promise<void> {
    void id;
  }

  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const clientId = typeof id === "string" ? id.trim() || "ui" : "ui";
    return this.bridge.attach(clientId, (request) => changed(request));
  }
}
