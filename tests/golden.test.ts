import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate } from '../src/engine/evaluate';
import type { Answers, RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;
const dir = join(process.cwd(), 'tests', 'golden');
const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

interface Golden {
  name: string;
  description: string;
  answers: Answers;
  expected: {
    score: number;
    counts: Record<string, number>;
    statuses: Record<string, string>;
    gaps: string[];
    expiringSoon: string[];
    expiryDates: Record<string, string>;
  };
}

describe('synthetic golden-case evaluation suite', () => {
  it('has at least 10 synthetic scenarios', () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  for (const f of files) {
    const g = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Golden;
    it(`${g.name}: ${g.description}`, () => {
      const r = evaluate(pack, g.answers);
      expect(r.score).toBe(g.expected.score);
      expect(r.counts).toEqual(g.expected.counts);
      expect(Object.fromEntries(r.items.map((i) => [i.itemId, i.status]))).toEqual(g.expected.statuses);
      expect(r.gaps.map((x) => x.itemId)).toEqual(g.expected.gaps);
      expect(r.expiringSoon.map((x) => x.itemId)).toEqual(g.expected.expiringSoon);
      expect(Object.fromEntries(r.items.filter((i) => i.expiryDate).map((i) => [i.itemId, i.expiryDate]))).toEqual(g.expected.expiryDates);
    });
  }

  it('hand-checked anchors: blank = 0, complete = 100, demo = 79', () => {
    const load = (n: string) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Golden;
    expect(evaluate(pack, load('01-blank.json').answers).score).toBe(0);
    expect(evaluate(pack, load('03-complete.json').answers).score).toBe(100);
    expect(evaluate(pack, load('02-synthetic-demo.json').answers).score).toBe(79);
  });
});
