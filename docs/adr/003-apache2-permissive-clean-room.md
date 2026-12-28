# ADR-003: Apache-2.0 with permissive-only dependencies, clean-room content

Status: accepted

## Context

The project should be safe for anyone to reuse, with clear liability limits, and must not carry third-party or government content.

## Decision

- Licence: Apache-2.0 (provided "AS IS", no warranty, patent grant), with `NOTICE`, `DISCLAIMER.md`, `PRIVACY.md` and `SECURITY.md`.
- Dependencies are limited to permissive licences: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, and SIL OFL 1.1 for fonts. No GPL, AGPL or LGPL. `scripts/check-licences.mjs` enforces this on direct dependencies in CI.
- Clean-room content: no government data, no Crown Copyright material, no copied statutory text or citations, no hard-coded official fees or deadlines, and no calls to any government system or API. `scripts/check-clean-room.mjs` fails CI if such content, trackers, third-party CDNs, web storage or raw-HTML injection appear in `src/`, `rule-packs/`, `schemas/` or `index.html`.
- The bundled example rule pack is an original synthetic checklist written in the project's own words. Users write or edit their own packs and verify official requirements themselves.
- Contributions require a Developer Certificate of Origin sign-off (`Signed-off-by`).

## Consequences

- Clear reuse rights and liability limits.
- Licence and content rules are checked automatically on every push and pull request.
