# HiddenInk

**Your AI agent reads things you can't.** HiddenInk scans AGENTS.md, CLAUDE.md, skills, Cursor rules and MCP configs for invisible text, prompt injection and risky commands, before your coding agent obeys them.

Live: https://hiddenink-akshaj.vercel.app

![HiddenInk under the UV lamp](docs/screenshot.png)

## Features
- Finds and **decodes** invisible Unicode (tag characters, variation-selector smuggling, zero-width, bidi overrides). A UV lamp view shows it in place.
- Flags remote code execution, data exfiltration, credential reads, instruction overrides, secrecy requests and disabled safety checks.
- Checks MCP configs (unpinned packages, plain HTTP, inline secrets) and agent settings (broad permissions, auto-run hooks).
- Scan a public GitHub repo, drop files, or paste text. Copy a Markdown report into a PR.
- Everything runs in the browser. No sign-up, no API keys, no uploads.

## Architecture
```mermaid
flowchart LR
  A[Repo / files / paste] --> B[github.ts: pick agent files]
  B --> C[unicode.ts: find and decode hidden runs]
  C --> D[rules.ts: line rules + config checks]
  D --> E[scan.ts: findings, score, report]
  E --> F[React UI: findings + UV lamp]
```

## Stack
React 19, TypeScript (strict), Vite, Vitest, oxlint, GitHub Actions, Vercel.

## Run locally
```bash
npm install
npm run dev
npm test
```

## Limits
It matches known patterns. A clean result is not proof that a file is safe, and security docs that quote attacks will be flagged.

Built by [Akshaj V Nair](https://akshajvnair-dev.vercel.app)