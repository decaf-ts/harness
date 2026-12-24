/**
 * The contract of a settings layout (skill `harness-settings`): in a class of `plugins/<id>/src/ui/layout/` that
 * extends `HarnessLayoutModel`, and in every model it draws, a drawn property is named after a position. The
 * arrangement is declared in the model, so the folder holds no theme and no style sheet. In a class that reaches
 * `HarnessLayoutModel` a position is declared with `@uislot`; an inner class may use `@uielement` and `@uichild` too.
 * No class writes `"main"` over another name. The structure of the plugin is in `plugin-structure.test.ts`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import * as ts from "typescript";

const ROOT = resolve(__dirname, "../../..");
const BASE = "HarnessLayoutModel";
const DRAWN = ["uislot", "uichild", "uielement"];
/** Decorators of a form or a stored row: its properties are fields, not positions. */
const FORM = ["uimodel", "table"];

const calls = (node: ts.HasDecorators): ts.CallExpression[] =>
  (ts.getDecorators(node) ?? []).map(({ expression }) => expression).filter(ts.isCallExpression);
const nameOf = (call: ts.CallExpression): string => call.expression.getText();

function classesOf(sources: readonly string[]): Map<string, ts.ClassDeclaration> {
  const found = new Map<string, ts.ClassDeclaration>();
  for (const text of sources) {
    const visit = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) && node.name) found.set(node.name.text, node);
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile("layout.ts", text, ts.ScriptTarget.Latest, true));
  }
  return found;
}

const propertiesOf = (node: ts.ClassDeclaration): ts.PropertyDeclaration[] => node.members.filter(ts.isPropertyDeclaration);

const parentOf = (node: ts.ClassDeclaration): string | undefined =>
  node.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText();

/**
 * The layouts of the sources, `Class.property` for every drawn property that is not a position, and for every
 * position written in the old form.
 */
function check(
  sources: readonly string[],
  positions: readonly string[]
): { layouts: string[]; invented: string[]; old: string[] } {
  const classes = classesOf(sources);
  const isLayout = (name?: string): boolean => {
    const parent = name && classes.has(name) ? parentOf(classes.get(name)!) : undefined;
    return parent === BASE || (!!parent && isLayout(parent));
  };
  const layouts = [...classes.keys()].filter(isLayout);
  const invented: string[] = [];
  const old: string[] = [];
  // Grows while it is read: every model a layout draws, however deep.
  const queue = new Set(layouts);
  for (const name of queue) {
    const node = classes.get(name);
    if (!node || calls(node).some((call) => FORM.includes(nameOf(call)))) continue;
    for (const property of propertiesOf(node)) {
      const drawn = calls(property).filter((call) => DRAWN.includes(nameOf(call)));
      if (drawn.length && !positions.includes(property.name.getText())) invented.push(`${name}.${property.name.getText()}`);
      for (const call of drawn) {
        const decorator = nameOf(call);
        const [first, second] = call.arguments;
        const overName = !!second && ts.isStringLiteral(second) && second.text === "main" && property.name.getText() !== "main";
        if (decorator === "uislot" ? overName : layouts.includes(name)) old.push(`${name}.${property.name.getText()}`);
        const child = decorator === "uielement" ? undefined : first?.getText().replace(/\.name$/, "");
        if (child && classes.has(child)) queue.add(child);
      }
    }
  }
  return { layouts, invented, old };
}

const contract = classesOf([readFileSync(join(ROOT, "src/ui/slots/layout-model.ts"), "utf8")]).get(BASE)!;
const POSITIONS = propertiesOf(contract).map(({ name }) => name.getText());

// The CLIs are a second entry of the providers plugin, with a screen of their own.
const folders = readdirSync(join(ROOT, "plugins"))
  .flatMap((id) => [join("plugins", id, "src/ui/layout"), join("plugins", id, "src/cli/ui/layout")])
  .filter((folder) => existsSync(join(ROOT, folder)));
const filesOf = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }).map((file) => join(folder, file));

describe("the contract of a settings layout", () => {
  it("has the six positions, and there are layouts to check", () => {
    expect(POSITIONS).toEqual(["top", "left", "main", "right", "bottom", "footer"]);
    expect(folders.length).toBeGreaterThan(0);
  });

  it.each(folders)("%s names every drawn property after a position, in the current form", (folder) => {
    const sources = filesOf(folder)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
      .map((file) => readFileSync(join(ROOT, file), "utf8"));
    const { layouts, invented, old } = check(sources, POSITIONS);
    expect(layouts.length).toBeGreaterThan(0);
    expect(invented).toEqual([]);
    expect(old).toEqual([]);
  });

  it.each(folders)("%s has no theme and no style sheet", (folder) => {
    expect(filesOf(folder).filter((file) => basename(file) === "theme.ts" || /\.s?css$/.test(file))).toEqual([]);
  });

  it("finds an invented name in the layout and in a model it draws, not in a form", () => {
    const layout = `
      @uilayout("ngx-decaf-section", 1) @model()
      export class PageModel extends HarnessLayoutModel {
        static readonly ownCard = true;
        @uichild(HeadingModel.name, "ngx-decaf-section") override top!: string;
        @uislot(ListComponent, "main") list!: string;
        @uislot(ListComponent, "main") left!: string;
        @uislot(FooterModel) footer!: string;
        @uielement("ngx-decaf-button") right!: string;
        @uichild(FormModel.name, "ngx-decaf-crud-form") override main!: string;
      }
      @uimodel("ngx-decaf-crud-form") export class FormModel extends Model { @uielement("ngx-decaf-crud-field") url!: string; }
      export class FooterModel extends Model { @uielement("ngx-decaf-button") status!: string; }
      export class UnusedModel extends Model { @uielement("ngx-decaf-button") free!: string; }`;
    const heading = `
      export class HeadingModel extends Model {
        @uielement("ngx-decaf-card-title", {}) title!: string;
        @uielement("ngx-decaf-button", {}) right!: string;
        @uichild(FooterModel.name, "ngx-decaf-section") left!: string;
        @uislot(ListComponent, "main") bottom!: string;
      }`;
    expect(check([layout, heading], POSITIONS)).toEqual({
      layouts: ["PageModel"],
      invented: ["PageModel.list", "HeadingModel.title", "FooterModel.status"],
      old: ["PageModel.top", "PageModel.list", "PageModel.left", "PageModel.right", "PageModel.main", "HeadingModel.bottom"],
    });
  });
});
