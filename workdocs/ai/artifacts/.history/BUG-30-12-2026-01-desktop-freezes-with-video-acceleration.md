---
author: claude/sonnet-5-6
session: d5729872-ec63-431a-96a7-84c6245b8968
date: 2026-12-30
resolved_by: "claude/sonnet-5-6"
resolved_session: "d5729872-ec63-431a-96a7-84c6245b8968"
resolved_at: "2026-12-30"
resolution: "fixed"
---

# Bug: desktop app freezes with video acceleration on

## Symptom

The installed desktop app (Linux, X11, NVIDIA card, driver 580) stops repainting and answering clicks while navigating settings. Seen going from Providers (CLIs tab) to Skills. The server keeps answering.

## Evidence

The main thread of the WebKit web process stays at 100% CPU. A `gdb` backtrace shows it inside `libnvidia-eglcore`, called from `libwebkit2gtk-4.1`, on the GL compositing path. Not reproduced outside the installed app (headless Chromium and WebKitGTK did not hang).

## State

With Settings > General > Video acceleration off (default since commit `bb8eccaad`) WebKit compositing and DMABUF are disabled, which avoids that path; not yet proven on the installed app. Its cost is slow scrolling, so the owner turned acceleration on again: the freeze can return.

The middle ground is now applied in `desktop/src-tauri/src/video.rs`: `WEBKIT_DISABLE_DMABUF_RENDERER=1` is set always (acceleration on or off) and `WEBKIT_DISABLE_COMPOSITING_MODE=1` only when acceleration is off; a person's own value of either still wins. Applied and awaiting the owner's use; the file stays open until the installed app proves it.

## Starting point

A backtrace of the next freeze (do not close the window) tells whether it is the same path.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.

## Closing note

Closed on 2026-12-30 at the owner's request. The change meant for this freeze is the DMABUF renderer always disabled (`video.rs`); the navigation performance work did not target it. No backtrace or timed run proves it on the installed app: reopen with a backtrace if it freezes again.
