/**
 * @module tests/unit/plugins/open-in-app/discovery-linux.test
 * @description Linux desktop-entry machine discovery proofs (C3).
 */
import {
  discoverApps,
  resolveDiscoveryProbes,
} from "../../../../plugins/open-in-app/src/backend/discovery.js";
import { OPEN_IN_APP_ID_PATTERN } from "../../../../plugins/open-in-app/src/shared/contracts.js";
import { MemoryFs, desktopEntry } from "./support.js";
import { describe, test, expect } from "vitest";

const HOME = "/home/tester";
const ENV = {
  XDG_DATA_HOME: `${HOME}/.local/share`,
  XDG_CONFIG_HOME: `${HOME}/.config`,
  XDG_DATA_DIRS: "/usr/local/share:/usr/share",
  PATH: "/usr/bin:/bin",
};

const EDITORS: Array<[string, string]> = [
  ["Visual Studio Code", "TextEditor;Development;IDE;"],
  ["Visual Studio Code Insiders", "TextEditor;Development;IDE;"],
  ["VSCodium", "TextEditor;Development;IDE;"],
  ["Cursor", "TextEditor;Development;IDE;"],
  ["Windsurf", "TextEditor;Development;IDE;"],
  ["Zed", "TextEditor;Development;IDE;"],
  ["Sublime Text", "TextEditor;Development;IDE;"],
  ["Trae", "TextEditor;Development;IDE;"],
  ["Kiro", "TextEditor;Development;IDE;"],
  ["Positron", "TextEditor;Development;IDE;"],
  ["Neovim", "TextEditor;Development;IDE;"],
  ["IntelliJ IDEA", "Development;IDE;"],
  ["WebStorm", "Development;IDE;"],
  ["PhpStorm", "Development;IDE;"],
  ["PyCharm", "Development;IDE;"],
  ["GoLand", "Development;IDE;"],
  ["RubyMine", "Development;IDE;"],
  ["CLion", "Development;IDE;"],
  ["Rider", "Development;IDE;"],
  ["Android Studio", "Development;IDE;"],
  ["Fleet", "Development;IDE;"],
  ["Antigravity IDE", "Development;IDE;"],
];

const TERMINALS: Array<[string, string]> = [
  ["GNOME Terminal", "GNOME;GTK;System;TerminalEmulator;"],
  ["Konsole", "Qt;KDE;System;TerminalEmulator;"],
  ["Ghostty", "System;TerminalEmulator;"],
  ["kitty", "System;TerminalEmulator;"],
  ["Alacritty", "System;TerminalEmulator;"],
  ["WezTerm", "System;TerminalEmulator;"],
  ["Xfce Terminal", "XFCE;GTK;System;TerminalEmulator;"],
];

function fixtureFs(): MemoryFs {
  const fs = new MemoryFs();
  const add = (
    dir: string,
    file: string,
    name: string,
    categories: string,
    extra: Partial<Parameters<typeof desktopEntry>[0]> = {}
  ): void => {
    fs.addFile(
      `${dir}/${file}`,
      desktopEntry({
        name,
        categories,
        exec: `${file.replace(/\.desktop$/, "")} %f`,
        icon: `${file.replace(/\.desktop$/, "")}-icon`,
        ...extra,
      })
    );
  };
  const system = "/usr/share/applications";
  const user = `${HOME}/.local/share/applications`;
  for (const [index, [name, categories]] of EDITORS.entries()) {
    if (name === "Visual Studio Code") continue;
    if (name === "Windsurf") {
      add("/var/lib/snapd/desktop/applications", "windsurf_windsurf.desktop", name, categories);
      continue;
    }
    if (name === "Zed") {
      add("/var/lib/flatpak/exports/share/applications", "zed.desktop", name, categories);
      continue;
    }
    if (name === "IntelliJ IDEA") {
      add(
        `${HOME}/.local/share/JetBrains/Toolbox/apps/idea/channel/bin`,
        "jetbrains-idea.desktop",
        name,
        categories
      );
      continue;
    }
    add(system, `product-${index}.desktop`, name, categories);
  }
  // User entry wins over a system duplicate of the same desktop-file id.
  add(system, "code.desktop", "System Code", "TextEditor;Development;IDE;");
  add(user, "code.desktop", "Visual Studio Code", "TextEditor;Development;IDE;", {
    icon: "code-icon",
    tryExec: "code",
  });
  add(system, "user-duplicate.desktop", "System Duplicate", "TextEditor;Development;IDE;");
  add(user, "user-duplicate.desktop", "User Duplicate Editor", "TextEditor;Development;IDE;");
  for (const [index, [name, categories]] of TERMINALS.entries()) {
    add(system, `term-${index}.desktop`, name, categories);
  }
  add(system, "acme-editor.desktop", "Acme Editor", "Development;IDE;");
  add(system, "plain-text.desktop", "Plain Text Editor", "Utility;TextEditor;");
  add(system, "dev-tool.desktop", "Development Tool", "Development;");
  // Same program twice (kept once), and two flatpaks behind one `flatpak` binary.
  const twin = (file: string, name: string, exec: string): void =>
    add(system, file, name, "Development;IDE;", { exec });
  twin("twin.desktop", "Twin", "env BAMF=1 /snap/bin/twin %F");
  twin("twin-agents.desktop", "Twin - Agents", "twin --agents");
  twin("twin-ide.desktop", "Twin IDE", "/snap/bin/twin-ide %F");
  twin("flat-a.desktop", "Flat A", "/usr/bin/flatpak run --branch=stable org.example.A %U");
  twin("flat-b.desktop", "Flat B", "/usr/bin/flatpak run --branch=stable org.example.B %U");
  // Skipped entries.
  add(system, "hidden-editor.desktop", "Hidden Editor", "Development;IDE;", { hidden: true });
  add(system, "nodisplay-editor.desktop", "NoDisplay Editor", "Development;IDE;", {
    noDisplay: true,
  });
  add(system, "unresolved-editor.desktop", "Unresolved Editor", "Development;IDE;", {
    tryExec: "ghost-missing",
  });
  // File managers: one via mimeapps default, one via FileManager category.
  add(system, "org.gnome.nautilus.desktop", "Files", "GNOME;GTK;Utility;");
  add(system, "dolphin.desktop", "Dolphin", "Qt;KDE;System;FileTools;FileManager;");
  fs.addFile(
    `${HOME}/.local/share/applications/mimeapps.list`,
    "[Default Applications]\ninode/directory=org.gnome.nautilus.desktop;\n"
  );
  // Own icons.
  fs.addFile("/usr/share/pixmaps/code-icon.png", new Uint8Array([1, 2, 3, 4]));
  fs.addFile(
    "/usr/share/icons/hicolor/48x48/apps/zed-icon.png",
    new Uint8Array([5, 6, 7])
  );
  return fs;
}

