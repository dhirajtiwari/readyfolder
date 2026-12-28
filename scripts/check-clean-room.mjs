#!/usr/bin/env node
// Clean-room guard: fails if government domains/text, Crown Copyright notices, statutory citations,
// trackers, or storage of API keys appear in the shipped app or rule packs.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = process.cwd();
const TARGETS = ['src', 'rule-packs', 'schemas', 'index.html', 'public'];
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.json', '.svg', '.txt', '.md']);

const RULES = [
  { name: 'government domain', re: /\b(?:gov\.uk|gov\.scot|gov\.wales|nidirect\.gov\.uk|legislation\.gov\.uk|europa\.eu|usa\.gov|canada\.ca)\b/i },
  { name: 'any .gov domain or URL', re: /https?:\/\/[^\s"']*\.gov\b|\b[a-z0-9-]+\.gov\b/i },
  { name: 'Crown Copyright notice', re: /crown\s+copyright/i },
  { name: 'Open Government Licence', re: /open\s+government\s+licen[cs]e/i },
  { name: 'statutory citation', re: /\b(?:SI|S\.I\.)\s*\d{4}\/\d+\b|\bUKSI\b|\b\d{4}\s+c\.\s*\d+\b|\bsection\s+\d+[A-Z]?\s+of\s+the\s+[A-Z][a-z]+\s+(?:Act|Regulations)\b/ },
  { name: 'official-status claim', re: /\bofficial\s+(?:government|landlord\s+database|register)\b/i },
  { name: 'tracker / analytics', re: /google-analytics|googletagmanager|gtag\(|segment\.com|mixpanel|hotjar|plausible\.io|facebook\.net|doubleclick/i },
  { name: 'third-party CDN', re: /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs\.cloudflare/i },
  { name: 'web storage API', re: /\b(?:localStorage|sessionStorage)\b/ },
  { name: 'document.cookie', re: /document\.cookie/ },
  { name: 'raw HTML injection', re: /dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\(|new\s+Function\(/ },
];

// Files allowed to mention storage APIs only inside comments? None: keep it strict.

function walk(p, out) {
  if (!existsSync(p)) return out;
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const e of readdirSync(p)) walk(join(p, e), out);
  } else if (TEXT_EXT.has(extname(p))) out.push(p);
  return out;
}

const files = TARGETS.flatMap((t) => walk(join(ROOT, t), []));
const findings = [];
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const r of RULES) if (r.re.test(line)) findings.push(`${relative(ROOT, f)}:${i + 1}: ${r.name}: ${line.trim().slice(0, 140)}`);
  });
}

// Network allow-list: the only external hosts the app may reference are the two optional BYOK provider APIs.
const ALLOWED_HOSTS = new Set(['api.anthropic.com', 'api.x.ai', 'www.w3.org', 'json-schema.org', 'example.invalid']);
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
    if (!ALLOWED_HOSTS.has(m[1].toLowerCase())) findings.push(`${relative(ROOT, f)}: unexpected external host ${m[1]}`);
  }
}

if (findings.length) {
  console.error(`Clean-room guard FAILED (${findings.length} finding(s)):`);
  for (const x of findings) console.error('  ' + x);
  process.exit(1);
}
console.log(`Clean-room guard passed: ${files.length} file(s) scanned in ${TARGETS.join(', ')}; no government domains/text, Crown Copyright, statutory citations, trackers, web storage or raw-HTML usage.`);
