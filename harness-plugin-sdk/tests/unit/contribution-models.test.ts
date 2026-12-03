/**
 * @module harness-plugin-sdk/tests/unit/contribution-models.test
 * @summary Unit coverage for the imperative contribution model factories and
 * their id-derivation rules.
 */

import {
  createFlowModel,
  createLocaleModel,
  createPageModel,
  createPanelModel,
  createThemeModel,
} from "../../src/shared/contribution-models";

describe("contribution model factories", () => {
  it("builds a panel contribution", () => {
    expect(createPanelModel({ id: "notes.sidebar", slot: "sidebar" })).toEqual({
      kind: "panel",
      id: "notes.sidebar",
      slot: "sidebar",
    });
  });

  it("derives a page id from the path", () => {
    expect(createPageModel({ path: "notes", title: "Notes" })).toEqual({
      kind: "page",
      id: "notes",
      path: "notes",
      title: "Notes",
    });
  });

  it("keeps an explicit page id", () => {
    expect(createPageModel({ id: "notes.page", path: "notes" })).toMatchObject({
      kind: "page",
      id: "notes.page",
      path: "notes",
    });
  });

  it("derives a flow id from phase and component", () => {
    expect(
      createFlowModel({ phase: "boot-after", component: "Warmup" })
    ).toEqual({
      kind: "flow",
      id: "boot-after:Warmup",
      phase: "boot-after",
      component: "Warmup",
    });
    expect(createFlowModel({ phase: "shutdown" })).toMatchObject({
      kind: "flow",
      id: "shutdown:step",
    });
  });

  it("derives a theme id from the name", () => {
    expect(
      createThemeModel({ name: "dark", stylesheets: ["./dark.css"] })
    ).toEqual({
      kind: "theme",
      id: "dark",
      name: "dark",
      stylesheets: ["./dark.css"],
    });
  });

  it("derives a locale id from the namespace", () => {
    expect(
      createLocaleModel({ namespace: "notes", files: ["./en.json"] })
    ).toEqual({
      kind: "locale",
      id: "notes",
      namespace: "notes",
      files: ["./en.json"],
    });
  });
});
