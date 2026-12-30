/**
 * @module harness-chat/ui/tokens/agent-mentions.tokens
 * @summary Injection token of the agents the `@` menu and sent messages know.
 * @description The chat reads the callable agents through this source. The agents plugin binds
 * its loader while it is on; without one the source stays empty and the chat works as before.
 */
import { InjectionToken, signal, type Signal } from "@angular/core";

/**
 * @description One agent the chat may mention by call name
 * @interface HarnessChatAgent
 * @memberOf module:harness-chat/ui/tokens/agent-mentions.tokens
 */
export interface HarnessChatAgent {
  /** Call name used after `@agent:` and in the tool argument. */
  readonly callName: string;
  /** Display name shown in the picker and the sent message. */
  readonly name: string;
  /** Optional one-line description shown under the name. */
  readonly description?: string;
}

/**
 * @description Reads the current callable agents from their owner
 * @typedef {() => Promise<readonly HarnessChatAgent[]>} HarnessChatAgentLoader
 * @memberOf module:harness-chat/ui/tokens/agent-mentions.tokens
 */
export type HarnessChatAgentLoader = () => Promise<
  readonly HarnessChatAgent[]
>;

/**
 * @description Source of agents for the chat
 * @summary Holds the last loaded list and the way to load it. The agents plugin binds the
 * loader in its start; the token's default source has none and answers an empty list, so the
 * chat works the same with no plugin bound.
 * @interface HarnessChatAgentsSource
 * @memberOf module:harness-chat/ui/tokens/agent-mentions.tokens
 */
export interface HarnessChatAgentsSource {
  /** Agents loaded last, or an empty list before the first load. */
  readonly agents: Signal<readonly HarnessChatAgent[]>;
  /** Whether a successful load or a missing loader settled the list. */
  readonly loaded: Signal<boolean>;
  /** Loads the agents through the bound loader, or answers an empty list. */
  load(): Promise<readonly HarnessChatAgent[]>;
  /** Binds the loader of the agents plugin; returns the disposer that unbinds it. */
  bind(loader: HarnessChatAgentLoader): () => void;
}

/** Default source used while no agents plugin binds its loader. */
class DcfHarnessChatAgentsSource implements HarnessChatAgentsSource {
  private readonly state = signal<readonly HarnessChatAgent[]>([]);
  private readonly settled = signal(false);
  private loader: HarnessChatAgentLoader | null = null;
  private pending: Promise<readonly HarnessChatAgent[]> | null = null;

  readonly agents = this.state.asReadonly();
  readonly loaded = this.settled.asReadonly();

  bind(loader: HarnessChatAgentLoader): () => void {
    this.loader = loader;
    this.settled.set(false);
    return () => {
      if (this.loader !== loader) return;
      this.loader = null;
      this.state.set([]);
      this.settled.set(false);
    };
  }

  load(): Promise<readonly HarnessChatAgent[]> {
    if (this.pending) return this.pending;
    const loader = this.loader;
    if (!loader) {
      this.state.set([]);
      this.settled.set(true);
      return Promise.resolve([]);
    }
    const pending = Promise.resolve()
      .then(() => loader())
      .then((agents) => {
        if (this.loader === loader) {
          this.state.set(agents);
          this.settled.set(true);
        }
        return agents;
      })
      .finally(() => {
        if (this.pending === pending) this.pending = null;
      });
    this.pending = pending;
    return pending;
  }
}

/**
 * @description Agents the chat may offer in the `@` menu and resolve in messages
 * @const HARNESS_CHAT_AGENTS
 * @memberOf module:harness-chat/ui/tokens/agent-mentions.tokens
 */
export const HARNESS_CHAT_AGENTS = new InjectionToken<HarnessChatAgentsSource>(
  "HARNESS_CHAT_AGENTS",
  {
    providedIn: "root",
    factory: () => new DcfHarnessChatAgentsSource(),
  }
);
