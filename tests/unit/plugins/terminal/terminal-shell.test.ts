import "reflect-metadata";
import { ShellNotFoundError } from "../../../../plugins/terminal/src/shared/errors";
import {
  defaultShell,
  resolveShellExecutable,
  shellDisplayName,
  shellSpawnArgs,
  splitShellArgs,
  unquotePath,
} from "../../../../plugins/terminal/src/backend/pty/shell";
import {
  buildTerminalEnvironment,
  isHarnessConfigurationVariable,
} from "../../../../plugins/terminal/src/backend/pty/environment";
import { childEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import { trimTranscript } from "../../../../plugins/terminal/src/backend/pty/transcript";
import { describe, it, expect } from "vitest";

describe("terminal shell resolution", () => {
  it("C2 the shell and its arguments are resolved", () => {
    const existsIn = (present: string[]) => (path: string) =>
      present.includes(path);
    const cases: Array<{
      name: string;
      run: () => string;
      expected: string;
    }> = [
      {
        name: "settings shell wins over $SHELL and the login shell",
        run: () =>
          defaultShell({
            platform: "linux",
            explicit: "/custom/shell",
            env: { SHELL: "/bin/bash" },
            loginShell: "/bin/zsh",
          }),
        expected: "/custom/shell",
      },
      {
        name: "$SHELL wins over the login shell",
        run: () =>
          defaultShell({
            platform: "linux",
            env: { SHELL: "/bin/zsh" },
            loginShell: "/bin/fish",
          }),
        expected: "/bin/zsh",
      },
      {
        name: "the account login shell is used when $SHELL is absent",
        run: () =>
          defaultShell({
            platform: "linux",
            env: {},
            loginShell: "/usr/bin/fish",
          }),
        expected: "/usr/bin/fish",
      },
      {
        name: "POSIX falls back to /bin/bash",
        run: () =>
          defaultShell({ platform: "linux", env: {}, loginShell: "" }),
        expected: "/bin/bash",
      },
      {
        name: "Windows picks the first PowerShell 7 found",
        run: () =>
          defaultShell({
            platform: "win32",
            env: {
              PATH: "C:\\tools;C:\\Windows\\System32",
              LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
            },
            exists: existsIn([
              "C:\\Windows\\System32\\pwsh.exe",
              "C:\\Users\\me\\AppData\\Local\\Microsoft\\PowerShell\\7\\pwsh.exe",
            ]),
          }),
        expected: "C:\\Windows\\System32\\pwsh.exe",
      },
      {
        name: "Windows reads a PowerShell 7 install location",
        run: () =>
          defaultShell({
            platform: "win32",
            env: {
              ProgramFiles: "C:\\Program Files",
              LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
            },
            exists: existsIn([
              "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
            ]),
          }),
        expected: "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
      },
      {
        name: "Windows falls back to the inbox PowerShell 5.1",
        run: () =>
          defaultShell({
            platform: "win32",
            env: { PATH: "C:\\Windows\\System32" },
            exists: existsIn([]),
          }),
        expected: "powershell.exe",
      },
      {
        name: "quoted path with spaces resolves as the path itself",
        run: () =>
          resolveShellExecutable('"/opt/my shell/bin/zsh"', {
            platform: "linux",
            env: { PATH: "/usr/bin" },
            exists: existsIn(["/opt/my shell/bin/zsh"]),
          }),
        expected: "/opt/my shell/bin/zsh",
      },
      {
        name: "a bare name is searched along PATH",
        run: () =>
          resolveShellExecutable("bash", {
            platform: "linux",
            env: { PATH: "/usr/local/bin:/usr/bin" },
            exists: existsIn(["/usr/bin/bash", "/usr/local/bin/bash"]),
          }),
        expected: "/usr/local/bin/bash",
      },
      {
        name: "Windows resolves a bare name through PATHEXT",
        run: () =>
          resolveShellExecutable("pwsh", {
            platform: "win32",
            env: {
              PATH: "C:\\tools",
              PATHEXT: ".COM;.EXE;.BAT",
              SystemRoot: "C:\\Windows",
            },
            exists: existsIn(["C:\\tools\\pwsh.exe"]),
          }),
        expected: "C:\\tools\\pwsh.exe",
      },
    ];

    for (const testCase of cases) {
      expect({ name: testCase.name, value: testCase.run() }).toEqual({
        name: testCase.name,
        value: testCase.expected,
      });
    }

    let missing: unknown;
    try {
      resolveShellExecutable("no-such-shell", {
        platform: "linux",
        env: { PATH: "/usr/bin" },
        exists: () => false,
      });
    } catch (error: unknown) {
      missing = error;
    }
    expect(missing).toBeInstanceOf(ShellNotFoundError);
    expect((missing as ShellNotFoundError).code).toBe(422);
    expect((missing as Error).message).toContain("no-such-shell");

    const argumentCases: Array<{ input: string; expected: string[] }> = [
      { input: '-c "a b"', expected: ["-c", "a b"] },
      { input: "-c 'a b' --login", expected: ["-c", "a b", "--login"] },
      { input: '  --flag   "C:\\my init\\init.ps1"  ', expected: ["--flag", "C:\\my init\\init.ps1"] },
      { input: '""', expected: [] },
      { input: "unclosed 'token", expected: ["unclosed", "token"] },
    ];
    for (const testCase of argumentCases) {
      expect({ input: testCase.input, value: splitShellArgs(testCase.input) }).toEqual({
        input: testCase.input,
        value: testCase.expected,
      });
    }

    expect(shellSpawnArgs([], "linux")).toEqual(["-l"]);
    expect(shellSpawnArgs([], "win32")).toEqual([]);
    expect(shellSpawnArgs(["-i", "--norc"], "linux")).toEqual(["-i", "--norc"]);
    expect(shellDisplayName("/bin/zsh")).toBe("zsh");
    expect(shellDisplayName("C:\\Windows\\System32\\powershell.exe")).toBe(
      "powershell"
    );
    expect(unquotePath('"/bin/zsh"')).toBe("/bin/zsh");
    expect(unquotePath("/bin/zsh'")).toBe("/bin/zsh'");
  });

  it("an agent terminal takes the whole environment minus internal names and sets TERM and COLORTERM", () => {
    const env = buildTerminalEnvironment(
      {
        PATH: "/usr/bin",
        TERM: "dumb",
        ENCRYPTION_KEY: "secret",
        HARNESS__X__Y: "secret",
        TERMINAL__LIVE__GRACE_MS: "10",
        CRYPTO__ENCRYPTION_KEY: "secret",
        AIRFLOW__CORE__DAGS_FOLDER: "/dags",
        ConnectionStrings__Default: "fake-connection",
        PLAIN_VALUE: "kept",
      },
      {},
      "agent",
      childEnvironment
    );
    expect(env).toEqual({
      PATH: "/usr/bin",
      AIRFLOW__CORE__DAGS_FOLDER: "/dags",
      ConnectionStrings__Default: "fake-connection",
      PLAIN_VALUE: "kept",
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
    });
    expect(isHarnessConfigurationVariable("HARNESS__X__Y")).toBe(true);
    expect(isHarnessConfigurationVariable("HARNESS_HOME")).toBe(true);
    expect(isHarnessConfigurationVariable("ENCRYPTION_KEY")).toBe(true);
    expect(isHarnessConfigurationVariable("TERMINAL__LIVE__GRACE_MS")).toBe(true);
    expect(isHarnessConfigurationVariable("TERM")).toBe(false);
    expect(isHarnessConfigurationVariable("_PRIVATE__KEY")).toBe(false);
    expect(isHarnessConfigurationVariable("AIRFLOW__CORE__DAGS_FOLDER")).toBe(false);
    expect(isHarnessConfigurationVariable("ConnectionStrings__Default")).toBe(false);
  });

  it("the user terminal takes the whole environment minus internal names and sets TERM", () => {
    const env = buildTerminalEnvironment(
      {
        PATH: "/usr/bin",
        TERM: "dumb",
        ENCRYPTION_KEY: "secret",
        HARNESS__X__Y: "secret",
        TERMINAL__LIVE__GRACE_MS: "10",
        CRYPTO__ENCRYPTION_KEY: "secret",
        AIRFLOW__CORE__DAGS_FOLDER: "/dags",
        ConnectionStrings__Default: "fake-connection",
        PLAIN_VALUE: "kept",
      },
      {},
      "user"
    );
    expect(env).toEqual({
      PATH: "/usr/bin",
      AIRFLOW__CORE__DAGS_FOLDER: "/dags",
      ConnectionStrings__Default: "fake-connection",
      PLAIN_VALUE: "kept",
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
    });
  });

  it("an agent terminal without the core builder gets no server variable", () => {
    const env = buildTerminalEnvironment({
      PATH: "/usr/bin",
      PLAIN_VALUE: "kept",
    });
    expect(env).toEqual({
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
    });
  });

  it("an agent terminal receives every server variable except the internal names", () => {
    const env = buildTerminalEnvironment(
      {
        PATH: "/usr/bin",
        DEEPSEEK_API_KEY: "sk-deepseek-value",
        OPENAI_API_KEY: "sk-openai-value",
        GITHUB_TOKEN: "ghp-token-value",
        CLIENT_SECRET: "client-secret-value",
        AWS_SECRET_ACCESS_KEY: "aws-secret-value",
        DB_PASSWORD: "database-password",
        PGPASSWORD: "database-password",
        GOOGLE_APPLICATION_CREDENTIALS: "/keys/file.json",
        DATABASE_URL: "postgres://db/app",
        REDIS: "redis://user:hunter22@cache:6379",
        HARNESS_PROVIDER_AB_API_KEY: "provider-key-value",
        HARNESS_HOME: "/srv/harness",
        COPY_OF_KEY: "sk-openai-value",
        HARNESS__GUARD: "auto",
        EDITOR: "auto",
        TOKENIZERS_PARALLELISM: "false",
        SSH_AUTH_SOCK: "/run/agent",
      },
      {},
      "agent",
      childEnvironment
    );
    expect(Object.keys(env).sort()).toEqual([
      "AWS_SECRET_ACCESS_KEY",
      "CLIENT_SECRET",
      "COLORTERM",
      "COPY_OF_KEY",
      "DATABASE_URL",
      "DB_PASSWORD",
      "DEEPSEEK_API_KEY",
      "EDITOR",
      "GITHUB_TOKEN",
      "GOOGLE_APPLICATION_CREDENTIALS",
      "OPENAI_API_KEY",
      "PATH",
      "PGPASSWORD",
      "REDIS",
      "SSH_AUTH_SOCK",
      "TERM",
      "TOKENIZERS_PARALLELISM",
    ]);
  });

  it("the user terminal receives every server variable except the internal names", () => {
    const env = buildTerminalEnvironment(
      {
        PATH: "/usr/bin",
        DEEPSEEK_API_KEY: "sk-deepseek-value",
        OPENAI_API_KEY: "sk-openai-value",
        GITHUB_TOKEN: "ghp-token-value",
        CLIENT_SECRET: "client-secret-value",
        AWS_SECRET_ACCESS_KEY: "aws-secret-value",
        DB_PASSWORD: "database-password",
        PGPASSWORD: "database-password",
        GOOGLE_APPLICATION_CREDENTIALS: "/keys/file.json",
        DATABASE_URL: "postgres://db/app",
        REDIS: "redis://user:hunter22@cache:6379",
        HARNESS_PROVIDER_AB_API_KEY: "provider-key-value",
        HARNESS_HOME: "/srv/harness",
        COPY_OF_KEY: "sk-openai-value",
        HARNESS__GUARD: "auto",
        EDITOR: "auto",
        TOKENIZERS_PARALLELISM: "false",
        SSH_AUTH_SOCK: "/run/agent",
      },
      {},
      "user"
    );
    expect(Object.keys(env).sort()).toEqual([
      "AWS_SECRET_ACCESS_KEY",
      "CLIENT_SECRET",
      "COLORTERM",
      "COPY_OF_KEY",
      "DATABASE_URL",
      "DB_PASSWORD",
      "DEEPSEEK_API_KEY",
      "EDITOR",
      "GITHUB_TOKEN",
      "GOOGLE_APPLICATION_CREDENTIALS",
      "OPENAI_API_KEY",
      "PATH",
      "PGPASSWORD",
      "REDIS",
      "SSH_AUTH_SOCK",
      "TERM",
      "TOKENIZERS_PARALLELISM",
    ]);
  });

  it("a trimmed replay starts on a whole character and outside a sequence", () => {
    expect(trimTranscript("abc", 10)).toBe("abc");
    expect(trimTranscript("a\u{1F600}bc", 3)).toBe("bc");
    expect(trimTranscript("xx\x1b[31mred", 6)).toBe("red");
    expect(trimTranscript("\x1b]0;a title\x07ok", 5)).toBe("ok");
    expect(trimTranscript("\x1b]0;t\x1b\\ok", 3)).toBe("ok");
    expect(trimTranscript("\x1b[1mbold", 4)).toBe("bold");
  });
});
