# ADR-002: Deterministic rules first, optional bring-your-own-key AI

Status: accepted

## Context

Users need repeatable, explainable results. Large language models can be wrong, cost money per call, and would require the project to handle other people's API keys or traffic if it proxied them.

## Decision

- A pure, deterministic TypeScript engine decides every item status (`missing`, `valid`, `expiring_soon`, `expired`, `not_applicable`), the readiness score and the gap list. The same rule pack, answers and evaluation date always give the same report.
- Dates and intervals come only from what the user enters or from user-editable pack defaults. The project hard-codes no official deadlines, fees or intervals.
- Rule packs are JSON validated against `schemas/rule-pack.schema.json`. The Ajv validator is pre-compiled at build time so no `eval` is needed under the strict CSP.
- AI is an opt-in advisory layer, off by default. The user supplies their own Anthropic (Claude) or xAI (Grok) API key, which is held only in React state (memory): never in localStorage, sessionStorage, IndexedDB, cookies, the URL or logs.
- Only a redacted summary is sent (item ids, labels, kinds, importance, statuses and expiry dates). Names, addresses, amounts, references, notes, file names and file contents are excluded. The exact payload is previewed before the user clicks "Send to my provider".
- A deterministic offline "Simulate AI review (synthetic)" mode lets anyone inspect the workflow without a key or network.
- AI output is labelled "suggestions (advisory only)" and never changes the deterministic result.

## Consequences

- Tests and golden fixtures can prove behaviour.
- The project pays no runtime AI costs and does not resell access to any AI provider.
- Trade-off: direct browser calls to provider APIs depend on the provider allowing CORS from a static page. The UI explains this and offers the offline simulation.
