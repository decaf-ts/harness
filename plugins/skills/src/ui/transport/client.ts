/**
 * @module harness-skills/ui/transport/client
 * @description HTTP client of the skill preferences and of the global skills folder.
 */
import {
  HarnessError,
  normalizeSkillPreferences,
  type SkillImportMode,
  type SkillImportResult,
  type SkillImportScan,
  type SkillImportSelection,
  type SkillLibraryRow,
  type SkillLibraryTransport,
  type SkillPreferences,
} from "@decaf-ts/harness/shared";

/**
 * @description Client of `/skills/library` and of the `skills` group of `/settings`
 * @class SkillsClient
 * @category Harness UI
 */
export class SkillsClient implements SkillLibraryTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string | null | undefined
  ) {}

  skillLibrary(): Promise<SkillLibraryRow[]> {
    return this.request("GET", "/skills/library");
  }

  refreshSkillLibrary(): Promise<SkillLibraryRow[]> {
    return this.request("POST", "/skills/library/refresh");
  }

  consolidateSkillLibrary(): Promise<SkillLibraryRow[]> {
    return this.request("POST", "/skills/library/consolidate");
  }

  scanSkillImports(): Promise<SkillImportScan[]> {
    return this.request("GET", "/skills/library/candidates");
  }

  importSkills(
    mode: SkillImportMode,
    selections: SkillImportSelection[]
  ): Promise<{ results: SkillImportResult[]; rows: SkillLibraryRow[] }> {
    return this.request("POST", "/skills/library/import", { mode, selections });
  }

  deleteSkill(dir: string): Promise<SkillLibraryRow[]> {
    return this.request("DELETE", `/skills/library/${encodeURIComponent(dir)}`);
  }

  async skillPreferences(): Promise<SkillPreferences> {
    const document = await this.request<{ values?: Record<string, unknown> }>("GET", "/settings");
    return normalizeSkillPreferences(document.values?.["skills"]);
  }

  async saveSkillPreferences(skills: SkillPreferences): Promise<void> {
    await this.request("PUT", "/settings", { values: { skills } });
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const failure = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      throw new HarnessError(
        failure.message ?? failure.error ?? `${method} ${path} failed with HTTP ${response.status}`,
        "SkillsRequestError",
        response.status
      );
    }
    return (await response.json()) as T;
  }
}
