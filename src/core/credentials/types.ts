export interface LlmCredentialResolver {
  resolve(value: string, options?: unknown): Promise<string>;
  refresh?(value: string, options?: unknown): Promise<string>;
}
