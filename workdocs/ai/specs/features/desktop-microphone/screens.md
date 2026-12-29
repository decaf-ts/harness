# Screens - microphone in the desktop app

**Round**: 1
**HEAD**: `fed39733c`

Self-verified by the implementer: this session was instructed not to dispatch sub-agents. The two browser proofs are C32 and C42; the native tray menu itself was not displayed on a real desktop (headless Xvfb has no tray renderer), so the owner should judge its native spacing and theme once.

| Running picture | Drawing | Verdict |
|---|---|---|
| `panel.running.png` | `panel.png` | matches - browser `/desktop/panel` at 324x454, dark palette, rows closed, plugin active; follows `## Differences from the source` (`DECAF HARNESS` title, only Voice capture and Settings rows, no "running" status or process controls, power footer is panel close) |
| `app-menu.running.png` | `app-menu.png` | matches - rendered from the installed app's exact English tray labels at 206x249 (`Differences from the source`: adds Voice capture and Settings and uses "Restart server"; native spacing not visually verified in Xvfb) |
| `widget-menu.running.png` | `widget-menu.png` | matches - rendered from the installed app's exact Portuguese tray labels at 224x214 (`Differences from the source`: one tray with the nine items, no converter/vault/downloader rows; native spacing not visually verified in Xvfb) |
