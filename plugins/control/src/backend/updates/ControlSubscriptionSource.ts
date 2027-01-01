import { controlError } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";

const POLL_INTERVAL_MS = 150;

export class ControlSubscriptionSource {
  readonly name = "ControlSubscription";

  constructor(
    private readonly control: ControlService,
    private readonly intervalMs = POLL_INTERVAL_MS
  ) {}

  async check(id: string): Promise<void> {
    if (!this.control.hasSubscription(id)) {
      throw controlError("NOT_FOUND", "control subscription was not found", {
        subscription: id,
      });
    }
  }

  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    let cursor: string | undefined;
    const read = () => {
      const batch = this.control.subscriptionEvents(id, {
        ...(cursor !== undefined ? { after: cursor } : {}),
        channel: "tool",
      });
      cursor = batch.cursor;
      return batch.events;
    };
    const initial = read();
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const emit = (events: unknown[]) => {
      for (const event of events) {
        if (stopped) return;
        void changed(event);
      }
    };
    emit(initial);
    timer = setInterval(() => {
      if (stopped) return;
      try {
        emit(read());
      } catch {
        stop();
      }
    }, this.intervalMs);
    return stop;
  }
}
