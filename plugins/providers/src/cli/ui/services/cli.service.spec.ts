/**
 * @module harness-providers/cli/ui/services/cli.service.spec
 * @summary The Refresh of the CLIs drops what the read cache holds of them before reading again.
 */
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { READ_ITEM } from "@decaf-ts/harness/shared";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import { CLI_TRANSPORT } from "../transport/cli.transport";
import { DcfHarnessProvidersCliService } from "./cli.service";

const view = {
  id: "claude",
  label: "Claude Code",
  installed: true,
  signedIn: true,
  on: true,
  command: "",
  way: "auto",
  isolated: true,
  timeLimit: 30,
  profile: "terminal",
  mcpServers: [],
  environment: [],
  models: [],
};

describe("cli service", () => {
  const list = vi.fn(async () => [view]);
  const get = vi.fn(async () => view);
  const drop = vi.fn();

  beforeEach(() => {
    list.mockClear();
    get.mockClear();
    drop.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: CLI_TRANSPORT, useValue: { list, get } },
        { provide: HARNESS_READS, useValue: { read: (_n: string, _k: string, load: () => Promise<unknown>) => load(), drop } },
      ],
    });
  });
  afterEach(() => TestBed.resetTestingModule());

  it("refresh asks the server again", async () => {
    const service = TestBed.inject(DcfHarnessProvidersCliService);
    await service.load();
    expect(drop).not.toHaveBeenCalled();
    list.mockClear();
    await service.refresh();
    expect(drop).toHaveBeenCalledWith(READ_ITEM.Cli);
    expect(list).toHaveBeenCalledTimes(1);
  });
});
