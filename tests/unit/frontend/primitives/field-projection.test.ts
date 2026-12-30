import "reflect-metadata";
// The published `@decaf-ts/for-angular/primitives` bundle is ESM-only and brings
// its own decaf metadata registry, so the decorators and the projection code
// would use two separate stores. Pin the pure module from the committed fixture
// so it shares the harness's decorator metadata registry.
import {
  Model,
  model,
  type ModelArg,
} from "@decaf-ts/decorator-validation";
import {
  hidden,
  uielement,
  uimodel,
} from "@decaf-ts/ui-decorators";
import {
  projectDecoratedModel,
  resolveDecoratedModelHeading,
} from "../../../fixtures/for-angular/primitives/field-projection";
import { describe, it, expect } from "vitest";

@uimodel("test-surface", { title: "Runtime Panel" })
@model()
class ProjectionFixture extends Model {
  constructor(data?: ModelArg<ProjectionFixture>) {
    super(data);
  }

  @uielement("text", { label: "Identifier", order: 3 })
  id!: string;

  @uielement("text", { label: "Title", order: 1 })
  title!: string;

  @uielement("badge", { label: "State", order: 2 })
  state!: string;

  @hidden()
  @uielement("text", { label: "Secret", order: 0 })
  secret!: string;
}

@uimodel("test-surface")
@model()
class UntitledFixture extends Model {
  constructor(data?: ModelArg<UntitledFixture>) {
    super(data);
  }

  @uielement("text", { label: "Only" })
  only!: string;
}

function instance(): ProjectionFixture {
  return new ProjectionFixture({
    id: "42",
    title: "Welcome",
    state: "active",
    secret: "classified",
  });
}

describe("projectDecoratedModel", () => {
  it("projects exactly the visible decorated fields in decoration order", () => {
    const fields = projectDecoratedModel(instance());

    expect(fields.map((field) => field.name)).toEqual([
      "title",
      "state",
      "id",
    ]);
    expect(fields.map((field) => field.label)).toEqual([
      "Title",
      "State",
      "Identifier",
    ]);
    expect(fields.map((field) => field.kind)).toEqual([
      "text",
      "badge",
      "text",
    ]);
    expect(fields.map((field) => field.value)).toEqual([
      "Welcome",
      "active",
      "42",
    ]);
    expect(fields.map((field) => field.order)).toEqual([1, 2, 3]);
  });

  it("excludes the hidden field from the projection", () => {
    const fields = projectDecoratedModel(instance());

    expect(fields.some((field) => field.name === "secret")).toBe(false);
    expect(fields).toHaveLength(3);
  });

  it("matches Model.uiPropertiesOf and visibility metadata", () => {
    const constructor = ProjectionFixture;
    const declared = Model.uiPropertiesOf(constructor) ?? [];

    expect(declared).toEqual(
      expect.arrayContaining(["id", "title", "state", "secret"]),
    );
    expect(Model.uiIsHidden(constructor, "secret")).toBe(true);
    expect(Model.uiIsHidden(constructor, "title")).toBe(false);

    const expectedOrder = declared
      .filter((property) => !Model.uiIsHidden(constructor, property))
      .map((property) => ({
        name: property,
        order:
          (Model.uiElementOf(constructor, property)?.props?.order as
            | number
            | undefined) ?? 0,
      }))
      .sort((left, right) => left.order - right.order)
      .map((entry) => entry.name);

    const projected = projectDecoratedModel(instance()).map(
      (field) => field.name,
    );
    expect(projected).toEqual(expectedOrder);
    expect(new Set(projected)).toEqual(
      new Set(declared.filter((property) => !Model.uiIsHidden(constructor, property))),
    );
  });

  it("returns an empty projection for an absent model", () => {
    expect(projectDecoratedModel(undefined)).toEqual([]);
  });
});

describe("resolveDecoratedModelHeading", () => {
  it("prefers an explicit override", () => {
    expect(resolveDecoratedModelHeading(instance(), "Override")).toBe(
      "Override",
    );
  });

  it("uses the @uimodel title prop", () => {
    expect(resolveDecoratedModelHeading(instance())).toBe("Runtime Panel");
  });

  it("humanizes the class name when no title is decorated", () => {
    expect(resolveDecoratedModelHeading(new UntitledFixture())).toBe(
      "Untitled Fixture",
    );
  });

  it("returns an empty string for an absent model", () => {
    expect(resolveDecoratedModelHeading(undefined)).toBe("");
  });
});
