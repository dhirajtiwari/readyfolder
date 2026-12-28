import { describe, it, expect } from 'vitest';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate, emptyAnswers } from '../src/engine/evaluate';
import { syntheticDemoAnswers } from '../src/engine/demo';
import type { Answers, RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;
const ASOF = '2026-12-28';

function withItems(items: Answers['items'], extra: Partial<Answers> = {}): Answers {
  return { ...emptyAnswers(pack, ASOF), ...extra, items };
}
const statusOf = (a: Answers, id: string) => evaluate(pack, a).items.find((i) => i.itemId === id)!.status;

describe('deterministic rule engine: statuses', () => {
  it('blank checklist: everything applicable is missing, score 0', () => {
    const r = evaluate(pack, emptyAnswers(pack, ASOF));
    expect(r.counts.missing).toBe(r.items.length);
    expect(r.score).toBe(0);
  });

  it('document with details is valid', () => {
    expect(statusOf(withItems({ 'tenancy-agreement': { values: { agreementDate: '2026-03-01' } } }), 'tenancy-agreement')).toBe('valid');
  });

  it('document with only an attachment is valid', () => {
    const a = withItems({ inventory: { values: {}, attachments: [{ id: 'x', name: 'inv.pdf', type: 'application/pdf', size: 10 }] } });
    expect(statusOf(a, 'inventory')).toBe('valid');
  });

  it('confirmation needs the boolean to be true', () => {
    expect(statusOf(withItems({ 'smoke-carbon-alarms': { values: { alarmsChecked: false } } }), 'smoke-carbon-alarms')).toBe('missing');
    expect(statusOf(withItems({ 'smoke-carbon-alarms': { values: { alarmsChecked: true } } }), 'smoke-carbon-alarms')).toBe('valid');
  });

  it('user-marked not applicable', () => {
    expect(statusOf(withItems({ 'licence-record': { values: {}, notApplicable: true } }), 'licence-record')).toBe('not_applicable');
  });

  it('appliesWhen: gas check is not applicable when there is no gas supply', () => {
    const a = withItems({ 'property-details': { values: { hasGasSupply: false } } });
    expect(statusOf(a, 'gas-safety-check')).toBe('not_applicable');
  });

  it('appliesWhen: gas check applies when gas supply is yes or unanswered', () => {
    expect(statusOf(withItems({ 'property-details': { values: { hasGasSupply: true } } }), 'gas-safety-check')).toBe('missing');
    expect(statusOf(emptyAnswers(pack, ASOF), 'gas-safety-check')).toBe('missing');
  });
});

describe('deterministic rule engine: expiry and intervals', () => {
  const gas = (nextDue: string) =>
    withItems({ 'property-details': { values: { hasGasSupply: true } }, 'gas-safety-check': { values: { gasNextDue: nextDue } } });

  it('expired when the entered next-due date is before the as-of date', () => {
    expect(statusOf(gas('2026-12-27'), 'gas-safety-check')).toBe('expired');
  });

  it('expiring soon on the as-of date itself and inside the reminder window', () => {
    expect(statusOf(gas('2026-12-28'), 'gas-safety-check')).toBe('expiring_soon');
    expect(statusOf(gas('2027-01-27'), 'gas-safety-check')).toBe('expiring_soon');
  });

  it('boundary: exactly reminderLeadDays away is expiring soon; one day more is valid', () => {
    expect(statusOf(gas('2027-01-27'), 'gas-safety-check')).toBe('expiring_soon'); // 30 days
    expect(statusOf(gas('2027-01-28'), 'gas-safety-check')).toBe('valid'); // 31 days
  });

  it('reminder window is user-editable', () => {
    const a = { ...gas('2027-01-28'), reminderLeadDays: 60 };
    expect(statusOf(a, 'gas-safety-check')).toBe('expiring_soon');
    const b = { ...gas('2026-12-29'), reminderLeadDays: 0 };
    expect(statusOf(b, 'gas-safety-check')).toBe('valid');
  });

  it('computes expiry from issue date plus the user interval when no next-due date is entered', () => {
    const a = withItems({ 'electrical-check': { values: { electricalDate: '2026-06-15' }, intervalMonths: 6 } });
    const r = evaluate(pack, a).items.find((i) => i.itemId === 'electrical-check')!;
    expect(r.expiryDate).toBe('2026-12-15');
    expect(r.expirySource).toBe('computed_from_interval');
    expect(r.status).toBe('expired');
  });

  it('entered next-due date wins over the interval', () => {
    const a = withItems({ 'electrical-check': { values: { electricalDate: '2020-01-01', electricalNextDue: '2030-01-01' }, intervalMonths: 6 } });
    const r = evaluate(pack, a).items.find((i) => i.itemId === 'electrical-check')!;
    expect(r.expiryDate).toBe('2030-01-01');
    expect(r.expirySource).toBe('entered');
    expect(r.status).toBe('valid');
  });

  it('no expiry date and no interval: present item stays valid and says expiry is not checked', () => {
    const a = withItems({ 'energy-certificate': { values: { energyCertDate: '2020-01-01' } } });
    const r = evaluate(pack, a).items.find((i) => i.itemId === 'energy-certificate')!;
    expect(r.status).toBe('valid');
    expect(r.expiryDate).toBeNull();
    expect(r.reasons.join(' ')).toMatch(/not checked/);
  });

  it('invalid date strings are ignored rather than crashing', () => {
    const a = withItems({ 'energy-certificate': { values: { energyCertExpiry: '2026-02-30' } } });
    expect(statusOf(a, 'energy-certificate')).toBe('missing');
  });

  it('leap-day as-of date works', () => {
    const a = { ...withItems({ 'insurance-record': { values: { insuranceRenewal: '2028-03-01' } } }), asOfDate: '2028-02-29' };
    expect(statusOf(a, 'insurance-record')).toBe('expiring_soon');
  });
});

describe('deterministic rule engine: scoring and determinism', () => {
  it('same input gives identical output', () => {
    const a = syntheticDemoAnswers(ASOF);
    expect(JSON.stringify(evaluate(pack, a))).toBe(JSON.stringify(evaluate(pack, structuredClone(a))));
  });

  it('every item has exactly one known status', () => {
    const r = evaluate(pack, syntheticDemoAnswers(ASOF));
    const total = Object.values(r.counts).reduce((x, y) => x + y, 0);
    expect(total).toBe(r.items.length);
    expect(r.items.length).toBe(pack.sections.reduce((n, s) => n + s.items.length, 0));
  });

  it('not-applicable items are excluded from the score', () => {
    const base = syntheticDemoAnswers(ASOF);
    const allNa: Answers = { ...base, items: Object.fromEntries(evaluate(pack, base).items.map((i) => [i.itemId, { values: {}, notApplicable: true }])) };
    expect(evaluate(pack, allNa).score).toBe(100);
  });

  it('score is always between 0 and 100', () => {
    for (const a of [emptyAnswers(pack, ASOF), syntheticDemoAnswers(ASOF)]) {
      const s = evaluate(pack, a).score;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
    }
  });
});
