/**
 * @module harness-remote/ui/helpers/start
 * @description One start flow: ask the public-address notice, start, then the confirmation PIN on 401.
 */
import type { RemoteState } from "../../shared/contracts";
import type { RemoteWay } from "../../shared/models/RemoteSettings";
import type { RemoteConfirm } from "../services/confirm";
import type { RemoteAction, RemoteActionRunner, RemoteTransport } from "../transport/remote.transport";

/** Who starts remote control, with the notice and the action runner that owns the PIN dialog. */
export interface RemoteStartFlow {
  readonly way: RemoteWay;
  readonly confirm: RemoteConfirm;
  readonly title: string;
  readonly message: string;
  /** The panel's action runner: on 401 it asks the PIN and runs the action again with it. */
  readonly run: RemoteActionRunner;
  readonly start: RemoteTransport["start"];
  readonly onState: (state: RemoteState) => void;
}

/**
 * @description Ask the notice when the address is public, then start remote control
 * @summary Tailscale starts without a question; Cloudflare asks the public notice
 * first and only then passes `accepted: true`. The action runner asks the
 * confirmation PIN when the route answers 401 and retries with it.
 * @param {RemoteStartFlow} flow - how to ask, start and receive the state.
 * @return {Promise<void>} resolves when started or when the person declined.
 * @function startRemoteControl
 * @category Plugins
 */
export async function startRemoteControl(flow: RemoteStartFlow): Promise<void> {
  let accepted: boolean | undefined;
  if (flow.way === "cloudflare") {
    const yes = await flow.confirm(flow.title, flow.message);
    if (!yes) return;
    accepted = true;
  }
  const action: RemoteAction = async (pin) => {
    flow.onState(await flow.start(accepted, pin));
  };
  await flow.run(action);
}
