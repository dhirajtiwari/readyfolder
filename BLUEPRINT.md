# Blueprint: Local-first Evidence Pack & Readiness Checklist Engine

Status: draft for Dhiraj's review. Personal, unpaid, non-commercial open-source project. Nothing has been pushed to GitHub.

## 0. Content rule (read first)

This project contains **no government data, no Crown Copyright material, no copied statutory text or citations, and no government API calls**. It does not hard-code any official fees, deadlines or requirements. Every rule pack is either an original synthetic example written by the project in its own words or a pack the user writes. Users check official requirements themselves and edit the pack to match.

## 1. Repo name options (none use "GOV.UK", "HMRC", "Official" or any public-body name)

1. **readyfolder**: recommended. Plain, memorable, says what it does (one folder, ready).
2. **proofpack-local**
3. **evidence-kit-engine**

Before publishing, search GitHub, npm and the UK IPO / EUIPO trade mark registers for clashes with the chosen name.

## 2. System architecture

- **App:** Vite + React + TypeScript, built to static files and hosted on GitHub Pages. No server, database, accounts, cookies, analytics or telemetry.
- **Core engine:** a pure TypeScript package (`packages/engine`) with no DOM access. Input is a rule pack plus the user's answers. Output is a readiness report (complete / missing / expiring / not applicable) and its sorted reasons. The same input always gives the same output.
- **Rule packs:** JSON files validated against `schemas/rule-pack.schema.json` (at runtime with Zod schemas generated from or kept in step with the JSON Schema). Users can import, edit and export their own packs.
- **Local storage of answers:** IndexedDB in the browser only, with a one-click "wipe everything". There is an optional "session only" mode that keeps nothing on the device.
- **Attachments:** PDF, PNG or JPEG kept in the browser (IndexedDB), never uploaded.
- **Export:** a client-side ZIP (fflate, MIT) containing `index.html` summary + attachments + `answers.json`, and a print-styled HTML page the user saves as PDF through the browser's print dialog. No PDF server.
- **Optional BYOK gap-checker:** off by default. The user pastes their own Claude or Grok API key. The key stays in a React ref in memory only: it is never put in localStorage, IndexedDB, the URL or logs, and it is cleared on tab close or a "forget key" click. Only a redacted summary is sent (item labels and complete/missing status; no names, addresses, amounts or files), and the user previews the payload before sending. AI output is shown as "suggestions" and never changes the deterministic result.

```
[Rule pack JSON] --Zod--> [Engine (pure TS)] --> [Readiness report]
       ^                         ^                      |
[User edits pack]      [Answers in IndexedDB]   [ZIP / print-to-PDF export]
                                                        |
                              (optional) redacted summary -> user's own AI key
```

## 3. Architecture Decision Records

**ADR-001 Zero-backend, local-first.** Context: the documents are personal and sensitive. Decision: static site, all processing in the browser. Consequences: no data-controller role for the maintainer, almost no attack surface, free hosting and zero ops. Trade-off: no sync between devices (users move data with export/import).

**ADR-002 Deterministic rules first, optional BYOK AI.** Context: users need repeatable, explainable results, and LLMs can be wrong. Decision: a deterministic engine decides status and AI is an opt-in advisory layer using the user's own key. Consequences: tests can prove behaviour, the project pays no runtime AI costs, no provider terms are breached by reselling access, and AI output is clearly labelled as advisory.

**ADR-003 Apache-2.0 with permissive-only dependencies.** Context: it should be safe for anyone to reuse, with clear liability limits. Decision: Apache-2.0 (AS IS, no warranty, patent grant) and dependencies limited to MIT, Apache-2.0, BSD-2/3, ISC or OFL (fonts), enforced in CI by a licence checker. No GPL/AGPL/LGPL, no unlicensed or scraped data, and no third-party or government content in packs.

## 4. File tree

