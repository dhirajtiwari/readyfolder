# Security Policy

## Security model

- 100% static, client-side app. No backend, database, accounts or server-side code.
- User data stays in the browser (IndexedDB) and can be wiped at any time.
- A strict Content Security Policy is used: no third-party scripts, no inline script, and `object-src 'none'`.
- All imported files are schema-validated (Zod, strict) and size-limited. User text is never rendered as raw HTML.
- Optional BYOK AI keys are kept in memory only (never stored, logged or put in URLs). Requests go directly from the browser to the provider the user chooses, with a redacted payload the user previews.
- Supply chain: committed lockfile, frozen installs, SHA-pinned GitHub Actions, Dependabot, CodeQL, secret scanning, and a permissive-licence check in CI.

## Supported versions

| Version | Supported |
| --- | --- |
| Latest release on `main` | Yes |
| Older releases | No. Please upgrade. |

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub's **"Report a vulnerability"** (Security Advisories) on this repository. Include the steps to reproduce, the affected version and the impact.

- Acknowledgement: within 7 days (best effort; this is a volunteer project).
- We aim to confirm and fix valid issues within 30 days, and to credit reporters who want to be credited.
- Please give us reasonable time to fix before disclosure. Never test with real personal data, and never against other people's devices.
