# Privacy

**Short version: this project collects nothing.**

- **No personal data collected.** The maintainers do not receive, see or store anything you type or attach. There is no server, database or account system.
- **No cookies, analytics, trackers or telemetry.** The site loads no third-party scripts, fonts or pixels.
- **Everything stays in your browser.** Your answers and attachments are stored only on your device (browser IndexedDB), or not at all if you choose session-only mode. You can delete everything with the "Wipe all data" button or by clearing your browser's site data.
- **Exports are yours.** ZIP and print/PDF exports are created on your device and saved wherever you choose.
- **Hosting.** The static files are served by GitHub Pages. GitHub may process standard technical data such as IP addresses to deliver web pages, under GitHub's own privacy statement. The project receives none of it.

## Optional bring-your-own-key (BYOK) AI suggestions

Off by default. If you turn it on:

- You paste **your own** API key for a provider you choose (e.g. Anthropic Claude or xAI Grok).
- The key is held **in memory only**. It is never written to local storage, IndexedDB, cookies or the URL, and never logged. It is forgotten when you close the tab or click "Forget key".
- Your browser sends a **redacted summary** (checklist item labels and their done/missing status, with no names, addresses, amounts or files) **directly to that provider**. You see the exact payload before sending.
- That request is governed by **your** agreement with the provider, not by this project. The project never sees the key or the request.

Questions: open a GitHub issue (do not include personal data).