```
readyfolder/
├─ LICENSE  NOTICE  DISCLAIMER.md  PRIVACY.md  SECURITY.md  CONTRIBUTING.md  README.md
├─ docs/
│  ├─ adr/ADR-001-local-first.md  ADR-002-deterministic-plus-byok.md  ADR-003-licensing.md
│  ├─ architecture.md  threat-model.md  rule-pack-authoring.md
├─ schemas/rule-pack.schema.json
├─ rule-packs/example-uk-property-readiness.json
├─ packages/engine/
│  ├─ src/{schema.ts, evaluate.ts, conditions.ts, expiry.ts, report.ts, index.ts}
│  └─ test/{evaluate.test.ts, expiry.test.ts, properties.test.ts, golden/*.json}
├─ apps/web/
│  ├─ index.html  vite.config.ts
│  ├─ public/_headers (CSP reference)  public/fonts/ (OFL only)
│  └─ src/{main.tsx, App.tsx, store/idb.ts, export/zip.ts, export/print.tsx,
│          byok/client.ts, byok/redact.ts, components/*, styles/*}
├─ evals/{byok-redaction.test.ts, ai-suggestion-cases/*.json, run-evals.ts}
├─ e2e/{checklist.spec.ts, export.spec.ts, no-network.spec.ts}
├─ .github/{dependabot.yml, CODEOWNERS, PULL_REQUEST_TEMPLATE.md,
│          workflows/{ci.yml, codeql.yml, pages.yml, licence-check.yml}}
├─ package.json  pnpm-lock.yaml  tsconfig.base.json  .nvmrc  .editorconfig
```

## 5. Security hardening checklist

- [ ] CSP via `<meta http-equiv>` (GitHub Pages cannot set headers): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' https://api.anthropic.com https://api.x.ai; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. Leave the AI hosts out of connect-src if BYOK is disabled at build time.
- [ ] Validate every imported pack and answers file with Zod (strict, no unknown keys, size limits). Reject files over 5 MB and check attachment MIME types by magic bytes.
- [ ] No `dangerouslySetInnerHTML`, `eval`, `new Function` or `innerHTML` (enforced by an ESLint rule). All user text is rendered as React text, and the export HTML is escaped.
- [ ] Keep BYOK keys in memory only. A unit test asserts that the key never reaches storage, the URL or console. The payload is redacted and previewed before sending.
- [ ] No third-party scripts, CDNs, fonts from Google, analytics or trackers. Everything is self-hosted.
- [ ] Commit the lockfile and run `pnpm install --frozen-lockfile` in CI. Pin GitHub Actions by commit SHA.
- [ ] Turn on Dependabot (npm + actions), CodeQL (JS/TS), GitHub secret scanning and push protection.
- [ ] Protect the main branch: PRs, passing CI, a DCO sign-off check and signed commits (recommended).
- [ ] CI licence check fails on any dependency that is not MIT, Apache-2.0, BSD, ISC or OFL.
- [ ] An e2e "no-network" test confirms the app makes zero requests after load, unless BYOK is used.

## 6. Test and AI-eval plan

- **Unit (Vitest):** condition logic (appliesWhen), missing/complete/expiring status, expiry maths with user dates, report ordering.
- **Property-based (fast-check, MIT):** for any valid pack and answers, evaluation is deterministic, never throws, and every item ends up with exactly one status.
- **Schema:** every pack in `rule-packs/` validates, and fuzzed invalid packs are rejected.
- **Golden fixtures:** 10 or more synthetic properties (fictional addresses such as "1 Example Street") with expected reports checked in, so a diff fails CI.
- **E2E (Playwright, Apache-2.0):** fill the checklist, attach a file, export a ZIP and check its contents. Check that wipe clears IndexedDB, and that there are no network calls.
- **AI evals (BYOK, run manually with your own key):** the redaction test proves no sensitive fields leave the device. Fixed synthetic cases score whether suggestions stay on topic and are labelled as advisory. The results go into `evals/README.md`.
- **Coverage target:** 90% or more on `packages/engine`.

## 7. Seven-day build and GitHub/CV launch checklist

- **Day 1:** monorepo scaffold, CI, licence check, CodeQL and Dependabot. Engine types plus Zod schema.
- **Day 2:** engine evaluate, conditions and expiry, with unit and property tests and golden fixtures.
- **Day 3:** web UI: load the example pack, checklist screens, IndexedDB store and wipe.
- **Day 4:** attachments, ZIP export, print-to-PDF page, pack import/export and the pack editor.
- **Day 5:** BYOK gap-checker with redaction preview, CSP, no-network e2e and a threat model doc.
- **Day 6:** README (problem, architecture diagram, ADRs, test and eval numbers, "built by steering Claude Code" section), a 90-second demo GIF on synthetic data, and the legal files' banner in the app.
- **Day 7:** GitHub Pages deploy, tag v0.1.0, a repo description and topics, and a 2-line CV bullet linking the demo and repo. A LinkedIn post about the engineering, not about any official scheme.
