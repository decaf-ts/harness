export const PATH_TOKEN = "{path}";
export const DIRECTORY_TOKEN = "{dir}";

export interface OpenInAppLocator {
  readonly bin?: string;
  readonly bundle?: string;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly revealArgs?: readonly string[];
}

export interface OpenInAppApp {
  readonly id: string;
  readonly name: string;
  readonly platforms: Partial<Record<NodeJS.Platform, OpenInAppLocator>>;
}

export const FILE_MANAGER_ID = "file-manager";

export const OPEN_IN_APP_CATALOG: readonly OpenInAppApp[] = [
  {
    id: "vscode",
    name: "Visual Studio Code",
    platforms: {
      darwin: {
        bundle: "/Applications/Visual Studio Code.app",
        args: [PATH_TOKEN],
      },
      linux: { bin: "code", args: [PATH_TOKEN] },
      win32: { bin: "code.cmd", args: [PATH_TOKEN] },
    },
  },
  {
    id: "cursor",
    name: "Cursor",
    platforms: {
      darwin: {
        bundle: "/Applications/Cursor.app",
        args: [PATH_TOKEN],
      },
      linux: { bin: "cursor", args: [PATH_TOKEN] },
      win32: { bin: "cursor.cmd", args: [PATH_TOKEN] },
    },
  },
  {
    id: FILE_MANAGER_ID,
    name: "File Manager",
    platforms: {
      darwin: {
        command: "open",
        args: [PATH_TOKEN],
        revealArgs: ["-R", PATH_TOKEN],
      },
      linux: {
        command: "xdg-open",
        args: [PATH_TOKEN],
        revealArgs: [DIRECTORY_TOKEN],
      },
      win32: {
        command: "explorer",
        args: [PATH_TOKEN],
        revealArgs: [`/select,${PATH_TOKEN}`],
      },
    },
  },
];

export function findOpenInAppApp(id: string): OpenInAppApp | undefined {
  return OPEN_IN_APP_CATALOG.find((app) => app.id === id);
}
