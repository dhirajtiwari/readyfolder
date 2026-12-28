import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import schemaJson from '../schemas/rule-pack.schema.json';
import { validateRulePack, parseRulePackText, MAX_PACK_BYTES } from '../src/engine/schema';

describe('rule-pack JSON schema', () => {
  it('schema is JSON Schema draft 2020-12', () => {
    expect(schemaJson.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  });

  it('every bundled rule pack validates against schemas/rule-pack.schema.json', () => {
    const files = readdirSync(join(process.cwd(), 'rule-packs')).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const res = validateRulePack(JSON.parse(readFileSync(join(process.cwd(), 'rule-packs', f), 'utf8')));
      expect(res.errors, f).toEqual([]);
      expect(res.ok, f).toBe(true);
    }
  });

  it('example-uk-property-readiness.json is valid and original-synthetic', () => {
    const res = validateRulePack(packJson);
    expect(res.ok).toBe(true);
    expect(res.pack?.pack.origin).toBe('original-synthetic');
  });

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const mutate = (fn: (p: any) => void) => {
    const p = structuredClone(packJson) as any;
    fn(p);
    return validateRulePack(p);
  };

  it('rejects unknown keys (strict, additionalProperties: false)', () => {
    expect(mutate((p) => (p.extra = 1)).ok).toBe(false);
    expect(mutate((p) => (p.sections[0].items[0].officialFee = 65)).ok).toBe(false);
  });

  it('rejects a wrong schemaVersion, bad origin and missing required keys', () => {
    expect(mutate((p) => (p.schemaVersion = '2.0.0')).ok).toBe(false);
    expect(mutate((p) => (p.pack.origin = 'copied-from-elsewhere')).ok).toBe(false);
    expect(mutate((p) => delete p.pack.contentStatement).ok).toBe(false);
    expect(mutate((p) => (p.sections = [])).ok).toBe(false);
  });

  it('rejects a select field without options', () => {
    const res = mutate((p) => {
      const f = p.sections[0].items[0].fields.find((x: any) => x.type === 'select');
      delete f.options;
    });
    expect(res.ok).toBe(false);
  });

  it('rejects expiry intervals that are not user-editable', () => {
    const res = mutate((p) => {
      const it = p.sections.flatMap((s: any) => s.items).find((x: any) => x.expiry);
      it.expiry.intervalIsUserEditable = false;
    });
    expect(res.ok).toBe(false);
  });

  it('rejects duplicate ids and conditions on unknown fields', () => {
    expect(mutate((p) => (p.sections[1].items[1].id = p.sections[1].items[0].id)).ok).toBe(false);
    expect(mutate((p) => (p.sections[1].items[0].appliesWhen = { field: 'doesNotExist', equals: true })).ok).toBe(false);
  });

  it('rejects invalid JSON text and oversized files', () => {
    expect(parseRulePackText('{not json').ok).toBe(false);
    expect(parseRulePackText(' '.repeat(MAX_PACK_BYTES + 1)).errors[0]).toMatch(/larger/);
  });

  it('accepts a user-authored pack', () => {
    const res = mutate((p) => (p.pack.origin = 'user-authored'));
    expect(res.ok).toBe(true);
  });
});
