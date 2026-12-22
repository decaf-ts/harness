import {
  DEFAULT_GENERAL_PREFERENCES,
  generalPreferencesFromValues,
  normalizeGeneralPreferences,
  validationFieldForMessage,
} from "../../../../src/shared/settings";
import { HarnessError } from "../../../../src/shared/errors";

describe("general preferences rules", () => {
  test("fills what is missing and keeps what is valid", () => {
    expect(normalizeGeneralPreferences(undefined)).toEqual(DEFAULT_GENERAL_PREFERENCES);
    expect(normalizeGeneralPreferences({ fontSize: "18", busySend: null, other: 1 })).toEqual({
      ...DEFAULT_GENERAL_PREFERENCES,
      fontSize: 18,
    });
  });

  test("the server default of the form is stored as empty", () => {
    expect(generalPreferencesFromValues({ sessionPermission: "server" }).sessionPermission).toBe("");
    expect(generalPreferencesFromValues({ sessionPermission: "full" }).sessionPermission).toBe("full");
  });

  test.each([
    ["fontSize", 9],
    ["fontSize", 25],
    ["fontSize", 14.5],
    ["language", "xx"],
    ["workDetail", "all"],
    ["busySend", "steer"],
    ["sessionPermission", "root"],
  ])("refuses %s = %s and names the field", (field, value) => {
    let error: unknown;
    try {
      normalizeGeneralPreferences({ [field]: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(400);
    expect(validationFieldForMessage((error as Error).message.replace(/^(\[[^\]]+\])+\s*/, ""))).toBe(field);
  });
});
