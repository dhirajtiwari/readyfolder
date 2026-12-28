// Deterministic readiness evaluator.
// Same pack + same answers + same asOfDate always gives the same report.
// All dates and intervals come from the user (or user-editable pack defaults); nothing is hard-coded as a requirement.
import { addMonths, daysBetween, isIsoDate } from './dates';
import type {
  Answers,
  FieldDef,
  FieldValue,
  Importance,
  ItemAnswer,
  ItemDef,
  ItemResult,
  ItemStatus,
  ReadinessReport,
  RulePack,
} from './types';

export const IMPORTANCE_WEIGHT: Record<Importance, number> = { core: 3, recommended: 2, optional: 1 };
export const DEFAULT_REMINDER_LEAD_DAYS = 30;

const EXPIRY_FIELD = /(due|expir|renewal)/i;

export function emptyAnswers(pack: RulePack, asOfDate: string): Answers {
  const lead = pack.userEditableDefaults?.reminderLeadDays;
  return {
    asOfDate,
    reminderLeadDays: typeof lead === 'number' ? lead : DEFAULT_REMINDER_LEAD_DAYS,
    items: {},
  };
}

function isAnswered(field: FieldDef, v: FieldValue | undefined): boolean {
  if (v === undefined || v === null) return false;
  if (field.type === 'boolean') return typeof v === 'boolean';
  if (field.type === 'number' || field.type === 'money') return typeof v === 'number' && Number.isFinite(v);
  if (field.type === 'date') return isIsoDate(v);
  return typeof v === 'string' && v.trim().length > 0;
}

/** Index every answered field value across all items, so appliesWhen can look up e.g. hasGasSupply. */
function fieldIndex(pack: RulePack, answers: Answers): Map<string, FieldValue> {
  const idx = new Map<string, FieldValue>();
  for (const s of pack.sections) {
    for (const it of s.items) {
      const a = answers.items[it.id];
      if (!a) continue;
      for (const f of it.fields) {
        const v = a.values?.[f.id];
        if (isAnswered(f, v) && !idx.has(f.id)) idx.set(f.id, v as FieldValue);
      }
    }
  }
  return idx;
}

/** Index every field definition by id, so condition messages can use the human label instead of the internal id. */
function fieldDefIndex(pack: RulePack): Map<string, FieldDef> {
  const idx = new Map<string, FieldDef>();
  for (const s of pack.sections) {
    for (const it of s.items) {
      for (const f of it.fields) if (!idx.has(f.id)) idx.set(f.id, f);
    }
  }
  return idx;
}

function humanValue(v: string | boolean | number): string {
  if (v === true) return 'Yes';
  if (v === false) return 'No';
  return String(v);
}

/** e.g. Only applies when "Does the property have a gas supply?" is Yes */
export function describeCondition(
  cond: { field: string; equals: string | boolean | number },
  fieldDefs?: Map<string, FieldDef>,
): string {
  const label = fieldDefs?.get(cond.field)?.label ?? cond.field;
  return `Only applies when "${label}" is ${humanValue(cond.equals)}`;
}

function dateFields(item: ItemDef): FieldDef[] {
  return item.fields.filter((f) => f.type === 'date');
}

export function resolveExpiry(
  item: ItemDef,
  answer: ItemAnswer | undefined,
): { date: string | null; source: ItemResult['expirySource']; intervalMonths: number | null } {
  if (!item.expiry?.tracksExpiry) return { date: null, source: null, intervalMonths: null };
  const values = answer?.values ?? {};
  const dates = dateFields(item);
  const explicit = dates.find((f) => EXPIRY_FIELD.test(f.id) && isIsoDate(values[f.id]));
  const userInterval = answer?.intervalMonths;
  const interval =
    typeof userInterval === 'number' && Number.isInteger(userInterval) && userInterval > 0
      ? userInterval
      : typeof item.expiry.defaultIntervalMonths === 'number'
        ? item.expiry.defaultIntervalMonths
        : null;
  if (explicit) return { date: values[explicit.id] as string, source: 'entered', intervalMonths: interval };
  const issued = dates.find((f) => !EXPIRY_FIELD.test(f.id) && isIsoDate(values[f.id]));
  if (issued && interval) {
    return { date: addMonths(values[issued.id] as string, interval), source: 'computed_from_interval', intervalMonths: interval };
  }
  return { date: null, source: null, intervalMonths: interval };
}

function presence(item: ItemDef, answer: ItemAnswer | undefined): { present: boolean; reasons: string[] } {
  const values = answer?.values ?? {};
  const attachments = item.attachment?.allowed === false ? 0 : (answer?.attachments?.length ?? 0);
  const reasons: string[] = [];

  const requiredMissing = item.fields.filter((f) => f.required && !isAnswered(f, values[f.id]));
  if (requiredMissing.length) {
    reasons.push(`Required: ${requiredMissing.map((f) => f.label).join(', ')}`);
    return { present: false, reasons };
  }

  switch (item.kind) {
    case 'confirmation': {
      const bools = item.fields.filter((f) => f.type === 'boolean');
      const confirmed = bools.length ? bools.every((f) => values[f.id] === true) : item.fields.some((f) => isAnswered(f, values[f.id]));
      if (!confirmed) reasons.push('Not confirmed yet');
      return { present: confirmed, reasons };
    }
    case 'note': {
      const has = item.fields.some((f) => isAnswered(f, values[f.id]));
      if (!has) reasons.push('No notes entered');
      return { present: has, reasons };
    }
    case 'date': {
      const has = dateFields(item).some((f) => isIsoDate(values[f.id]));
      if (!has) reasons.push('No date entered');
      return { present: has, reasons };
    }
    case 'document': {
      const anyField = item.fields.some((f) => isAnswered(f, values[f.id]));
      if (attachments > 0 || anyField) return { present: true, reasons };
      reasons.push('No document attached and no details entered');
      return { present: false, reasons };
    }
    case 'record':
    default: {
      const anyField = item.fields.some((f) => isAnswered(f, values[f.id]));
      if (attachments > 0 || anyField) return { present: true, reasons };
      reasons.push('No details entered');
      return { present: false, reasons };
    }
  }
}

