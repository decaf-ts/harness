import { Injectable, signal } from '@angular/core';

/**
 * @description Notification emitted when the harness accepts a GenUI action
 * @summary Carries the session and block identity of an accepted
 * `POST /genui/actions` request so a host can follow the resulting model turn
 * without reloading the transcript.
 * @interface GenuiActionNotification
 * @memberOf module:harness-ui/workspaces
 */
export interface GenuiActionNotification {
  /** Session the accepted action belongs to. */
  sessionId: string;
  /** Action name sent to the model. */
  name: string;
  /** Originating GenUI block id. */
  blockId: string;
  /** Originating GenUI spec id. */
  specId: string;
  /** Epoch milliseconds when the notification was published. */
  at: number;
  /** Monotonic notification sequence so repeated actions stay distinct. */
  seq: number;
}

/**
 * @description Root signal carrier for accepted GenUI action notifications
 * @summary Set by {@link GenuiActionService.relay} only when the HTTP response
 * carries `accepted: true`. The host workspace service watches
 * {@link GenuiActionEvents.accepted} to follow the action's session stream.
 * @class GenuiActionEvents
 * @memberOf module:harness-ui/workspaces
 */
@Injectable({ providedIn: 'root' })
export class GenuiActionEvents {
  private sequence = 0;

  /** Latest accepted GenUI action notification, or `null` before any action. */
  readonly accepted = signal<GenuiActionNotification | null>(null);

  /**
   * @description Publish one accepted GenUI action
   * @param {Omit<GenuiActionNotification, 'at' | 'seq'>} event - session and block identity.
   * @return {void}
   */
  notify(event: Omit<GenuiActionNotification, 'at' | 'seq'>): void {
    this.accepted.set({
      ...event,
      at: Date.now(),
      seq: ++this.sequence,
    });
  }
}
