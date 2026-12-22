import { beforeEach, describe, expect, it } from "vitest";
import {
  addRule,
  defaultSearchPreferences,
  removeRule,
} from "../../shared/search-rules";
import {
  SEARCH_PREFERENCES_STORAGE_KEY,
  readWorkspaceSearchPreferences,
  writeWorkspaceSearchPreferences,
} from "./search-preferences";

describe("workspace search preferences storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("C14 search preferences persist per root with only changed fields", () => {
    expect(SEARCH_PREFERENCES_STORAGE_KEY).toBe(
      "dcf-harness-workspace-files-search.v1"
    );
    const defaults = defaultSearchPreferences();
    expect(readWorkspaceSearchPreferences("/repo", localStorage)).toEqual(
      defaults
    );

    const hidden = { ...defaults, showHidden: true };
    writeWorkspaceSearchPreferences("/repo", hidden, localStorage);
    const stored = JSON.parse(
      localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY) ?? "{}"
    );
    expect(stored).toEqual({ "/repo": { showHidden: true } });

    const added = addRule(removeRule(defaults.rules, "dist"), "tmp");
    expect(added.kind).toBe("ok");
    writeWorkspaceSearchPreferences(
      "/other",
      {
        ...defaults,
        respectGitignore: false,
        rules: added.kind === "ok" ? added.rules : defaults.rules,
      },
      localStorage
    );
    expect(readWorkspaceSearchPreferences("/repo", localStorage)).toEqual(
      hidden
    );
    expect(readWorkspaceSearchPreferences("/other", localStorage)).toMatchObject({
      showHidden: false,
      respectGitignore: false,
    });

    writeWorkspaceSearchPreferences("/repo", defaults, localStorage);
    const after = JSON.parse(
      localStorage.getItem(SEARCH_PREFERENCES_STORAGE_KEY) ?? "{}"
    );
    expect(after["/repo"]).toBeUndefined();
    expect(readWorkspaceSearchPreferences("/repo", localStorage)).toEqual(
      defaults
    );
  });

  it("malformed stored values read as defaults", () => {
    localStorage.setItem(SEARCH_PREFERENCES_STORAGE_KEY, "{not json");
    expect(readWorkspaceSearchPreferences("/repo", localStorage)).toEqual(
      defaultSearchPreferences()
    );
    localStorage.setItem(
      SEARCH_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ "/repo": { showHidden: "yes", rules: "nope" } })
    );
    expect(readWorkspaceSearchPreferences("/repo", localStorage)).toEqual(
      defaultSearchPreferences()
    );
  });
});
