# HiddenInk devlog

## 2026-12-11: built and shipped
**What:** browser scanner for agent instruction files and MCP configs: hidden-Unicode decoder, line rules, config checks, GitHub repo loader, UV-lamp view, Markdown report.

**Why this idea** (scores out of 10: demand / gap / feasibility / reach):
- HiddenInk, instruction-file poisoning scanner: 8 / 7 / 9 / 9 (chosen: current security topic, strong visual demo; CLI scanners exist, a zero-install visual one is the gap)
- Agent context-window budget analyzer for MCP tools: 7 / 6 / 9 / 6
- Prompt Regression Lab: 7 / 5 / 5 / 6

**Key decision:** rules also run over the *decoded* hidden text and over text with zero-width characters removed, so smuggled or split commands are classified, while emoji sequences and flags are excluded to avoid false positives.

**Lesson:** what a reviewer sees and what a model reads are different strings.

**Testing:** 27 unit and UI tests (jsdom), lint, build; main flow, 404 error, real repo scan, mobile width and console checked on the live site. The local dev-server preview was declined, so it was not used.

**Screenshots:** marketing/slide-01..07.png, docs/screenshot.png
