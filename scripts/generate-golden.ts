// Generates synthetic golden cases (fictional data only). Run: npx vite-node scripts/generate-golden.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate, emptyAnswers } from '../src/engine/evaluate';
import { syntheticDemoAnswers } from '../src/engine/demo';
import type { Answers, RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;
const ASOF = '2026-12-28';
const att = (id: string) => [{ id: 'g-' + id, name: id + '.pdf', type: 'application/pdf', size: 100 }];

const complete: Answers = {
  asOfDate: ASOF,
  reminderLeadDays: 30,
  items: {
    'property-details': { values: { propertyRef: '3 Sample Road', propertyType: 'House', bedrooms: 3, hasGasSupply: true } },
    'my-target-date': { values: { targetDate: '2027-03-01' } },
    'gas-safety-check': { values: { gasCheckDate: '2026-10-01', gasNextDue: '2027-10-01' }, attachments: att('gas') },
    'electrical-check': { values: { electricalDate: '2025-05-01', electricalNextDue: '2030-05-01' }, attachments: att('elec') },
    'smoke-carbon-alarms': { values: { alarmsChecked: true, alarmsCheckedDate: '2026-12-20' } },
    'energy-certificate': { values: { energyCertDate: '2024-01-01', energyCertExpiry: '2034-01-01' }, attachments: att('epc') },
    'tenancy-agreement': { values: { agreementDate: '2026-02-01' }, attachments: att('ast') },
    'rent-record': { values: { rentAmount: 1200, rentFrequency: 'Monthly' } },
    'deposit-record': { values: { depositAmount: 1300, depositReceivedDate: '2026-02-01' }, attachments: att('dep') },
    inventory: { values: { inventoryDate: '2026-02-01' }, attachments: att('inv') },
    'licence-record': { values: {}, notApplicable: true },
    'insurance-record': { values: { insuranceRenewal: '2027-09-01' } },
    'my-notes': { values: { notes: 'Synthetic' } },
  },
};

const clone = <T,>(x: T): T => structuredClone(x);

const gasExpired = clone(complete);
gasExpired.items['gas-safety-check'] = { values: { gasCheckDate: '2025-11-01', gasNextDue: '2026-11-01' }, attachments: att('gas') };

const intervalComputed = clone(complete);
intervalComputed.items['electrical-check'] = { values: { electricalDate: '2026-07-31' }, intervalMonths: 5, attachments: att('elec') };

const optionalExpired = clone(complete);
optionalExpired.items['licence-record'] = { values: { licenceExpiry: '2026-01-01' } };

const boundary = clone(complete);
boundary.items['insurance-record'] = { values: { insuranceRenewal: '2027-01-27' } };
boundary.items['energy-certificate'] = { values: { energyCertExpiry: '2027-01-28' }, attachments: att('epc') };

const wideWindow = clone(boundary);
wideWindow.reminderLeadDays = 90;

const noGas = clone(complete);
noGas.items['property-details'].values.hasGasSupply = false;
delete noGas.items['gas-safety-check'];

const partial = clone(complete);
partial.items['smoke-carbon-alarms'] = { values: { alarmsChecked: false } };
partial.items['deposit-record'] = { values: {} };
partial.items['rent-record'] = { values: {}, notApplicable: true };

const leap = clone(complete);
leap.asOfDate = '2028-02-29';
leap.items['insurance-record'] = { values: { insurer: 'Example Mutual' }, intervalMonths: 12 };
leap.items['insurance-record'].values.insuranceRenewal = null;
// interval needs an issue date; insurance has only a renewal field, so add nothing -> expiry not checked
leap.items['energy-certificate'] = { values: { energyCertExpiry: '2028-03-15' } };

const cases: { name: string; description: string; answers: Answers }[] = [
  { name: '01-blank', description: 'Nothing entered: every applicable item missing', answers: emptyAnswers(pack, ASOF) },
  { name: '02-synthetic-demo', description: 'Built-in synthetic demo property', answers: syntheticDemoAnswers(ASOF) },
  { name: '03-complete', description: 'All applicable items recorded and in date', answers: complete },
  { name: '04-gas-expired', description: 'Gas supply present and gas check past its next-due date', answers: gasExpired },
  { name: '05-interval-computed', description: 'Expiry worked out from issue date plus user interval (month-end clamp)', answers: intervalComputed },
  { name: '06-optional-expired', description: 'An optional item expired: shown as expired but not a core gap', answers: optionalExpired },
  { name: '07-window-boundary', description: 'Exactly 30 days vs 31 days before expiry', answers: boundary },
  { name: '08-wide-window', description: 'Same dates with a 90-day reminder window', answers: wideWindow },
  { name: '09-no-gas', description: 'No gas supply: gas check not applicable', answers: noGas },
  { name: '10-partial', description: 'Unconfirmed alarms, missing deposit record, rent marked not applicable', answers: partial },
  { name: '11-leap-day', description: 'Evaluation on 29 Feb 2028', answers: leap },
];

mkdirSync('tests/golden', { recursive: true });
for (const c of cases) {
  const r = evaluate(pack, c.answers);
  const expected = {
    score: r.score,
    counts: r.counts,
    statuses: Object.fromEntries(r.items.map((i) => [i.itemId, i.status])),
    gaps: r.gaps.map((g) => g.itemId),
    expiringSoon: r.expiringSoon.map((e) => e.itemId),
    expiryDates: Object.fromEntries(r.items.filter((i) => i.expiryDate).map((i) => [i.itemId, i.expiryDate])),
  };
  writeFileSync('tests/golden/' + c.name + '.json', JSON.stringify({ name: c.name, description: c.description, answers: c.answers, expected }, null, 2) + '\n');
  console.log(c.name, JSON.stringify(expected));
}
