export interface ObservableSnapshot<T> {
  getSnapshot(): T;
  subscribe(fn: () => void): () => void;
}

export type SnapshotSelectorHook<T> = <S>(
  sel: (state: T) => S,
  eq?: (left: S, right: S) => boolean,
) => S;

export type MaybeSnapshotSelectorHook<T> = <S>(
  sel: (state: T) => S,
  eq?: (left: S, right: S) => boolean,
) => S | undefined;

export type ActionsDecl<T> = Record<string, (draft: T, ...params: any[]) => void>;

export type BakedActions<T, A extends ActionsDecl<T>> = {
  [K in keyof A]: A[K] extends (draft: T, ...params: infer P) => void
    ? (...params: P) => void
    : never;
};

export interface StoreSpec<T, A extends ActionsDecl<T>> {
  init: () => T;
  persist?: string;
  actions: A;
}

export interface StoreInstance<T, A extends ActionsDecl<T>> {
  readonly actions: BakedActions<T, A>;
  getSnapshot(): T;
  subscribe(fn: () => void): () => void;
  clearPersisted(): void;
}

export interface StoreHandle<T, A extends ActionsDecl<T>> {
  readonly spec: StoreSpec<T, A>;
  create(scopeKey?: string): StoreInstance<T, A>;
}

export type StoreFactory = () => StoreHandle<any, any>;

export type StoreDecl = StoreHandle<any, any> | StoreFactory;

export type HandleOf<H> = H extends () => infer R ? R : H;

export type BoundActions<H> = H extends StoreHandle<infer T, infer A>
  ? BakedActions<T, A>
  : never;

export type PropsStore<H> = H extends StoreHandle<infer T, infer A>
  ? { useStore: SnapshotSelectorHook<T>; actions: BakedActions<T, A> }
  : object;

export type DefineStore = <T, A extends ActionsDecl<T>>(
  spec: StoreSpec<T, A>,
) => StoreHandle<T, A>;
