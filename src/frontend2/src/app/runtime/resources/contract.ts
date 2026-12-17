import type { ObservableSnapshot } from "../store";

export interface ResourceFailure {
  readonly message: string;
  readonly code?: string;
  readonly status?: number;
}

export type ResourceResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ResourceFailure };

export type ResourceProtocol = string;

export type ResourceStatus = "none" | "loading" | "live" | "failed";

export interface ResourceSnapshot<Value> {
  readonly status: ResourceStatus;
  readonly value: Value | undefined;
  readonly failure: ResourceFailure | undefined;
}

export interface ResourceOpenContext {
  readonly signal: AbortSignal;
}

export interface ResourceProvider<P extends ResourceProtocol = ResourceProtocol> {
  readonly protocol: P;
  open(
    address: string,
    ctx: ResourceOpenContext,
  ): AsyncIterable<ResourceResult<unknown>>;
}

export interface Resources {
  register<P extends ResourceProtocol>(provider: ResourceProvider<P>): () => void;
  pin(address: string, signal: AbortSignal): void;
  source(address: string): ObservableSnapshot<ResourceSnapshot<unknown>>;
}
