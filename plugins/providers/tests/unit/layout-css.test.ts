import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { providersCardTheme } from "../../src/ui/layout/theme";

const STYLESHEET = join(__dirname, "../../../../src/frontend/src/tailwind.css");

// Tailwind registers Node module hooks, which Jest refuses: it compiles in a process of its own.
const COMPILE = `
const { readFileSync } = require("node:fs");
const file = process.argv[1];
require("postcss")([require("@tailwindcss/postcss")()])
  .process(readFileSync(file, "utf8"), { from: file })
  .then(({ css }) => process.stdout.write(css));
`;

/** A class as a CSS selector writes it. */
const selector = (name: string): string => `.${name.replace(/[^a-zA-Z0-9_-]/g, "\\$&")}`;

describe("the stylesheet of the application", () => {
  it("has a rule for every class that places the providers list beside the form", () => {
    const css = execFileSync(process.execPath, ["-e", COMPILE, STYLESHEET], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const names = `${providersCardTheme.container} ${providersCardTheme.card}`.split(" ");
    // The layout component declares the columns, and nothing here sizes its own width classes.
    expect(css).not.toContain("dcf-width-1-4");
    // `@container` alone is a property, not a rule of its own name.
    expect(css).toContain("container-type: inline-size");
    for (const name of names.filter((entry) => entry !== "@container")) {
      expect({ name, found: css.includes(selector(name)) }).toEqual({ name, found: true });
    }
  }, 60_000);
});
