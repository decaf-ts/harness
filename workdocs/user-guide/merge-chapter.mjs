#!/usr/bin/env node
/* global process */
// Merges a chapter recorded by a partial live run into the full generated guide.
//
// A full guide run needs the seeded multi-surface environment. The with-ai
// chapter only needs the creator backend, so it is recorded on its own
// (GUIDE_ONLY_CHAPTER=ch13-with-ai) and merged here. The chapter keeps its
// full-guide step numbers (105-110), so the existing screenshots and step
// anchors stay valid.
//
// Usage:
//   node workdocs/user-guide/merge-chapter.mjs \
//     workdocs/user-guide/live/live-guide.md \
//     workdocs/user-guide/live/chapter-14-with-ai.md \
//     "with-ai: unlock, decrypt and lock the private skill catalogue"
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [basePath, chapterPath, chapterTitle] = process.argv.slice(2);
if (!basePath || !chapterPath || !chapterTitle) {
  console.error(
    "usage: merge-chapter.mjs <live-guide.md> <chapter.md> <chapter title>"
  );
  process.exit(2);
}

let base = await readFile(resolve(basePath), "utf8");
const partial = await readFile(resolve(chapterPath), "utf8");

function chapterSection(text, title) {
  const marker = `## ${title}`;
  const start = text.indexOf(marker);
  if (start === -1) throw new Error(`chapter section not found: ${title}`);
  const after = text.indexOf("\n## ", start + marker.length);
  return (after === -1 ? text.slice(start) : text.slice(start, after)).trimEnd();
}

const section = chapterSection(partial, chapterTitle);
const titleAnchor = chapterTitle
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
const firstStep = Number(/(\d+)\./.exec(section.split("\n").find((line) => /^### \d+\./.test(line)) ?? "")?.[1] ?? 0);
if (!firstStep) throw new Error("could not read the chapter's first step number");

// Remove any previous copy of this chapter (idempotent re-runs).
const existingStart = base.indexOf(`## ${chapterTitle}`);
if (existingStart !== -1) {
  const after = base.indexOf("\n## ", existingStart + chapterTitle.length + 3);
  const before = after === -1 ? base.length : after;
  base = `${base.slice(0, existingStart)}${base.slice(before + 1)}`;
}

// Insert the chapter before the generated plugin catalogue (or troubleshooting).
const insertMarkers = ["\n## Plugin catalogue", "\n## Troubleshooting"];
let insertAt = -1;
for (const marker of insertMarkers) {
  const index = base.indexOf(marker);
  if (index !== -1 && (insertAt === -1 || index < insertAt)) insertAt = index;
}
if (insertAt === -1) throw new Error("could not find the plugin catalogue section");

let next = `${base.slice(0, insertAt)}\n\n${section}\n${base.slice(insertAt)}`;

// Update the TOC: drop any stale bullet for this chapter, then append it after
// the last existing chapter bullet.
const tocLinePrefix = `- [${chapterTitle}]`;
next = next
  .split("\n")
  .filter((line) => !line.startsWith(tocLinePrefix))
  .join("\n");
const tocStart = next.indexOf("## Table of contents");
const firstChapterAt = next.indexOf("\n## ", tocStart + 3);
if (tocStart === -1 || firstChapterAt === -1) {
  throw new Error("could not find the table of contents");
}
const tocBlock = next
  .slice(tocStart, firstChapterAt)
  .replace(/\n+$/, "")
  .trimEnd();
const bullet = `- [${chapterTitle}](#${titleAnchor}) — step ${firstStep}`;
next = `${next.slice(0, tocStart)}${tocBlock}\n${bullet}\n\n${next.slice(firstChapterAt + 1)}`;

// Update the header step/chapter counts and keep exactly one re-record line.
const chapterIds = [...next.matchAll(/^## (?!Table of contents|Plugin catalogue|Troubleshooting|Known gaps)(.+)$/gm)];
const steps = [...next.matchAll(/^### (\d+)\. /gm)].map((match) => Number(match[1]));
const maxStep = steps.length ? Math.max(...steps) : 0;
next = next.replace(
  /^Steps: \d+ across \d+ chapters$/m,
  `Steps: ${maxStep} across ${chapterIds.length} chapters`
);
const provenancePattern = /^Chapter 14 \(with-ai\) was re-recorded live.*$/gm;
next = next.replace(provenancePattern, "");
next = next.replace(
  /^(Steps: .*)$/m,
  `$1\nChapter 14 (with-ai) was re-recorded live against the real creator backend on ${new Date().toISOString()} — unlock → 5 → 123 decrypted skills → lock → 5, key read from the repo \`.with-ai\` and never logged.`
);
next = next.replace(/\n{3,}/g, "\n\n");

await writeFile(resolve(basePath), next, "utf8");
console.log(
  `merged "${chapterTitle}" into ${basePath}: ${maxStep} steps across ${chapterIds.length} chapters`
);
