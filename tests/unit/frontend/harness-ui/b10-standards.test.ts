import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const BASE_COMMIT = "11ac144";

const B10_FOLDERS = [
  "src/ui/gen-ui/components/genui-gantt",
  "plugins/gen-ui/src/ui/components/map",
  "plugins/gen-ui/src/ui/components/schedule",
  "plugins/gen-ui/src/ui/components/social-post",
];

/** Where a folder that moved into the plugin was at {@link BASE_COMMIT}. */
const atBase = (folder: string): string =>
  folder.replace(/^plugins\/gen-ui\/src\/ui\/components\//, "src/ui/gen-ui/components/genui-");

const BEM_RE = /(?<![\w-])[A-Za-z][\w-]*(?:__|--)[\w-]+/;
const STATE_RE = /(?<![\w-])(?:is|has)-[\w-]+/;
const PREFIX_RE = /(?<![\w-])(?:ct|pe|dsw|dsl|dcfh)-[\w-]+/;
const NATIVE_RE = /<(button|input|textarea|select|label|option|table|img|fieldset|legend)\b/;
const GENUI_HOOK_RE = /(?<![\w-])genui-[\w-]+/;
const B10_STALE_SELECTOR_RE =
  /\.genui-(?:gantt|map|schedule|social)(?:__|--|[\s'"`.,#:>)+]|$)/;

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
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

function scopedFiles(): string[] {
  return B10_FOLDERS.flatMap((folder) => walk(folder));
}

function codeFiles(): string[] {
  return scopedFiles().filter((file) => /\.(ts|html|scss)$/.test(file) && !file.endsWith(".spec.ts"));
}

function themeOf(folder: string): string {
  return read(`${folder}/theme.ts`);
}

describe("batch B10 standards and native elements", () => {
  it("keeps a theme.ts in every B10 component folder", () => {
    for (const folder of B10_FOLDERS) {
      expect(existsSync(path.join(ROOT, `${folder}/theme.ts`))).toBe(true);
    }
  });

  it("uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B10 component/page", () => {
    const components = scopedFiles().filter(
      (file) => /\.(component|page)\.ts$/.test(file) && !file.endsWith(".spec.ts")
    );
    expect(components.length).toBe(4);
    for (const file of components) {
      const source = read(file);
      expect(source).toContain("@Dynamic()");
      expect(source).toMatch(/selector:\s*['"]ngx-decaf-/);
      expect(source).toMatch(/templateUrl:\s*['"]/);
      expect(source).toMatch(/styleUrl:\s*['"]/);
      expect(source).not.toMatch(/\btemplate\s*:/);
      expect(source).not.toMatch(/\bstyles\s*:/);
      const templateUrl = /templateUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      const styleUrl = /styleUrl:\s*['"]([^'"]+)['"]/.exec(source)?.[1];
      expect(templateUrl).toBeTruthy();
      expect(styleUrl).toBeTruthy();
      expect(existsSync(path.join(ROOT, path.dirname(file), templateUrl!))).toBe(true);
      expect(existsSync(path.join(ROOT, path.dirname(file), styleUrl!))).toBe(true);
    }
  });

  it("has zero BEM, state, legacy-prefix hooks, inline styles or native elements in B10 files", () => {
    for (const file of codeFiles()) {
      const source = read(file);
      expect({ file, bem: BEM_RE.test(source) }).toEqual({ file, bem: false });
      expect({ file, state: STATE_RE.test(source) }).toEqual({ file, state: false });
      expect({ file, prefix: PREFIX_RE.test(source) }).toEqual({ file, prefix: false });
      if (file.endsWith(".html")) {
        expect(source).not.toMatch(/(^|[^A-Za-z0-9_-])style\s*=/);
        expect(source).not.toContain("[style.");
        expect({ file, native: NATIVE_RE.test(source) }).toEqual({ file, native: false });
        for (const match of source.matchAll(/\bclass="([^"]*)"/g)) {
          expect({ file, classes: match[1], legacy: GENUI_HOOK_RE.test(match[1]) }).toEqual({
            file,
            classes: match[1],
            legacy: false,
          });
        }
      }
      if (file.endsWith(".scss")) {
        expect(source).not.toContain("genui-palette");
        expect(source).not.toMatch(/\.genui-/);
        // The Gantt, still outside the plugin, holds the dark palette it reads; only that block has literals.
        const rest = file.includes("genui-gantt") ? source.replace(/:host-context\(\.dcf-palette-dark\) \{[^}]*\}/, "") : source;
        const hexes = (rest.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).map((hex) => hex.toLowerCase());
        expect(hexes.filter((hex) => !["#fff", "#ffffff", "#000", "#000000"].includes(hex))).toEqual([]);
      }
    }
  });

  it("keeps every base 11ac144 data-testid hook (count never decreases per folder)", () => {
    for (const folder of B10_FOLDERS) {
      const baseFiles = git(["ls-tree", "-r", "--name-only", BASE_COMMIT, "--", atBase(folder)])
        .split("\n")
        .filter((file) => file && /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"));
      const baseCount = baseFiles.reduce((total, file) => {
        return total + (git(["show", `${BASE_COMMIT}:${file}`]).match(/data-testid/g)?.length ?? 0);
      }, 0);
      const currentFiles = walk(folder).filter(
        (file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts")
      );
      const currentCount = currentFiles.reduce((total, file) => {
        return total + (read(file).match(/data-testid/g)?.length ?? 0);
      }, 0);
      expect(currentCount).toBeGreaterThanOrEqual(baseCount);
    }
  });

  it("derives no fixed control ids in B10 templates or components", () => {
    for (const folder of B10_FOLDERS) {
      for (const file of walk(folder).filter(
        (candidate) => /\.(component|page)\.ts$/.test(candidate) && !candidate.endsWith(".spec.ts")
      )) {
        const source = read(file);
        expect(source).not.toMatch(/\bid="dcf-/);
        expect(source).not.toMatch(/controlId="dcf-/);
      }
      for (const file of walk(folder).filter((candidate) => candidate.endsWith(".html"))) {
        const source = read(file);
        expect(source).not.toMatch(/\bid="(?:dcf-|eval-|prompt-|harness-)/);
        expect(source).not.toMatch(/\bfor="(?:dcf-|eval-|prompt-|harness-)/);
      }
    }
  });

  it("keeps at most one aria-live attribute per element in B10 templates", () => {
    for (const file of scopedFiles().filter((candidate) => candidate.endsWith(".html"))) {
      const source = read(file);
      for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
        const live = tag.match(/\baria-live\s*=/g) ?? [];
        expect({ file, tag, duplicateLive: live.length > 1 }).toEqual({
          file,
          tag,
          duplicateLive: false,
        });
      }
    }
  });

  it("keeps the gantt grid rows, bar body layout and container hooks bound", () => {
    const theme = themeOf("src/ui/gen-ui/components/genui-gantt");
    const html = read("src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html");
    const scss = read("src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss");
    expect(theme).toMatch(/grid-cols-\[var\(--gantt-left-col\)_minmax\(0,1fr\)\]/);
    expect(theme).toMatch(/barBody:[\s\S]*?BAR_BODY_BASE|barBody:\s*'[^']*\bflex\b[^']*\bh-full\b[^']*\bw-full\b/);
    expect(theme).toMatch(/taskCell:\s*`dcf-genui-gantt-cell/);
    expect(theme).toMatch(/bar:\s*'dcf-genui-gantt-bar group [^']*'/);
    expect(html).toMatch(/\[class\]="barBodyClass\(task\)" data-slot="gantt-bar-body"/);
    expect(html).toMatch(/\[class\]="task\.inGroup \? theme\.taskCellChild : theme\.taskCell"/);
    expect(html).toMatch(/data-genui-gantt-task \[attr\.data-child\]/);
    expect(html).toMatch(/\[class\]="groupClass\(row\.group, first\)"/);
    expect(scss).toContain("@container gantt-cell (max-width: 10.5rem)");
    expect(scss).toContain("@container gantt-bar (min-width: 3.125rem)");
  });

  it("keeps the gantt group toggle full-width and the bar/milestone focus-visible styling reachable", () => {
    const theme = themeOf("src/ui/gen-ui/components/genui-gantt");
    const html = read("src/ui/gen-ui/components/genui-gantt/genui-gantt.component.html");
    const source = read("src/ui/gen-ui/components/genui-gantt/genui-gantt.component.ts");
    const toggleTag =
      /<ngx-decaf-button[\s\S]*?data-genui-gantt-group-toggle[\s\S]*?<\/ngx-decaf-button>/.exec(html)?.[0] ?? "";
    expect(toggleTag).toMatch(/\bclass="[^"]*\bw-full\b[^"]*"/);
    expect(toggleTag).toMatch(/\[className\]="theme\.groupToggle"/);
    expect(toggleTag).toMatch(/\[&>div\]:w-full/);
    expect(theme).toMatch(/groupToggle:[\s\S]*?'[^']*\bw-full\b[^']*'/);
    for (const slot of ["bar", "milestone"]) {
      const entry = new RegExp(`${slot}:\\s*'[^']*'`).exec(theme)?.[0] ?? "";
      expect({ slot, group: /\bgroup\b/.test(entry) }).toEqual({ slot, group: true });
      expect({ slot, outline: /\bfocus-visible:outline-2\b/.test(entry) }).toEqual({ slot, outline: true });
      expect({ slot, offset: /\bfocus-visible:outline-offset-2\b/.test(entry) }).toEqual({ slot, offset: true });
      expect({ slot, light: /\bfocus-visible:outline-primary-500\b/.test(entry) }).toEqual({ slot, light: true });
      expect({ slot, dark: /\bdark:focus-visible:outline-primary-400\b/.test(entry) }).toEqual({ slot, dark: true });
    }
    expect(theme).toMatch(/group-focus-visible:brightness-110/);
    expect(theme).toMatch(/group-focus-visible:scale-\[1\.15\]/);
    expect(theme).toMatch(/barBodyPartial:\s*'[^']*group-hover:brightness-100![^']*group-focus-visible:brightness-100![^']*'/);
    expect(source).toMatch(/partialProgress\(event\)\s*\?\s*`\s*\$\{this\.theme\.barBodyPartial\}`/);
  });

  it("keeps the gantt tone inks AA-safe and the model colour scoped to --event-color", () => {
    const theme = themeOf("src/ui/gen-ui/components/genui-gantt");
    expect(theme).toMatch(/barBodyTones:[\s\S]*?accent:[\s\S]*?text-white[\s\S]*?dark:text-gray-950/);
    expect(theme).toMatch(/group-data-\[partial-progress\]:text-gray-900/);
    expect(theme).toMatch(/dark:group-data-\[partial-progress\]:text-white/);
    expect(theme).toMatch(/dayLabel:[\s\S]*?text-gray-600[\s\S]*?dark:text-gray-300/);
    expect(theme).toMatch(/dayLabelWeekend:[\s\S]*?text-gray-500[\s\S]*?dark:text-gray-400/);
    expect(theme).toMatch(/summaryNow:\s*'[^']*text-secondary-light-700[^']*dark:text-secondary-light-300/);
    expect(theme).toMatch(/barBodyCustom:[\s\S]*?text-\[color:var\(--bar-ink,var\(--dcf-color-contrast-white\)\)\]/);
    expect(theme).not.toMatch(/opacity-\d+.*text-gray|text-gray[^']*opacity-/);
  });

  it("keeps the schedule view slots, event content layout and container hooks bound", () => {
    const theme = themeOf("plugins/gen-ui/src/ui/components/schedule");
    const html = read("plugins/gen-ui/src/ui/components/schedule/schedule.component.html");
    const scss = read("plugins/gen-ui/src/ui/components/schedule/schedule.component.scss");
    expect(theme).toMatch(/rowTimeline:\s*'grid min-w-0 grid-cols-\[clamp\(5\.5rem,14%,9rem\)_minmax\(0,1fr\)\]'/);
    expect(theme).toMatch(/eventContent:\s*'dcf-genui-schedule-content absolute[^']*grid[^']*'/);
    expect(theme).toMatch(/eventTimeOnly:\s*'dcf-genui-schedule-time dcf-genui-schedule-time-only [^']*'/);
    expect(theme).toMatch(/tones:\s*\{[\s\S]*?accent:\s*'border-s-secondary-light-500 bg-secondary-light-500\/10[\s\S]*?dark:border-s-secondary-light-400 dark:bg-secondary-light-400\/10/);
    expect(html).toMatch(/\[className\]="eventClass\(entry\)"/);
    expect(html).toMatch(/\[class\]="tickClass\(\$index, axis\(\)\.ticks\.length\)"/);
    expect(html).toMatch(/\[ariaLabel\]="eventName\(entry, row\)"/);
    expect(html).toContain("theme.eventContent");
    expect(html).toContain("theme.eventTimeOnly");
    expect(scss).toContain("container: genui-schedule-event / size");
    expect(scss).toMatch(/@container genui-schedule-event \(max-height: 35px\)\s*\{\s*\.dcf-genui-schedule-time:not\(\.dcf-genui-schedule-time-only\)\s*\{\s*display: none;/);
    expect(scss).toMatch(/@container genui-schedule-event \(max-width: 6rem\)\s*\{\s*\.dcf-genui-schedule-hint,\s*\.dcf-genui-schedule-time\s*\{\s*display: none;/);
  });

  it("keeps the map list option slots and the social state ink pairs AA-safe", () => {
    const mapTheme = themeOf("plugins/gen-ui/src/ui/components/map");
    const mapHtml = read("plugins/gen-ui/src/ui/components/map/map.component.html");
    expect(mapTheme).toMatch(/list:\s*'m-0 mt-2 flex list-none flex-wrap items-start gap-2 p-0'/);
    expect(mapTheme).toMatch(/item:\s*`\$\{ITEM_BASE\}[^`]*hover:bg-gray-50/);
    expect(mapTheme).toMatch(/itemSelected:\s*`\$\{ITEM_BASE\}[^`]*border-secondary-light-500[^`]*`/);
    expect(mapHtml).toMatch(/<ngx-decaf-button[\s\S]*?\[className\]="selected\(\) === point\.id \? theme\.itemSelected : theme\.item"/);
    expect(mapHtml).toMatch(/\[ariaPressed\]="selected\(\) === point\.id"/);

    const socialTheme = themeOf("plugins/gen-ui/src/ui/components/social-post");
    const socialHtml = read("plugins/gen-ui/src/ui/components/social-post/social-post.component.html");
    expect(socialTheme).toMatch(/counterNear:[^,]*text-warning-700 dark:text-warning-400/);
    expect(socialTheme).toMatch(/counterError:[^,]*text-error-700 dark:text-error-400/);
    expect(socialTheme).toMatch(/counterFillNear:[^,]*stroke-warning-700 dark:stroke-warning-400/);
    expect(socialTheme).toMatch(/counterFillError:[^,]*stroke-error-700 dark:stroke-error-400/);
    expect(socialTheme).toMatch(/foldNote:[\s\S]*?data-\[level=over\]:text-error-700/);
    expect(socialTheme).toMatch(/foldNote:[\s\S]*?data-\[level=over\]:dark:text-error-400/);
    expect(socialTheme).toMatch(/avatar:[^,]*rounded-full\b/);
    expect(socialTheme).toMatch(/media:[\s\S]*?data-\[count=3\]:grid-rows-2/);
    expect(socialHtml).toMatch(/\[class\]="counterClass\(post\.text, xLimit\(\)\)"/);
    expect(socialHtml).toMatch(/data-avatar="image"[\s\S]*?<ngx-decaf-image/);
    expect(socialHtml).toContain("theme.mediaImage");
    const mediaImages = (socialHtml.match(/<ngx-decaf-image[\s\S]*?\/>/g) ?? []).filter((tag) =>
      tag.includes("theme.mediaImage")
    );
    expect(mediaImages).toHaveLength(2);
    for (const tag of mediaImages) {
      expect(tag).toContain(`[theme]="{ imageBase: '' }"`);
      expect(tag).not.toContain("rounded-full!");
    }
  });

  it("points the map stylesheet helpers at the existing src/ui tree", () => {
    const mapSpec = read("plugins/gen-ui/src/ui/components/map/map.component.spec.ts");
    expect(mapSpec).toContain("plugins/gen-ui/src/ui/components/map/map.component.scss");
    expect(mapSpec).toContain("plugins/gen-ui/src/ui/components/map/theme.ts");
    expect(mapSpec).not.toMatch(/['"]src\/gen-ui\//);
    expect(existsSync(path.join(ROOT, "plugins/gen-ui/src/ui/components/map/map.component.scss"))).toBe(true);
    expect(existsSync(path.join(ROOT, "plugins/gen-ui/src/ui/components/map/theme.ts"))).toBe(true);
  });

  it("keeps tests free of the removed B10 class hooks", () => {
    const self = "tests/unit/frontend/harness-ui/b10-standards.test.ts";
    const files = [
      ...walk("tests/e2e").filter((file) => file.endsWith(".ts")),
      ...walk("tests/unit").filter((file) => file.endsWith(".ts") && file !== self),
      ...walk("src/ui").filter(
        (file) =>
          file.endsWith(".spec.ts") &&
          !B10_FOLDERS.some((folder) => file.startsWith(`${folder}/`))
      ),
    ];
    for (const file of files) {
      expect({ file, stale: B10_STALE_SELECTOR_RE.exec(read(file))?.[0] ?? null }).toEqual({
        file,
        stale: null,
      });
    }
  });
});
