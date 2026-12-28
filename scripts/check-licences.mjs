#!/usr/bin/env node
// Licence audit: every direct dependency (and, with --all, every installed package) must be permissive.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const ALLOWED = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'OFL-1.1', 'CC0-1.0', 'Unlicense', 'BlueOak-1.0.0']);
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const direct = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
const all = process.argv.includes('--all');

function licenseOf(name) {
  const p = join(ROOT, 'node_modules', name, 'package.json');
  if (!existsSync(p)) return null;
  const j = JSON.parse(readFileSync(p, 'utf8'));
  if (typeof j.license === 'string') return j.license;
  if (j.license && typeof j.license === 'object' && j.license.type) return j.license.type;
  if (Array.isArray(j.licenses)) return j.licenses.map((l) => l.type ?? l).join(' OR ');
  return 'UNKNOWN';
}

function acceptable(expr) {
  if (!expr) return false;
  const cleaned = expr.replace(/[()]/g, '').trim();
  if (/\bAND\b/.test(cleaned)) return cleaned.split(/\s+AND\s+/).every((x) => acceptable(x));
  if (/\bOR\b/.test(cleaned)) return cleaned.split(/\s+OR\s+/).some((x) => ALLOWED.has(x.trim()));
  return ALLOWED.has(cleaned);
}

function installedPackages() {
  const nm = join(ROOT, 'node_modules');
  const out = [];
  for (const e of readdirSync(nm)) {
    if (e.startsWith('.')) continue;
    if (e.startsWith('@')) {
      for (const s of readdirSync(join(nm, e))) out.push(`${e}/${s}`);
    } else out.push(e);
  }
  return out;
}

const names = all ? installedPackages() : direct;
const rows = [];
const bad = [];
for (const n of names.sort()) {
  const l = licenseOf(n);
  const ok = l !== null && acceptable(l);
  rows.push({ name: n, license: l ?? 'NOT INSTALLED', ok });
  if (!ok) bad.push(n);
}

const width = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name.padEnd(width)}  ${r.license}`);
console.log(`\nChecked ${rows.length} ${all ? 'installed' : 'direct'} package(s); ${bad.length} not permissive.`);
if (!all) console.log('Project licence: ' + (pkg.license ?? 'MISSING'));
if (bad.length) process.exit(1);