describe("Linux machine application discovery", () => {
  const fs = fixtureFs();
  const probes = resolveDiscoveryProbes({
    platform: "linux",
    env: ENV,
    homeDir: HOME,
    fs,
    resolveExecutable: async (name) => (name === "code" ? "/usr/bin/code" : null),
  });

  test("C3 Linux discovery lists installed editors and terminals from desktop entries", async () => {
    const apps = await discoverApps({
      platform: "linux",
      env: ENV,
      homeDir: HOME,
      fs,
      resolveExecutable: probes.resolveExecutable,
    });
    const names = apps.map((app) => app.name);

    for (const [name] of EDITORS) {
      expect(names).toContain(name);
    }
    for (const [name] of TERMINALS) {
      expect(names).toContain(name);
    }
    expect(names).toContain("Acme Editor");
    expect(names).toContain("User Duplicate Editor");
    expect(names).not.toContain("Plain Text Editor");
    expect(names).not.toContain("Development Tool");
    expect(names).toEqual(expect.arrayContaining(["Twin", "Twin IDE", "Flat A", "Flat B"]));
    expect(names).not.toContain("Twin - Agents");
    expect(names).not.toContain("System Duplicate");
    expect(names).not.toContain("System Code");
    expect(names).not.toContain("Hidden Editor");
    expect(names).not.toContain("NoDisplay Editor");
    expect(names).not.toContain("Unresolved Editor");

    const byName = new Map(apps.map((app) => [app.name, app]));
    expect(byName.get("Acme Editor")?.kind).toBe("editor");
    expect(byName.get("Visual Studio Code")?.kind).toBe("editor");
    expect(byName.get("Windsurf")?.kind).toBe("editor");
    expect(byName.get("Zed")?.kind).toBe("editor");
    expect(byName.get("IntelliJ IDEA")?.kind).toBe("editor");
    expect(byName.get("GNOME Terminal")?.kind).toBe("terminal");
    expect(byName.get("Ghostty")?.kind).toBe("terminal");
    expect(byName.get("WezTerm")?.kind).toBe("terminal");
    expect(byName.get("Files")?.kind).toBe("file-manager");
    expect(byName.get("Dolphin")?.kind).toBe("file-manager");

    expect(byName.get("Visual Studio Code")?.iconPath).toBe("/usr/share/pixmaps/code-icon.png");
    expect(byName.get("Zed")?.iconPath).toBe(
      "/usr/share/icons/hicolor/48x48/apps/zed-icon.png"
    );
    expect(byName.get("GNOME Terminal")?.iconPath).toBeNull();

    const ids = apps.map((app) => app.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(OPEN_IN_APP_ID_PATTERN.test(id)).toBe(true);

    const order = apps.map((app) =>
      ["file-manager", "terminal", "editor"].indexOf(app.kind)
    );
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const editors = apps.filter((app) => app.kind === "editor").map((app) => app.name);
    expect([...editors].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))).toEqual(
      editors
    );
  });
});
