import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate } from '../src/engine/evaluate';
import { syntheticDemoAnswers } from '../src/engine/demo';
import { buildExportZip, syntheticPlaceholderPdf } from '../src/export/zip';
import { checkAttachment, safeFileName, sniffType } from '../src/export/files';
import type { RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;

describe('ZIP export (browser-only, fflate)', () => {
  const answers = syntheticDemoAnswers('2026-12-28');
  const report = evaluate(pack, answers);
  const attachments = [
    { itemId: 'electrical-check', name: 'synthetic-electrical-report.pdf', bytes: syntheticPlaceholderPdf('electrical') },
    { itemId: 'tenancy-agreement', name: '../../etc/passwd', bytes: syntheticPlaceholderPdf('traversal attempt') },
    { itemId: 'tenancy-agreement', name: 'dup.pdf', bytes: syntheticPlaceholderPdf('a') },
    { itemId: 'tenancy-agreement', name: 'dup.pdf', bytes: syntheticPlaceholderPdf('b') },
  ];
  const zip = buildExportZip(pack, answers, report, attachments);
  const files = unzipSync(zip.bytes);
  const names = Object.keys(files).sort();

  it('uses a dated top-level folder', () => {
    expect(zip.folder).toBe('readyfolder-example-uk-property-readiness-2026-12-28');
    expect(zip.fileName).toBe(zip.folder + '.zip');
    for (const n of names) expect(n.startsWith(zip.folder + '/')).toBe(true);
  });

  it('contains SUMMARY.json, READINESS-REPORT.md and MANIFEST.txt', () => {
    expect(names).toContain(zip.folder + '/SUMMARY.json');
    expect(names).toContain(zip.folder + '/READINESS-REPORT.md');
    expect(names).toContain(zip.folder + '/MANIFEST.txt');
    expect(names).toContain(zip.folder + '/rule-pack.json');
  });

  it('SUMMARY.json has the report, score and disclaimer', () => {
    const s = JSON.parse(strFromU8(files[zip.folder + '/SUMMARY.json']));
    expect(s.report.score).toBe(79);
    expect(s.generatedFor).toBe('2026-12-28');
    expect(s.disclaimer).toMatch(/Not legal/);
    expect(s.answers.items['inventory']).toBeDefined();
    expect(s.pack.id).toBe('example-uk-property-readiness');
  });

  it('READINESS-REPORT.md lists statuses and the disclaimer', () => {
    const md = strFromU8(files[zip.folder + '/READINESS-REPORT.md']);
    expect(md).toContain('# Readiness report');
    expect(md).toContain('79/100');
    expect(md).toContain('Energy certificate');
    expect(md).toContain('Expired');
    expect(md).toMatch(/Not legal/);
  });

  it('MANIFEST.txt lists every other file with its byte size', () => {
    const man = strFromU8(files[zip.folder + '/MANIFEST.txt']);
    for (const n of names) {
      if (n.endsWith('/MANIFEST.txt')) continue;
      const rel = n.slice(zip.folder.length + 1);
      expect(man).toContain(rel + '\t' + files[n].length);
    }
    expect(man).toMatch(/Readiness score: 79\/100/);
  });

  it('sanitises attachment paths (no traversal) and de-duplicates names', () => {
    const att = names.filter((n) => n.includes('/attachments/'));
    expect(att.length).toBe(4);
    for (const n of att) expect(n).not.toContain('..');
    expect(att.some((n) => n.endsWith('/dup.pdf'))).toBe(true);
    expect(att.some((n) => n.endsWith('/dup-1.pdf'))).toBe(true);
  });

  it('is deterministic for the same input', () => {
    const again = buildExportZip(pack, answers, report, attachments);
    expect(Object.keys(unzipSync(again.bytes)).sort()).toEqual(names);
  });
});

describe('attachment checks', () => {
  const pdf = syntheticPlaceholderPdf('x');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);

  it('sniffs PDF, PNG and JPEG by magic bytes', () => {
    expect(sniffType(pdf)).toBe('application/pdf');
    expect(sniffType(png)).toBe('image/png');
    expect(sniffType(jpg)).toBe('image/jpeg');
    expect(sniffType(new TextEncoder().encode('<html>'))).toBeNull();
  });

  it('rejects disguised, empty and disallowed files', () => {
    expect(checkAttachment(new TextEncoder().encode('MZ executable renamed.pdf')).ok).toBe(false);
    expect(checkAttachment(new Uint8Array()).ok).toBe(false);
    expect(checkAttachment(png, ['application/pdf']).ok).toBe(false);
    expect(checkAttachment(pdf, ['application/pdf']).ok).toBe(true);
  });

  it('rejects files over 5 MB', () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(pdf.slice(0, 4));
    expect(checkAttachment(big).error).toMatch(/5 MB/);
  });

  it('safeFileName strips paths and leading dots', () => {
    expect(safeFileName('../../secret.pdf')).toBe('secret.pdf');
    expect(safeFileName('C:\\Users\\a\\b.png')).toBe('b.png');
    expect(safeFileName('...')).toBe('file');
    expect(safeFileName('my file (1).pdf')).toBe('my file _1_.pdf');
  });
});
