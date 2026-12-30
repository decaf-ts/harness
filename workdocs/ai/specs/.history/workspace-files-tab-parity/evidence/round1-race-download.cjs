// Reruns the reviewer's download symlink swap race for 8 s:
// node race-download.cjs <apiBase> <workspaceId> <racePath> <secretPath> <outputJson>
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const [API, WS, RACE_PATH, SECRET_PATH, OUT] = process.argv.slice(2);
const togglerCode = `
  const fs = require("node:fs");
  const path = process.env.RACE_PATH;
  const secret = process.env.RACE_SECRET;
  for (;;) {
    try { fs.unlinkSync(path); } catch {}
    try { fs.symlinkSync(secret, path); } catch {}
    try { fs.unlinkSync(path); } catch {}
    try { fs.writeFileSync(path, "safe-content"); } catch {}
  }
`;
(async () => {
  fs.writeFileSync(RACE_PATH, 'safe-content');
  const toggler = spawn(process.execPath, ['-e', togglerCode], {
    env: { ...process.env, RACE_PATH, RACE_SECRET: SECRET_PATH },
    stdio: 'ignore',
  });
  const url = `${API}/workspaces/${WS}/files/download?path=race.txt`;
  const deadline = Date.now() + 8000;
  const counts = { escaped: 0, safe: 0, denied: 0, missing: 0, other: 0, leakedOnError: 0 };
  let attempts = 0;
  let sample = null;
  try {
    await Promise.all(Array.from({ length: 12 }, async () => {
      while (Date.now() < deadline) {
        attempts += 1;
        try {
          const res = await fetch(url);
          const text = await res.text();
          const leaked = text.includes('outside-secret');
          if (res.status === 200 && leaked) {
            counts.escaped += 1;
            if (!sample) sample = { status: res.status, bytes: text.length, firstLinePrefix: text.slice(0, 10) };
          } else if (res.status === 200) counts.safe += 1;
          else if (res.status === 403) counts.denied += 1;
          else if (res.status === 404) counts.missing += 1;
          else counts.other += 1;
          if (res.status !== 200 && leaked) counts.leakedOnError += 1;
        } catch {
          counts.other += 1;
        }
      }
    }));
  } finally {
    toggler.kill('SIGKILL');
    await new Promise((resolve) => toggler.once('exit', resolve));
    try { fs.unlinkSync(RACE_PATH); } catch {}
    fs.writeFileSync(RACE_PATH, 'safe-content');
  }
  const result = {
    command: 'node race-download.cjs <apiBase> <workspaceId> <racePath> <secretPath> <outputJson>',
    endpoint: '/workspaces/<id>/files/download?path=race.txt',
    durationMs: 8000,
    concurrency: 12,
    attempts,
    ...counts,
    sample,
  };
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  process.exitCode = counts.escaped === 0 && counts.leakedOnError === 0 ? 0 : 1;
})();
