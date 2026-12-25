import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_COMMAND_ENV_FILTER,
  childEnvironment,
  commandEnvironment,
  commandEnvironmentFilter,
  configureCommandEnvironmentFilter,
  configureCommandEnvironmentFilterRefresh,
  environmentWithoutInternalNames,
  isInternalEnvironmentName,
  isolatedEnvironment,
  refreshCommandEnvironmentFilter,
} from "../../../../src/backend/core/tools/childEnvironment";

describe("the one child process environment", () => {
  const source: NodeJS.ProcessEnv = {
    PATH: "/usr/bin",
    HOME: "/home/user",
    LANG: "C",
    SSH_AUTH_SOCK: "/run/user/1/ssh-agent.sock",
    HTTPS_PROXY: "http://proxy.test:3128",
    DOCKER_HOST: "unix:///run/user/1/docker.sock",
    KUBECONFIG: "/home/user/.kube/config",
    NVM_DIR: "/home/user/.nvm",
    FAKE_API_KEY: "fake-server-key",
    FAKE_TOKEN: "fake-token",
    fake_password: "fake-password",
    FAKE_SECRET: "fake-secret",
    DATABASE_URL: "postgres://user:fake@db/app",
    HARNESS__X: "fake-internal",
    PLUGINS__ENABLED__0: "@decaf-ts/harness-core",
    HARNESS_PROVIDER_AB_API_KEY: "fake-provider-key",
    ENCRYPTION_KEY: "fake-encryption-key",
  };

  afterEach(() => {
    configureCommandEnvironmentFilter(undefined);
    configureCommandEnvironmentFilterRefresh(undefined);
  });

  it("starts from the default filter KEY, PASSWORD, SECRET and TOKEN", () => {
    expect(DEFAULT_COMMAND_ENV_FILTER).toEqual(["KEY", "PASSWORD", "SECRET", "TOKEN"]);
    expect(commandEnvironmentFilter()).toEqual(DEFAULT_COMMAND_ENV_FILTER);
  });

  it("passes every server variable that does not match the filter or name the harness", () => {
    const env = childEnvironment({}, { source, platform: "linux" });
    expect(env).toEqual({
      PATH: "/usr/bin",
      HOME: "/home/user",
      LANG: "C",
      SSH_AUTH_SOCK: "/run/user/1/ssh-agent.sock",
      HTTPS_PROXY: "http://proxy.test:3128",
      DOCKER_HOST: "unix:///run/user/1/docker.sock",
      KUBECONFIG: "/home/user/.kube/config",
      NVM_DIR: "/home/user/.nvm",
      DATABASE_URL: "postgres://user:fake@db/app",
    });
  });

  it("matches filter entries as pieces of the name, ignoring case on every platform", () => {
    for (const platform of ["linux", "win32"] as const) {
      const env = childEnvironment(
        {},
        {
          source: {
            PATH: "/usr/bin",
            fake_api_key: "one",
            MixedCaseToken: "two",
            some_secret_name: "three",
            myPasswordField: "four",
            PLAIN_SETTING: "kept",
          },
          platform,
        }
      );
      expect(env, platform).toEqual({ PATH: "/usr/bin", PLAIN_SETTING: "kept" });
    }
  });

  it("hides the internal names of the server always, outside the editable list", () => {
    const env = childEnvironment({}, { source, filter: [], platform: "linux" });
    expect(Object.keys(env).sort()).toEqual([
      "DATABASE_URL",
      "DOCKER_HOST",
      "FAKE_API_KEY",
      "FAKE_SECRET",
      "FAKE_TOKEN",
      "HOME",
      "HTTPS_PROXY",
      "KUBECONFIG",
      "LANG",
      "NVM_DIR",
      "PATH",
      "SSH_AUTH_SOCK",
      "fake_password",
    ]);
  });

  it("hides only the harness and plugin groups, not another program's double underscore names", () => {
    for (const name of [
      "HARNESS__X",
      "HARNESS_HOME",
      "HARNESS_PROVIDER_AB_API_KEY",
      "PLUGINS__ENABLED__0",
      "PERSISTENCE__ROOT",
      "LOGGING__LEVEL",
      "LLM__API_KEY",
      "CRYPTO__ENCRYPTION_KEY",
      "DECAF__X",
      "BROWSER__DATA_DIR",
      "CREATOR__CONSOLE__ENABLED",
      "FILES__SEARCH__ENABLED",
      "GENUI__FENCE__FEEDBACK",
      "MEMORY__TOOLS__VIEW_ROUTE",
      "MODLENS__DEFAULTS__MODEL",
      "OFFICE__ENABLED",
      "TERMINAL__LIVE__GRACE_MS",
      "WORKFLOW__SKILLS__ENABLED",
      "SESSION_AUTO_RESUME__ENABLED",
      "ENCRYPTION_KEY",
    ]) {
      expect(isInternalEnvironmentName(name), name).toBe(true);
    }
    for (const name of [
      "AIRFLOW__CORE__DAGS_FOLDER",
      "ConnectionStrings__Default",
      "AIRFLOW__CORE__SQL_ALCHEMY_CONN",
    ]) {
      expect(isInternalEnvironmentName(name), name).toBe(false);
    }
    const env = childEnvironment(
      {},
      {
        filter: [],
        platform: "linux",
        source: {
          PATH: "/usr/bin",
          AIRFLOW__CORE__DAGS_FOLDER: "/airflow/dags",
          ConnectionStrings__Default: "fake-connection",
          HARNESS__X: "fake-internal",
          TERMINAL__LIVE__GRACE_MS: "10",
        },
      }
    );
    expect(env).toEqual({
      PATH: "/usr/bin",
      AIRFLOW__CORE__DAGS_FOLDER: "/airflow/dags",
      ConnectionStrings__Default: "fake-connection",
    });
  });

  it("with the list empty filters nothing except the internal names", () => {
    configureCommandEnvironmentFilter([]);
    const env = childEnvironment({}, { source, platform: "linux" });
    expect(env).toMatchObject({ FAKE_API_KEY: "fake-server-key", FAKE_TOKEN: "fake-token" });
    expect(env).not.toHaveProperty("HARNESS__X");
    expect(env).not.toHaveProperty("HARNESS_PROVIDER_AB_API_KEY");
    expect(env).not.toHaveProperty("ENCRYPTION_KEY");
  });

  it("uses a configured filter on the next call without a restart", () => {
    configureCommandEnvironmentFilter(["DATABASE"]);
    expect(childEnvironment({}, { source })).not.toHaveProperty("DATABASE_URL");
    expect(childEnvironment({}, { source })).toHaveProperty("FAKE_API_KEY", "fake-server-key");
    configureCommandEnvironmentFilter(undefined);
    expect(childEnvironment({}, { source })).not.toHaveProperty("FAKE_API_KEY");
  });

  it("applies an explicit filter option over the configured one", () => {
    configureCommandEnvironmentFilter(["FAKE"]);
    const env = childEnvironment({}, { source, filter: ["PATH"] });
    expect(env).not.toHaveProperty("PATH");
    expect(env).toHaveProperty("FAKE_API_KEY", "fake-server-key");
  });

  it("merges the explicit entries of the caller after the filter, and they survive", () => {
    const env = childEnvironment(
      { HARNESS_SECRET_1: "fake-value", FAKE_TOKEN: "explicit-value", LANG: "C.UTF-8" },
      { source }
    );
    expect(env).toMatchObject({
      LANG: "C.UTF-8",
      HARNESS_SECRET_1: "fake-value",
      FAKE_TOKEN: "explicit-value",
    });
    expect(env).not.toHaveProperty("FAKE_API_KEY");
  });

  it("removes a name when the caller gives it as undefined", () => {
    const env = childEnvironment({ PATH: undefined }, { source });
    expect(env).not.toHaveProperty("PATH");
    expect(env).toHaveProperty("HOME", "/home/user");
    const otherCase = childEnvironment({ Path: undefined }, { source, platform: "linux" });
    expect(otherCase).toHaveProperty("PATH", "/usr/bin");
    const windows = childEnvironment(
      { PATH: undefined },
      { source: { Path: "/usr/bin", LANG: "C" }, platform: "win32" }
    );
    expect(windows).toEqual({ LANG: "C" });
  });

  it("keeps an explicit allowlist working as a restriction", () => {
    const env = childEnvironment(
      {},
      { source, allowlist: ["PATH", "HARNESS__X"] }
    );
    expect(env).toEqual({ PATH: "/usr/bin" });
  });

  it("names every other source variable undefined in the isolated environment", () => {
    const env = isolatedEnvironment(undefined, { source });
    expect(env).toEqual({
      PATH: "/usr/bin",
      HOME: "/home/user",
      LANG: "C",
      SSH_AUTH_SOCK: "/run/user/1/ssh-agent.sock",
      HTTPS_PROXY: "http://proxy.test:3128",
      DOCKER_HOST: "unix:///run/user/1/docker.sock",
      KUBECONFIG: "/home/user/.kube/config",
      NVM_DIR: "/home/user/.nvm",
      DATABASE_URL: "postgres://user:fake@db/app",
      FAKE_API_KEY: undefined,
      FAKE_TOKEN: undefined,
      fake_password: undefined,
      FAKE_SECRET: undefined,
      HARNESS__X: undefined,
      PLUGINS__ENABLED__0: undefined,
      HARNESS_PROVIDER_AB_API_KEY: undefined,
      ENCRYPTION_KEY: undefined,
    });
    expect("FAKE_API_KEY" in env).toBe(true);
    expect("HARNESS__X" in env).toBe(true);
  });

  it("isolated environment keeps another-case source name as undefined on POSIX", () => {
    const env = isolatedEnvironment(
      { PATH: "/bin", HARNESS_SECRET_1: "fake-value" },
      {
        source: {
          Path: "/usr/bin",
          harness_secret_1: "fake-lower",
          LANG: "C",
          FAKE_API_KEY: "fake-server-key",
        },
        platform: "linux",
      }
    );
    expect(env).toEqual({
      PATH: "/bin",
      HARNESS_SECRET_1: "fake-value",
      Path: undefined,
      harness_secret_1: undefined,
      LANG: undefined,
      FAKE_API_KEY: undefined,
    });
    expect("harness_secret_1" in env).toBe(true);
  });

  it("isolated environment folds case on Windows and treats the caller entries as the whole environment", () => {
    const env = isolatedEnvironment(
      { PATH: "/bin", HARNESS_SECRET_1: "fake-value" },
      {
        source: { Path: "/usr/bin", home: "/home/user", LANG: "C", FAKE_API_KEY: "k" },
        platform: "win32",
      }
    );
    expect(env).toEqual({
      PATH: "/bin",
      HARNESS_SECRET_1: "fake-value",
      home: undefined,
      LANG: undefined,
      FAKE_API_KEY: undefined,
    });
    expect("Path" in env).toBe(false);
  });

  it("exposes the filter configuration through the plugin command environment door", () => {
    commandEnvironment.configureFilter(["FAKE"]);
    expect(childEnvironment({}, { source })).not.toHaveProperty("FAKE_API_KEY");
    expect(commandEnvironmentFilter()).toEqual(["FAKE"]);
  });

  it("refreshes the configured filter from the registered host source before a command", async () => {
    let calls = 0;
    commandEnvironment.configureFilterRefresh(async () => {
      calls += 1;
      commandEnvironment.configureFilter(["FAKE"]);
    });
    await refreshCommandEnvironmentFilter();
    expect(calls).toBe(1);
    expect(commandEnvironmentFilter()).toEqual(["FAKE"]);
    expect(childEnvironment({}, { source })).not.toHaveProperty("FAKE_API_KEY");

    commandEnvironment.configureFilterRefresh(async () => {
      throw new Error("settings unavailable");
    });
    await expect(refreshCommandEnvironmentFilter()).resolves.toBeUndefined();
    expect(commandEnvironmentFilter()).toEqual(["FAKE"]);
  });

  it("copies the whole environment minus the internal names, ignoring the editable filter", () => {
    configureCommandEnvironmentFilter(["PATH"]);
    const env = environmentWithoutInternalNames(
      { LANG: "C.UTF-8", HARNESS_SECRET_1: "explicit-value", PATH: undefined },
      { source, platform: "linux" }
    );
    expect(env).toMatchObject({
      LANG: "C.UTF-8",
      FAKE_API_KEY: "fake-server-key",
      FAKE_TOKEN: "fake-token",
      fake_password: "fake-password",
      FAKE_SECRET: "fake-secret",
      DATABASE_URL: "postgres://user:fake@db/app",
      HARNESS_SECRET_1: "explicit-value",
    });
    expect(env).not.toHaveProperty("PATH");
    expect(env).not.toHaveProperty("HARNESS__X");
    expect(env).not.toHaveProperty("PLUGINS__ENABLED__0");
    expect(env).not.toHaveProperty("HARNESS_PROVIDER_AB_API_KEY");
    expect(env).not.toHaveProperty("ENCRYPTION_KEY");
    expect(commandEnvironment.environmentWithoutInternalNames).toBe(
      environmentWithoutInternalNames
    );
  });
});
