// Builds the strictly redacted payload for the optional BYOK AI gap check.
// Only item ids, labels, kinds, importance, statuses and expiry dates are included.
// Field values (names, addresses, amounts, references, notes), attachment names/bytes and API keys are never included.
import type { ReadinessReport, RulePack } from '../engine/types';

export interface RedactedItem {
  id: string;
  label: string;
  kind: string;
  importance: string;
  status: string;
  expiryDate: string | null;
}

export interface RedactedPayload {
  task: string;
  packTitle: string;
  asOfDate: string;
  score: number;
  items: RedactedItem[];
}

export const REDACTED_TASK =
  'You are reviewing an organisational checklist. Suggest practical next steps to close the gaps, ' +
  'ordered by importance. Do not give legal advice and do not state legal requirements; remind the user to check official sources.';

export function buildRedactedPayload(pack: RulePack, report: ReadinessReport): RedactedPayload {
  return {
    task: REDACTED_TASK,
    packTitle: pack.pack.title,
    asOfDate: report.asOfDate,
    score: report.score,
    items: report.items.map((r) => ({
      id: r.itemId,
      label: r.label,
      kind: r.kind,
      importance: r.importance,
      status: r.status,
      expiryDate: r.expiryDate,
    })),
  };
}

export function payloadPreview(payload: RedactedPayload): string {
  return JSON.stringify(payload, null, 2);
}

/**
 * Defence in depth: confirm none of the user's entered values or attachment names appear in the payload text.
 * Returns the list of leaked values (empty means clean).
 */
export function findLeaks(payloadText: string, sensitiveValues: string[]): string[] {
  const hay = payloadText.toLowerCase();
  return sensitiveValues.filter((v) => v.trim().length >= 3 && hay.includes(v.trim().toLowerCase()));
}
