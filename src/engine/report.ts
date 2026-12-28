// Human-readable report rendering (Markdown) and the machine-readable summary.
import type { Answers, ReadinessReport, RulePack, ItemStatus, Importance } from './types';

export const DISCLAIMER_SHORT =
  'Organisational aid only. Not legal, tax, financial, regulatory or professional advice. ' +
  'Independent and unofficial: not affiliated with any government department, public body or regulator. ' +
  'Check current requirements yourself with the relevant official sources or a qualified adviser.';

export const STATUS_LABEL: Record<ItemStatus, string> = {
  missing: 'Missing',
  valid: 'Valid',
  expiring_soon: 'Expiring soon',
  expired: 'Expired',
  not_applicable: 'Not applicable',
};

export const OPTIONAL_UNSET_LABEL = 'Optional (not set)';
export const NO_EXPIRY_LABEL = 'Valid (no expiry date set)';

/**
 * Badge / report wording for a result. Engine statuses are unchanged; this only makes the
 * presentation clearer: a blank optional item reads "Optional (not set)" instead of "Missing",
 * and a valid item that tracks expiry but has no expiry date, next-due date or interval reads
 * "Valid (no expiry date set)" so nobody assumes expiry was checked.
 */
export function displayStatusLabel(
  r: { status: ItemStatus; importance: Importance },
  opts: { tracksExpiry?: boolean; expiryDate?: string | null } = {},
): string {
  if (r.status === 'missing' && r.importance === 'optional') return OPTIONAL_UNSET_LABEL;
  if (r.status === 'valid' && opts.tracksExpiry && (opts.expiryDate ?? null) === null) return NO_EXPIRY_LABEL;
  return STATUS_LABEL[r.status];
}

export interface SummaryJson {
  generator: string;
  generatedFor: string;
  disclaimer: string;
  pack: { id: string; title: string; version: string; origin: string };
  report: ReadinessReport;
  answers: Answers;
}

export function buildSummary(pack: RulePack, answers: Answers, report: ReadinessReport): SummaryJson {
  return {
    generator: 'readyfolder (local-first, runs in your browser)',
    generatedFor: answers.asOfDate,
    disclaimer: DISCLAIMER_SHORT,
    pack: { id: pack.pack.id, title: pack.pack.title, version: pack.pack.version, origin: pack.pack.origin },
    report,
    answers,
  };
}

function mdCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function buildReportMarkdown(pack: RulePack, report: ReadinessReport): string {
  const lines: string[] = [];
  lines.push(`# Readiness report: ${pack.pack.title}`, '');
  lines.push(`> ${DISCLAIMER_SHORT}`, '');
  lines.push(`- Evaluated as of: ${report.asOfDate}`);
  lines.push(`- Reminder window: ${report.reminderLeadDays} day(s)`);
  lines.push(`- Readiness score: **${report.score}/100**`);
  lines.push(
    `- Valid: ${report.counts.valid} | Expiring soon: ${report.counts.expiring_soon} | Expired: ${report.counts.expired} | Missing: ${report.counts.missing} | Not applicable: ${report.counts.not_applicable}`,
    '',
  );
  lines.push('## Gaps (core or recommended items that are missing or expired)', '');
  if (report.gaps.length === 0) lines.push('None.', '');
  else {
    for (const g of report.gaps) lines.push(`- ${g.label} (${g.importance}): ${STATUS_LABEL[g.status]}`);
    lines.push('');
  }
  lines.push('## Expiring soon', '');
  if (report.expiringSoon.length === 0) lines.push('None.', '');
  else {
    for (const e of report.expiringSoon) lines.push(`- ${e.label}: ${e.expiryDate ?? ''} (${e.daysUntilExpiry ?? ''} day(s))`);
    lines.push('');
  }
  for (const s of pack.sections) {
    lines.push(`## ${s.title}`, '');
    lines.push('| Item | Importance | Status | Expiry / next due | Files | Notes |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const it of s.items) {
      const r = report.items.find((x) => x.itemId === it.id);
      if (!r) continue;
      lines.push(
        `| ${mdCell(r.label)} | ${r.importance} | ${displayStatusLabel(r, { tracksExpiry: !!it.expiry?.tracksExpiry, expiryDate: r.expiryDate })} | ${r.expiryDate ?? ''} | ${r.attachmentCount} | ${mdCell(r.reasons.join('; '))} |`,
      );
    }
    lines.push('');
  }
  lines.push('---', '', DISCLAIMER_SHORT, '');
  return lines.join('\n');
}
