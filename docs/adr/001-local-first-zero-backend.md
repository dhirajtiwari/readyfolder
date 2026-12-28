# ADR-001: Zero-backend, local-first

Status: accepted

## Context

The documents and details people organise with this tool are personal and sensitive. A hosted backend would make the maintainer responsible for other people's data, add running costs and add attack surface.

## Decision

Ship a static site (Vite + React + TypeScript) that does all processing in the browser and can be hosted on GitHub Pages or any static host.

- No server, database, accounts, cookies, analytics or telemetry.
- Answers and attachments are kept only in the browser's IndexedDB, with a "session only" mode that keeps nothing and a one-click "Wipe all data".
- Attachments are read with the browser File API, checked by size and magic bytes, and never uploaded.
- Exports (ZIP folder, print-to-PDF) are built in the browser.
- A strict Content Security Policy is delivered by `<meta>` tag: scripts and styles only from the same origin, no inline script, `object-src 'none'`.

## Consequences

- The maintainer has no data-controller role for user content.
- Almost no attack surface, free hosting and zero operations.
- Trade-off: no sync between devices. Users move data with export/import (ZIP folder and rule-pack JSON).
