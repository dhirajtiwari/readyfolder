# readyfolder

**[Try the live app →](https://dhirajtiwari.github.io/readyfolder/)** · Runs 100% in your browser · Zero backend · Zero tracking

![readyfolder — sunlit glassmorphism evidence organiser with live category rings and 12-month renewal outlook](docs/screenshot-hero.png)

**A local-first, open-source evidence pack and readiness checklist engine.** Load a checklist rule pack, record your own dates and attach your own documents, and get a deterministic readiness score, status for every item, and a dated evidence folder (ZIP) or printable PDF report. Everything runs in your browser.

> **Unofficial organisational tool. Not advice.** Nothing here is legal, tax, financial, regulatory or professional advice. readyfolder is independent and not affiliated with any government department, public body or regulator. Check current requirements yourself with the relevant official sources or a qualified adviser. See [DISCLAIMER.md](DISCLAIMER.md).

## Why

People who need to pull together paperwork for a property, a project or an audit end up with documents scattered across email, folders and phones. readyfolder turns a checklist into one tidy, dated folder and shows at a glance what is recorded, missing, expiring soon or expired, without uploading anything anywhere.

## Features

- **Deterministic rule engine**: every item gets exactly one status: `missing`, `valid`, `expiring_soon`, `expired` or `not_applicable`. Also computes a weighted readiness score (core 3, recommended 2, optional 1), a gap list and an expiring-soon list.
- **User-owned rules**: dates, intervals and reminder windows come only from the user or from user-editable pack defaults. Conditional items (`appliesWhen`) and a per-item "not applicable" switch are supported.
- **Pluggable JSON rule packs**: validated against [`schemas/rule-pack.schema.json`](schemas/rule-pack.schema.json) (JSON Schema 2020-12, Ajv). Import, edit and export your own packs. Ships with one original synthetic example: [`rule-packs/example-uk-property-readiness.json`](rule-packs/example-uk-property-readiness.json).
- **One-click synthetic demo**: "Load synthetic demo property" fills a fictional example showing every status.
- **Local attachments**: PDF, PNG and JPEG via the browser File API, checked by size (5 MB) and magic bytes. Never uploaded.
- **Browser-only export**: a dated ZIP folder containing `SUMMARY.json`, `READINESS-REPORT.md`, `MANIFEST.txt`, `rule-pack.json` and your attachments; plus a print-styled report you save as PDF from the browser's print dialog.
- **Optional BYOK AI gap check** (off by default): uses your own Anthropic (Claude) or xAI (Grok) key, held in memory only. Sends only a redacted summary that you preview first. Includes an offline "Simulate AI review (synthetic)" mode that needs no key.
- **Local persistence**: IndexedDB only, with "session only" mode and "Wipe all data".

## Architecture

```mermaid
flowchart LR
  P["Rule pack JSON<br/>(bundled example or user import)"] -->|pre-compiled Ajv validator| V["Schema validation"]
  V --> E["Deterministic engine<br/>(pure TypeScript)"]
  A["Answers + local attachments<br/>(IndexedDB, browser only)"] --> E
  E --> R["Readiness report<br/>statuses, score, gaps"]
  R --> Z["ZIP folder<br/>(fflate, in browser)"]
  R --> PDF["Print-to-PDF view"]
  R -.->|optional, redacted + previewed| AI["User's own AI provider key<br/>(memory only)"]
```

Architecture decisions: [ADR-001 local-first, zero backend](docs/adr/001-local-first-zero-backend.md), [ADR-002 deterministic rules plus optional BYOK AI](docs/adr/002-deterministic-rules-plus-byok.md), [ADR-003 Apache-2.0, permissive dependencies, clean-room content](docs/adr/003-apache2-permissive-clean-room.md). The original design notes are in [BLUEPRINT.md](BLUEPRINT.md).

## Security and privacy model

- 100% static. No backend, database, accounts, cookies, analytics or telemetry.
- Strict Content Security Policy via `<meta>`: `script-src 'self'`, `style-src 'self'`, no inline scripts, no `unsafe-eval`, `object-src 'none'`. The Ajv validator is pre-compiled at build time so no `eval` is needed.
- Network: the app makes no requests after loading, except the optional BYOK call, which goes directly from your browser to the provider you chose (`api.anthropic.com` or `api.x.ai`, the only external hosts allowed by the CSP).
- API keys live only in React state. They are never written to localStorage, sessionStorage, IndexedDB, cookies or the URL, and never logged.
- No `dangerouslySetInnerHTML`, `innerHTML` or `eval` (enforced by ESLint).
- Imported packs are schema-validated, reject unknown keys and are size-limited to 5 MB.
- See [SECURITY.md](SECURITY.md) and [PRIVACY.md](PRIVACY.md).

## Clean-room content

This project contains no government data, no Crown Copyright material, no copied statutory text or citations, and no calls to any government system or API. It hard-codes no official fees or deadlines. The example rule pack is an original synthetic checklist written in the project's own words. `npm run check:clean-room` enforces this in CI.

## Quick start

```bash
npm ci
npm run dev        # local dev server
npm run build      # static site in dist/ (relative base, works on GitHub Pages or any static host)
npm run preview    # serve dist/ locally
```

Checks:

```bash
npm run typecheck
npm run lint
npm test
npm run check:clean-room
npm run check:licences
```

## Tests and evaluation

The Vitest suite covers:

| Suite | What it proves |
| --- | --- |
| `tests/engine.test.ts` | Statuses, `appliesWhen`, expiry from entered dates, expiry computed from issue date plus user interval, reminder-window boundaries, determinism |
| `tests/dates.test.ts` | Calendar maths, leap days, month-end clamping, property-based check (fast-check) |
| `tests/schema.test.ts` | Bundled packs validate; invalid, unknown-key and oversized packs are rejected |
| `tests/golden.test.ts` | 11 synthetic scenarios with checked-in expected scores, statuses and gap lists |
| `tests/zip.test.ts` | ZIP folder structure, `SUMMARY.json`, `READINESS-REPORT.md`, `MANIFEST.txt`, path sanitising, attachment magic-byte checks |
| `tests/byok-redaction.test.ts` | PII, notes, file names and keys are stripped from the AI payload; key only in a header; no logging |
| `tests/ui.test.tsx` | Demo load, status filter, BYOK preview and simulation, forget key (jsdom) |

## Deploying to GitHub Pages

`.github/workflows/pages.yml` builds and deploys `dist/` when Pages is enabled with **Settings → Pages → Source: GitHub Actions**. `.github/workflows/ci.yml` runs typecheck, lint, tests, the clean-room guard, the licence audit and the build.

## Licence

[Apache-2.0](LICENSE) © 2026 Dhiraj Tiwari. Contributions need a Developer Certificate of Origin sign-off; see [CONTRIBUTING.md](CONTRIBUTING.md).
