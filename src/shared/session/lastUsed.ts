/**
 * @description Provider and model of one run
 * @interface IModelRoute
 * @category Session
 */
export interface IModelRoute {
  provider: string;
  model: string;
}

/**
 * @description The models the user used last, as `GET /sessions/last-used-models` answers
 * @interface ILastUsedModels
 * @category Session
 */
export interface ILastUsedModels {
  /** Last provider and model of each workspace, by workspace id. */
  workspaces: Record<string, IModelRoute>;
  /** Last model of each provider, in any workspace, by provider id. */
  providers: Record<string, string>;
}