export function evaluateItem(
  item: ItemDef,
  sectionId: string,
  answer: ItemAnswer | undefined,
  ctx: { asOfDate: string; reminderLeadDays: number; fields: Map<string, FieldValue>; fieldDefs?: Map<string, FieldDef> },
): ItemResult {
  const base = {
    itemId: item.id,
    sectionId,
    label: item.label,
    kind: item.kind,
    importance: item.importance,
    attachmentCount: answer?.attachments?.length ?? 0,
  };
  const na = (reason: string): ItemResult => ({
    ...base,
    status: 'not_applicable',
    reasons: [reason],
    expiryDate: null,
    expirySource: null,
    daysUntilExpiry: null,
    countsTowardScore: false,
  });

  if (answer?.notApplicable) return na('Marked not applicable by you');
  if (item.appliesWhen) {
    const v = ctx.fields.get(item.appliesWhen.field);
    if (v !== undefined && v !== item.appliesWhen.equals) {
      return na(describeCondition(item.appliesWhen, ctx.fieldDefs));
    }
  }

  const p = presence(item, answer);
  if (!p.present) {
    return {
      ...base,
      status: 'missing',
      reasons: p.reasons,
      expiryDate: null,
      expirySource: null,
      daysUntilExpiry: null,
      countsTowardScore: true,
    };
  }

  const reasons: string[] = [];
  let status: ItemStatus = 'valid';
  const exp = resolveExpiry(item, answer);
  let daysUntil: number | null = null;
  if (item.expiry?.tracksExpiry) {
    if (exp.date) {
      daysUntil = daysBetween(ctx.asOfDate, exp.date);
      const src = exp.source === 'computed_from_interval' ? ` (worked out from your ${exp.intervalMonths}-month interval)` : '';
      if (daysUntil < 0) {
        status = 'expired';
        reasons.push(`Date ${exp.date} passed ${-daysUntil} day(s) ago${src}`);
      } else if (daysUntil <= ctx.reminderLeadDays) {
        status = 'expiring_soon';
        reasons.push(`Date ${exp.date} is in ${daysUntil} day(s), within your ${ctx.reminderLeadDays}-day reminder window${src}`);
      } else {
        reasons.push(`Date ${exp.date} is in ${daysUntil} day(s)${src}`);
      }
    } else {
      reasons.push('Valid (no expiry date set): no next-due or expiry date or interval entered, so expiry is not checked');
    }
  }
  if (item.kind === 'document' && item.attachment?.allowed !== false && base.attachmentCount === 0) {
    reasons.push('Details entered but no file attached');
  }
  if (status === 'valid' && reasons.length === 0) reasons.push('Recorded');

  return {
    ...base,
    status,
    reasons,
    expiryDate: exp.date,
    expirySource: exp.source,
    daysUntilExpiry: daysUntil,
    countsTowardScore: true,
  };
}

export function evaluate(pack: RulePack, answers: Answers): ReadinessReport {
  const asOfDate = isIsoDate(answers.asOfDate) ? answers.asOfDate : '1970-01-01';
  const reminderLeadDays =
    Number.isFinite(answers.reminderLeadDays) && answers.reminderLeadDays >= 0 ? Math.floor(answers.reminderLeadDays) : DEFAULT_REMINDER_LEAD_DAYS;
  const fields = fieldIndex(pack, answers);
  const fieldDefs = fieldDefIndex(pack);
  const items: ItemResult[] = [];
  for (const s of pack.sections) {
    for (const it of s.items) {
      items.push(evaluateItem(it, s.id, answers.items[it.id], { asOfDate, reminderLeadDays, fields, fieldDefs }));
    }
  }

  const counts: Record<ItemStatus, number> = { missing: 0, valid: 0, expiring_soon: 0, expired: 0, not_applicable: 0 };
  let earned = 0;
  let possible = 0;
  for (const r of items) {
    counts[r.status] += 1;
    if (!r.countsTowardScore) continue;
    const w = IMPORTANCE_WEIGHT[r.importance];
    possible += w;
    if (r.status === 'valid' || r.status === 'expiring_soon') earned += w;
  }
  const score = possible === 0 ? 100 : Math.round((100 * earned) / possible);

  const gaps = items
    .filter((r) => (r.status === 'missing' || r.status === 'expired') && r.importance !== 'optional')
    .map((r) => ({ itemId: r.itemId, label: r.label, status: r.status, importance: r.importance }));
  const expiringSoon = items
    .filter((r) => r.status === 'expiring_soon')
    .map((r) => ({ itemId: r.itemId, label: r.label, expiryDate: r.expiryDate, daysUntilExpiry: r.daysUntilExpiry }));

  return { packId: pack.pack.id, packTitle: pack.pack.title, asOfDate, reminderLeadDays, score, counts, items, gaps, expiringSoon };
}
