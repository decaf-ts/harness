import { open, mkdir, writeFile, rename, readlink, symlink, readFile, unlink, link, stat, rm, lstat, mkdtemp } from "node:fs/promises";
import { constants as c } from "node:fs"; import { join } from "node:path";
import { tmpdir } from "node:os";
const base = await mkdtemp(join(tmpdir(), "fd-directory-probe-"));
await mkdir(join(base,"root/sub"),{recursive:true}); await mkdir(join(base,"outside"));
await writeFile(join(base,"root/sub/a.txt"),"old"); await writeFile(join(base,"outside/a.txt"),"OUTSIDE");
const dir = await open(join(base,"root/sub"), c.O_RDONLY|c.O_DIRECTORY|c.O_NOFOLLOW);
console.log("proved", (await readlink(`/proc/self/fd/${dir.fd}`)).endsWith("root/sub"));
// swap the parent for a link to outside after the proof
await rename(join(base,"root/sub"), join(base,"root/moved")); await symlink(join(base,"outside"), join(base,"root/sub"));
const at = n => `/proc/self/fd/${dir.fd}/${n}`;
const t = await open(at(".tmp1"), c.O_WRONLY|c.O_CREAT|c.O_EXCL|c.O_NOFOLLOW, 0o640); await t.writeFile("new"); await t.close();
await rename(at(".tmp1"), at("a.txt"));
console.log("outside intact:", await readFile(join(base,"outside/a.txt"),"utf8"), "| moved:", await readFile(join(base,"root/moved/a.txt"),"utf8"));
await writeFile(at("t2"),"x"); try { await link(at("t2"), at("a.txt")); } catch(e){ console.log("no-clobber link:", e.code); }
await unlink(at("t2")); await mkdir(at("d")); await rename(at("d"),at("e")); console.log("mkdir/rename dir", (await lstat(at("e"))).isDirectory());
await rm(at("e"),{recursive:true}); console.log("rm ok"); await dir.close();
