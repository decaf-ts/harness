/**
 * SAA-2199 head-to-head benchmark runner.
 *
 * Builds the Rust reference core in release mode, then runs the identical
 * workload matrix against both runtimes. Writes raw JSON lines and a merged
 * report under `workdocs/benchmarks/SAA-2199/`.
 *
 * Usage: node bench/run-benchmarks.mjs [--quick]
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, "workdocs", "benchmarks", "SAA-2199");
const RUST_BIN = join(ROOT, "runtime-rs", "target", "release", "harness-runtime-rs");
const quick = process.argv.includes("--quick");

mkdirSync(OUT, { recursive: true });

function rustEnv() {
  const home = process.env.HOME || "";
  const cargo = join(home, ".cargo", "bin");
  const path = `${cargo}:${process.env.PATH || ""}`;
  const env = { ...process.env, PATH: path };
  if (!env.CC) env.CC = "clang-18";
  if (!env.CXX) env.CXX = "clang++-18";
  if (!env.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER) {
    env.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER = "clang-18";
  }
  return env;
}

function buildRust() {
  console.log("building runtime-rs (release)");
  execFileSync("cargo", ["build", "--release"], {
    cwd: join(ROOT, "runtime-rs"),
    env: rustEnv(),
    stdio: "inherit",
  });
}

function lastJson(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith("{") && lines[index].endsWith("}")) {
      try {
        return JSON.parse(lines[index]);
      } catch {
        /* keep looking */
      }
    }
  }
  throw new Error(`no JSON stats found in output:\n${text.slice(-2000)}`);
}

function runRust(workload, args) {
  const result = spawnSync(RUST_BIN, ["bench", workload, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`rust ${workload} failed: ${result.stderr}`);
  }
  return lastJson(result.stdout);
}

function runTs(workload, args) {
  const result = spawnSync("node", ["bench/ts-bench.mjs", workload, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, LEVEL: "warn" },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`ts ${workload} failed: ${result.stderr}`);
  }
  return lastJson(result.stdout);
}

function tmp(name) {
  return mkdtempSync(join(tmpdir(), `saa2199-${name}-`));
}

function buildMatrix() {
  const small = quick ? 0.15 : 1;
  const it = (value) => Math.max(5, Math.round(value * small));
  return [
    {
      id: "session-append/ram",
      workload: "append",
      rust: ["--iters", String(it(1000)), "--warmup", String(it(100)), "--store", "memory"],
      ts: ["--iters", String(it(1000)), "--warmup", String(it(100)), "--adapter", "ram"],
    },
    {
      id: "session-append/fs",
      workload: "append",
      rust: [
        "--iters",
        String(it(1000)),
        "--warmup",
        String(it(100)),
        "--store",
        "file",
        "--dir",
        tmp("rust-append"),
      ],
      ts: [
        "--iters",
        String(it(1000)),
        "--warmup",
        String(it(100)),
        "--adapter",
        "fs",
        "--dir",
        tmp("ts-append"),
      ],
    },
    {
      id: "session-append/long-run-ram",
      workload: "append",
      rust: ["--iters", String(it(4000)), "--warmup", "0", "--store", "memory"],
      ts: ["--iters", String(it(4000)), "--warmup", "0", "--adapter", "ram"],
    },
    {
      id: "session-history+derive/1000/ram",
      workload: "history",
      rust: [
        "--iters",
        String(it(50)),
        "--warmup",
        String(it(5)),
        "--events",
        "1000",
        "--store",
        "memory",
      ],
      ts: [
        "--iters",
        String(it(50)),
        "--warmup",
        String(it(5)),
        "--events",
        "1000",
        "--adapter",
        "ram",
      ],
    },
    {
      id: "session-history+derive/1000/fs",
      workload: "history",
      rust: ["--iters", String(it(20)), "--warmup", "2", "--events", "1000", "--store", "file", "--dir", tmp("rust-history")],
      ts: ["--iters", String(it(20)), "--warmup", "2", "--events", "1000", "--adapter", "fs", "--dir", tmp("ts-history")],
    },
    {
      id: "eventbus/serial/8",
      workload: "eventbus",
      rust: ["--iters", String(it(5000)), "--warmup", String(it(200)), "--handlers", "8", "--mode", "serial"],
      ts: ["--iters", String(it(5000)), "--warmup", String(it(200)), "--handlers", "8", "--mode", "serial"],
    },
    {
      id: "prompt/default",
      workload: "prompt",
      rust: ["--iters", String(it(5000)), "--warmup", String(it(200)), "--sections", "6", "--contexts", "4", "--variables", "8", "--tools", "24"],
      ts: ["--iters", String(it(5000)), "--warmup", String(it(200)), "--sections", "6", "--contexts", "4", "--variables", "8", "--tools", "24"],
    },
    {
      id: "agent-turn/mock/ram",
      workload: "turn",
      rust: ["--iters", String(it(200)), "--warmup", String(it(20)), "--store", "memory"],
      ts: ["--iters", String(it(200)), "--warmup", String(it(20)), "--adapter", "ram"],
    },
  ];
}

