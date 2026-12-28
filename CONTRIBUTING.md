# Contributing

Thanks for helping. This is a free, non-commercial, open-source project.

## Ground rules

1. **Original work only.** Contribute only code, text and rule packs that you wrote yourself or that carry a compatible permissive licence.
2. **No government or third-party content.** Do not add government data, Crown Copyright text, copied statutory wording or citations, scraped websites, or proprietary lists, and do not add integrations with any government system or API. Rule packs must be written in your own plain words, with dates, fees and intervals left blank or user-editable.
3. **No real personal data** in issues, fixtures, screenshots or tests. Use synthetic examples (e.g. "1 Example Street").
4. **Permissive dependencies only:** MIT, Apache-2.0, BSD-2/3-Clause or ISC (OFL for fonts). No GPL, AGPL or LGPL. The CI licence check enforces this.
5. **Security first:** no `dangerouslySetInnerHTML`, `eval`, trackers, analytics or third-party CDNs. Never store or log API keys.

## Developer Certificate of Origin (DCO)

All commits must be signed off to certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/): that you wrote the contribution or otherwise have the right to submit it under this project's licence.

Add a sign-off line to every commit:

```
git commit -s -m "Your message"
# adds: Signed-off-by: Your Name <you@example.com>
```

Pull requests without a sign-off on every commit will not be merged. By contributing, you agree that your contribution is licensed under the Apache License 2.0.

## Workflow

1. Fork, then create a branch from `main`.
2. `npm ci`, then `npm test`, `npm run lint` and `npm run build`.
3. Add or update tests (and golden fixtures for engine changes).
4. Open a PR describing what changed and why. CI must pass.

## Code of conduct

Be respectful and constructive. Harassment is not tolerated, and the maintainers may remove content or contributors who break this.
