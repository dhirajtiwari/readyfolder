// Browser-only ZIP export using fflate (MIT). Nothing is uploaded.
import { strToU8, zipSync } from 'fflate';
import { buildReportMarkdown, buildSummary, DISCLAIMER_SHORT } from '../engine/report';
import type { Answers, ReadinessReport, RulePack } from '../engine/types';
import { safeFileName } from './files';

export interface ExportAttachment {
  itemId: string;
  name: string;
  bytes: Uint8Array;
  synthetic?: boolean;
}

export interface ZipResult {
  fileName: string;
  folder: string;
  bytes: Uint8Array;
  entries: string[];
}

/** Minimal one-page PDF used as a placeholder for synthetic demo attachments. */
export function syntheticPlaceholderPdf(label: string): Uint8Array {
  const text = `SYNTHETIC PLACEHOLDER - ${label.replace(/[()\\]/g, '')}`.slice(0, 80);
  const stream = `BT /F1 14 Tf 50 760 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(pdf);
}

export function buildManifest(folder: string, entries: { path: string; size: number }[], report: ReadinessReport): string {
  const lines = [
    `readyfolder export manifest`,
    `Folder: ${folder}`,
    `Evaluated as of: ${report.asOfDate}`,
    `Readiness score: ${report.score}/100`,
    `Files: ${entries.length}`,
    '',
    'Path\tBytes',
  ];
  for (const e of entries) lines.push(`${e.path}\t${e.size}`);
  lines.push('', DISCLAIMER_SHORT, '');
  return lines.join('\n');
}

export function buildExportZip(
  pack: RulePack,
  answers: Answers,
  report: ReadinessReport,
  attachments: ExportAttachment[],
): ZipResult {
  const date = answers.asOfDate;
  const folder = `readyfolder-${pack.pack.id}-${date}`;
  const files: Record<string, Uint8Array> = {};

  files[`${folder}/SUMMARY.json`] = strToU8(JSON.stringify(buildSummary(pack, answers, report), null, 2) + '\n');
  files[`${folder}/READINESS-REPORT.md`] = strToU8(buildReportMarkdown(pack, report));
  files[`${folder}/rule-pack.json`] = strToU8(JSON.stringify(pack, null, 2) + '\n');

  const used = new Set<string>();
  for (const a of attachments) {
    const item = safeFileName(a.itemId);
    const name = safeFileName(a.name);
    let path = `${folder}/attachments/${item}/${name}`;
    let n = 1;
    while (used.has(path)) {
      const dot = name.lastIndexOf('.');
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      path = `${folder}/attachments/${item}/${stem}-${n}${ext}`;
      n += 1;
    }
    used.add(path);
    files[path] = a.bytes;
  }

  const listed = Object.keys(files)
    .sort()
    .map((p) => ({ path: p.slice(folder.length + 1), size: files[p].length }));
  files[`${folder}/MANIFEST.txt`] = strToU8(buildManifest(folder, listed, report));

  const bytes = zipSync(files, { level: 6 });
  return { fileName: `${folder}.zip`, folder, bytes, entries: Object.keys(files).sort() };
}
