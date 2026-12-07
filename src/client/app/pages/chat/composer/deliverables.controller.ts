import {
  projectDeliverables,
  type DeliverableEventLike,
  type DeliverableViewLike,
} from "./deliverables";

export interface DeliverableHistorySource {
  history(sessionId: string): Promise<DeliverableEventLike[]>;
}

export interface DeliverableContentSource {
  read(workspaceId: string, path: string): Promise<string | null>;
}

export interface DeliverableOpenState {
  id: string;
  item: DeliverableViewLike;
  loading: boolean;
  text: string | null;
  error: string | null;
}

export interface DeliverablesState {
  sessionId: string | null;
  items: DeliverableViewLike[];
  loading: boolean;
  error: string | null;
  open: DeliverableOpenState | null;
}

export interface DeliverablesControllerOptions {
  history: DeliverableHistorySource;
  content?: DeliverableContentSource;
}

type DeliverablesListener = (state: DeliverablesState) => void;

export function emptyDeliverablesState(sessionId: string | null = null): DeliverablesState {
  return { sessionId, items: [], loading: false, error: null, open: null };
}

export class DeliverablesController {
  private readonly history: DeliverableHistorySource;
  private readonly content?: DeliverableContentSource;
  private readonly listeners = new Set<DeliverablesListener>();
  private state: DeliverablesState = emptyDeliverablesState();
  private generation = 0;
  private disposed = false;

  constructor(options: DeliverablesControllerOptions) {
    this.history = options.history;
    this.content = options.content;
  }

  getState(): DeliverablesState {
    return {
      ...this.state,
      items: [...this.state.items],
      open: this.state.open ? { ...this.state.open } : null,
    };
  }

  subscribe(listener: DeliverablesListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async load(sessionId: string | null): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    if (!sessionId) {
      this.state = emptyDeliverablesState(null);
      this.emit();
      return;
    }
    this.state = { ...emptyDeliverablesState(sessionId), loading: true };
    this.emit();
    try {
      const events = await this.history.history(sessionId);
      if (this.isStale(generation)) return;
      this.state = {
        sessionId,
        items: projectDeliverables(events),
        loading: false,
        error: null,
        open: null,
      };
      this.emit();
    } catch (error) {
      if (this.isStale(generation)) return;
      this.state = { ...emptyDeliverablesState(sessionId), error: messageOf(error) };
      this.emit();
    }
  }

  async refresh(): Promise<void> {
    await this.load(this.state.sessionId);
  }

  async open(item: DeliverableViewLike, workspaceId?: string | null): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    const open: DeliverableOpenState = {
      id: item.id,
      item,
      loading: !!this.content && !!workspaceId,
      text: null,
      error: null,
    };
    this.state = { ...this.state, open };
    this.emit();
    if (!this.content || !workspaceId) return;
    try {
      const text = await this.content.read(workspaceId, item.path);
      if (this.isStale(generation)) return;
      this.state = { ...this.state, open: { ...open, loading: false, text } };
      this.emit();
    } catch (error) {
      if (this.isStale(generation)) return;
      this.state = { ...this.state, open: { ...open, loading: false, error: messageOf(error) } };
      this.emit();
    }
  }

  async retryOpen(workspaceId?: string | null): Promise<void> {
    const open = this.state.open;
    if (!open) return;
    await this.open(open.item, workspaceId);
  }

  close(): void {
    if (!this.state.open) return;
    this.generation += 1;
    this.state = { ...this.state, open: null };
    this.emit();
  }

  dispose(): void {
    this.disposed = true;
    this.generation += 1;
    this.listeners.clear();
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.getState();
    for (const listener of this.listeners) listener(snapshot);
  }

  private isStale(generation: number): boolean {
    return this.disposed || generation !== this.generation;
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  if (typeof error === "string" && error.length > 0) return error;
  return "Unable to load deliverables";
}
