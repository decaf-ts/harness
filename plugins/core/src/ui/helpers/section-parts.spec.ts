/**
 * @module harness-core/ui/helpers/section-parts.spec
 * @summary The search field over a settings list takes a translated accessible name.
 */
import { afterEach, describe, expect, it } from "vitest";
import { nameSettingsSearch } from "./section-parts";

afterEach(() => document.body.replaceChildren());

const searchField = (): HTMLInputElement => {
  const input = document.createElement("input");
  input.type = "search";
  return input;
};

describe("nameSettingsSearch", () => {
  it("names the field of the same page and not one outside it", () => {
    const page = document.createElement("div");
    page.className = "ion-page";
    const inside = searchField();
    const host = document.createElement("div");
    page.append(inside, host);
    const outside = searchField();
    document.body.append(page, outside);

    nameSettingsSearch(host, "Search commands");

    expect(inside.getAttribute("aria-label")).toBe("Search commands");
    expect(outside.getAttribute("aria-label")).toBeNull();
  });

  it("writes nothing when the name is empty", () => {
    const field = searchField();
    document.body.appendChild(field);

    nameSettingsSearch(field, "");

    expect(field.getAttribute("aria-label")).toBeNull();
  });
});
