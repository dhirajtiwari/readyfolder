// Synthetic demo data. Every name, address and reference here is fictional.
// Dates are placed relative to the evaluation date so the demo always shows a mix of statuses.
import { addDays } from './dates';
import type { Answers, AttachmentMeta } from './types';

export const SYNTHETIC_DEMO_LABEL = 'Synthetic demo property (fictional data)';

function placeholder(itemId: string, name: string): AttachmentMeta {
  return { id: `demo-${itemId}`, name, type: 'application/pdf', size: 0, synthetic: true };
}

/** A rich, mixed example: valid, expiring soon, expired, missing and not-applicable items. */
export function syntheticDemoAnswers(asOfDate = '2026-12-28'): Answers {
  return {
    asOfDate,
    reminderLeadDays: 30,
    items: {
      'property-details': {
        values: { propertyRef: 'Flat 2, 1 Example Street', propertyType: 'Flat', bedrooms: 2, hasGasSupply: false, regionOrArea: 'Example Area' },
      },
      'my-target-date': { values: { targetDate: addDays(asOfDate, 49) } },
      'gas-safety-check': { values: {} },
      'electrical-check': {
        values: { electricalDocType: 'Inspection report', electricalDate: addDays(asOfDate, 13 - 365 * 5), electricalNextDue: addDays(asOfDate, 13) },
        attachments: [placeholder('electrical-check', 'synthetic-electrical-report.pdf')],
      },
      'smoke-carbon-alarms': { values: { alarmsChecked: true, alarmsCheckedDate: addDays(asOfDate, -27) } },
      'energy-certificate': {
        values: { energyRating: 'C', energyCertDate: addDays(asOfDate, -210 - 365 * 10), energyCertExpiry: addDays(asOfDate, -210), energyCertRef: 'SYNTH-0001' },
        attachments: [placeholder('energy-certificate', 'synthetic-energy-certificate.pdf')],
      },
      'tenancy-agreement': {
        values: { agreementDate: addDays(asOfDate, -302), tenancyStart: addDays(asOfDate, -288), furnished: 'Unfurnished' },
        attachments: [placeholder('tenancy-agreement', 'synthetic-tenancy-agreement.pdf')],
      },
      'rent-record': { values: { rentAmount: 950, rentFrequency: 'Monthly', billsIncluded: false } },
      'deposit-record': {
        values: {
          depositAmount: 1095,
          depositReceivedDate: addDays(asOfDate, -302),
          depositHeldWith: 'Example deposit scheme',
          depositInfoGiven: true,
          depositInfoGivenDate: addDays(asOfDate, -298),
        },
      },
      inventory: { values: {} },
      'licence-record': { values: {}, notApplicable: true },
      'insurance-record': {
        values: { insurer: 'Example Insurance Co', insuranceRenewal: addDays(asOfDate, 18) },
      },
      'my-notes': { values: { notes: 'Synthetic note: replace the hallway bulb before the next viewing.' } },
    },
  };
}