function envInfo() {
  const read = (cmd, args) => {
    const result = spawnSync(cmd, args, { encoding: "utf8" });
    return result.status === 0 ? result.stdout.trim() : "unavailable";
  };
  const cpu = read("bash", ["-lc", "lscpu | grep -m1 'Model name' | sed 's/.*: *//'"]).replace(/\s+/g, " ");
  return {
    os: read("bash", ["-lc", "uname -sr"]).replace(/\s+/g, " "),
    cpu,
    cores: read("nproc", []),
    memory: read("bash", ["-lc", "free -h | awk '/^Mem:/{print $2}'"]),
    node: process.version,
    rust: read("bash", ["-lc", "~/.cargo/bin/rustc --version"]).replace(/\s+/g, " "),
    cargo: read("bash", ["-lc", "~/.cargo/bin/cargo --version"]).replace(/\s+/g, " "),
    python: "not used in this matrix",
    timestamp: new Date().toISOString(),
  };
}

function mergeMarkdown(env, records) {
  const header = [
    `# SAA-2199 benchmark results`,
    ``,
    `Generated ${env.timestamp}.`,
    ``,
    `| field | value |`,
    `| --- | --- |`,
    `| OS | ${env.os} |`,
    `| CPU | ${env.cpu} |`,
    `| Cores | ${env.cores} |`,
    `| Memory | ${env.memory} |`,
    `| Node | ${env.node} |`,
    `| Rust | ${env.rust} |`,
    `| Cargo | ${env.cargo} |`,
    ``,
    `All runs use the same workload parameters. \`ram\`/\`memory\` is the in-process store; \`fs\`/\`file\` is one JSONL file per session. Node process baseline RSS is included in its figure, so compare throughput and per-op latency, not absolute RSS across runtimes.`,
    ``,
    `| workload | runtime | iters | ops/sec | p50 ms | p95 ms | p99 ms | mean ms | RSS MiB |`,
    `| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`,
  ];
  for (const record of records) {
    for (const stats of [record.rust, record.ts]) {
      header.push(
        `| ${record.id} | ${stats.runtime} | ${stats.iterations} | ${stats.ops_per_sec.toFixed(1)} | ${stats.p50_ms.toFixed(4)} | ${stats.p95_ms.toFixed(4)} | ${stats.p99_ms.toFixed(4)} | ${stats.mean_ms.toFixed(4)} | ${(stats.rss_kb / 1024).toFixed(1)} |`
      );
    }
  }
  header.push(``);
  header.push(`Raw records: \`benchmark-results.json\`, \`benchmark-results.jsonl\`.`);
  return header.join("\n") + "\n";
}

function main() {
  buildRust();
  if (!existsSync(RUST_BIN)) {
    throw new Error(`missing rust binary ${RUST_BIN}`);
  }
  const env = envInfo();
  const matrix = buildMatrix();
  const records = [];
  const lines = [];
  for (const entry of matrix) {
    console.log(`\n### ${entry.id}`);
    process.stdout.write("  rust ... ");
    const rust = runRust(entry.workload, entry.rust);
    console.log(`${rust.ops_per_sec.toFixed(1)} ops/sec`);
    process.stdout.write("  ts   ... ");
    const ts = runTs(entry.workload, entry.ts);
    console.log(`${ts.ops_per_sec.toFixed(1)} ops/sec`);
    records.push({ id: entry.id, rust, ts });
    lines.push(JSON.stringify({ id: entry.id, ...rust }));
    lines.push(JSON.stringify({ id: entry.id, ...ts }));
  }
  const payload = { env, records };
  writeFileSync(join(OUT, "benchmark-results.json"), JSON.stringify(payload, null, 2) + "\n");
  writeFileSync(join(OUT, "benchmark-results.jsonl"), lines.join("\n") + "\n");
  writeFileSync(join(OUT, "benchmark-results.md"), mergeMarkdown(env, records));
  console.log(`\nwrote ${join(OUT, "benchmark-results.md")}`);
}

main();
