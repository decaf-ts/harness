import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const FILES_DIR = "src/ui/files";
const COMPONENTS = ["at-file-composer", "at-file-dock", "at-file-picker", "at-file-settings"] as const;
const E2E_SPECS = [
  "tests/e2e/at-file-composer.e2e.ts",
  "tests/e2e/p9v-ui-live-chat.e2e.ts",
  "tests/e2e/phase2-plugin-matrix.e2e.ts",
  "tests/e2e/saa-4622-first-open-flow.e2e.ts",
] as const;

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function walk(rel: string, out: string[] = []): string[] {
  const full = path.join(ROOT, rel);
  if (!existsSync(full)) return out;
  for (const name of readdirSync(full)) {
    const childRel = `${rel}/${name}`;
    const stat = statSync(path.join(ROOT, childRel));
    if (stat.isDirectory()) walk(childRel, out);
    else out.push(childRel);
  }
  return out;
}

describe("moved at-file components", () => {
  it("C5 at-file components take the fallback pipe from the library and none use the library agent entry", () => {
    for (const name of COMPONENTS) {
      const source = read(`${FILES_DIR}/components/${name}/${name}.component.ts`);
      expect({
        name,
        importsPipe: /import\s*\{[^}]*\bAgentTranslateFallbackPipe\b[^}]*\}\s*from\s*['"]@decaf-ts\/for-angular['"]/s.test(
          source
        ),
        libraryAgent: source.includes("@decaf-ts/for-angular/agent"),
      }).toEqual({ name, importsPipe: true, libraryAgent: false });
    }
    const composer = read(
      `${FILES_DIR}/components/at-file-composer/at-file-composer.component.ts`
    );
    expect(
      /import\s*\{[^}]*\bDcfHarnessChatComposerComponent\b[^}]*\}\s*from\s*['"]@decaf-ts\/harness-chat\/ui['"]/s.test(
        composer
      )
    ).toBe(true);

    const files = walk(FILES_DIR).filter((file) => /\.(ts|html)$/.test(file));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect({ file, libraryAgent: read(file).includes("@decaf-ts/for-angular/agent") }).toEqual({
        file,
        libraryAgent: false,
      });
    }
  });

  it("C6 at-file composer binds the chat plugin composer outputs and keeps its public outputs", () => {
    const template = read(
      `${FILES_DIR}/components/at-file-composer/at-file-composer.component.html`
    );
    const component = read(
      `${FILES_DIR}/components/at-file-composer/at-file-composer.component.ts`
    );

    for (const binding of [
      "(send)=",
      "(stop)=",
      "(valueChange)=",
      "(slashQuery)=",
      "(atQuery)=",
      "(atNavigate)=",
      "(atPick)=",
      "(atDismiss)=",
    ]) {
      expect({ binding, present: template.includes(binding) }).toEqual({
        binding,
        present: true,
      });
    }
    for (const name of [
      "send",
      "stop",
      "valueChange",
      "slashQuery",
      "atQuery",
      "atNavigate",
      "atPick",
      "atDismiss",
    ]) {
      expect({
        oldBinding: `(${name}Event)=`,
        present: template.includes(`(${name}Event)=`),
      }).toEqual({ oldBinding: `(${name}Event)=`, present: false });
    }
    for (const input of ["[enabled]=", "[indexed]=", "[files]="]) {
      expect({ input, present: template.includes(input) }).toEqual({
        input,
        present: true,
      });
    }

    expect({
      send: template.includes('(send)="sendEvent.emit($event)"'),
      stop: template.includes('(stop)="stopEvent.emit()"'),
      slash: template.includes('(slashQuery)="slashQueryEvent.emit($event)"'),
      atQuery: template.includes('(atQuery)="onAtQuery($event)"'),
      atNavigate: template.includes('(atNavigate)="onNavigate($event)"'),
      atPick: template.includes('(atPick)="onPick()"'),
      atDismiss: template.includes('(atDismiss)="onDismiss()"'),
    }).toEqual({
      send: true,
      stop: true,
      slash: true,
      atQuery: true,
      atNavigate: true,
      atPick: true,
      atDismiss: true,
    });

    expect({
      sendEvent: component.includes("readonly sendEvent = output<string>();"),
      stopEvent: component.includes("readonly stopEvent = output<void>();"),
      slashQueryEvent: component.includes("readonly slashQueryEvent = output<string | null>();"),
      openPathEvent: component.includes("readonly openPathEvent = output<string>();"),
    }).toEqual({
      sendEvent: true,
      stopEvent: true,
      slashQueryEvent: true,
      openPathEvent: true,
    });
  });

  it("C7 at-file component specs keep the moved component paths", () => {
    for (const name of COMPONENTS) {
      const componentPath = `${FILES_DIR}/components/${name}/${name}.component.ts`;
      const specPath = `${FILES_DIR}/components/${name}/${name}.component.spec.ts`;
      expect({ name, component: existsSync(path.join(ROOT, componentPath)) }).toEqual({
        name,
        component: true,
      });
      expect({ name, spec: existsSync(path.join(ROOT, specPath)) }).toEqual({
        name,
        spec: true,
      });
      const spec = read(specPath);
      expect({
        name,
        importsComponent: spec.includes(`from './${name}.component'`),
        libraryAgent: spec.includes("@decaf-ts/for-angular/agent"),
      }).toEqual({ name, importsComponent: true, libraryAgent: false });
    }
  });

  it("C8 e2e specs target the current workspace chat composer and picker selectors", () => {
    const legacy =
      /(\.at-file-composer|ngx-decaf-at-file-composer|\.at-file-picker__row|\.at-file-dock)\b/;
    for (const file of E2E_SPECS) {
      const source = read(file);
      expect({ file, legacy: legacy.test(source) }).toEqual({ file, legacy: false });
      expect({
        file,
        composer: source.includes("[data-testid='chat-composer-input']"),
        picker: source.includes("[data-testid='harness-at-file-picker']"),
      }).toEqual({ file, composer: true, picker: true });
    }
  });
});
