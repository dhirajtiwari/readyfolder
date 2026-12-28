// Rule-pack validation against schemas/rule-pack.schema.json (JSON Schema 2020-12) with Ajv,
// plus a few structural checks the JSON Schema cannot express (unique ids, known condition fields).
// The validator is pre-compiled from schemas/rule-pack.schema.json by scripts/precompile-schema.mjs,
// because Ajv's runtime compiler needs eval, which the strict Content Security Policy forbids.
import type { ErrorObject } from 'ajv';
import validateFn from './generated/rule-pack.validator.js';
import type { RulePack } from './types';

export const MAX_PACK_BYTES = 5 * 1024 * 1024;

export interface PackValidation {
  ok: boolean;
  errors: string[];
  pack?: RulePack;
}

function formatError(e: ErrorObject): string {
  const where = e.instancePath || '/';
  const extra = e.keyword === 'additionalProperties' ? ` (${String((e.params as { additionalProperty?: string }).additionalProperty)})` : '';
  return `${where}: ${e.message ?? 'invalid'}${extra}`;
}

export function structuralErrors(pack: RulePack): string[] {
  const errors: string[] = [];
  const sectionIds = new Set<string>();
  const itemIds = new Set<string>();
  const fieldIds = new Set<string>();
  for (const s of pack.sections) {
    if (sectionIds.has(s.id)) errors.push(`Duplicate section id "${s.id}"`);
    sectionIds.add(s.id);
    for (const it of s.items) {
      if (itemIds.has(it.id)) errors.push(`Duplicate item id "${it.id}"`);
      itemIds.add(it.id);
      const local = new Set<string>();
      for (const f of it.fields) {
        if (local.has(f.id)) errors.push(`Duplicate field id "${f.id}" in item "${it.id}"`);
        local.add(f.id);
        fieldIds.add(f.id);
      }
    }
  }
  for (const s of pack.sections) {
    for (const it of s.items) {
      if (it.appliesWhen && !fieldIds.has(it.appliesWhen.field)) {
        errors.push(`Item "${it.id}" has appliesWhen on unknown field "${it.appliesWhen.field}"`);
      }
    }
  }
  return errors;
}

export function validateRulePack(data: unknown): PackValidation {
  if (!validateFn(data)) {
    return { ok: false, errors: (validateFn.errors ?? []).map(formatError) };
  }
  const pack = data as unknown as RulePack;
  const structural = structuralErrors(pack);
  if (structural.length) return { ok: false, errors: structural };
  return { ok: true, errors: [], pack };
}

/** Parse a JSON text (e.g. from an imported file) with a size limit, then validate. */
export function parseRulePackText(text: string): PackValidation {
  if (new TextEncoder().encode(text).length > MAX_PACK_BYTES) {
    return { ok: false, errors: [`File is larger than ${MAX_PACK_BYTES / (1024 * 1024)} MB`] };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['File is not valid JSON'] };
  }
  return validateRulePack(data);
}
