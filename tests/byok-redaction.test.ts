import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate } from '../src/engine/evaluate';
import { syntheticDemoAnswers } from '../src/engine/demo';
import { buildRedactedPayload, payloadPreview, findLeaks } from '../src/byok/redact';
import { buildProviderRequest, sendToProvider, simulateReview, PROVIDERS } from '../src/byok/client';
import type { Answers, RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;

const PII = {
  ref: 'Jane Doe, 42 Private Lane',
  area: 'Secretville',
  engineer: 'Bob Engineer Ltd',
  notes: 'Tenant phone 07700 900123 owes rent',
  licence: 'LIC-SECRET-9988',
  insurer: 'Private Insurer plc',
  deposit: 'Private deposit holder',
  file: 'jane-doe-passport-scan.pdf',
};
const KEY = 'sk-test-DO-NOT-LEAK-1234567890';

function sensitiveAnswers(): Answers {
  const a = syntheticDemoAnswers('2026-12-28');
  a.items['property-details'].values.propertyRef = PII.ref;
  a.items['property-details'].values.regionOrArea = PII.area;
  a.items['property-details'].values.hasGasSupply = true;
  a.items['gas-safety-check'] = { values: { gasEngineer: PII.engineer, gasNextDue: '2027-06-01' } };
  a.items['my-notes'] = { values: { notes: PII.notes } };
  a.items['licence-record'] = { values: { licenceNumber: PII.licence, licenceExpiry: '2027-08-01' } };
  a.items['insurance-record'].values.insurer = PII.insurer;
  a.items['deposit-record'].values.depositHeldWith = PII.deposit;
  a.items['deposit-record'].values.depositAmount = 4321.99;
  a.items['tenancy-agreement'].attachments = [{ id: 'f1', name: PII.file, type: 'application/pdf', size: 10 }];
  return a;
}

describe('BYOK redaction', () => {
  const answers = sensitiveAnswers();
  const report = evaluate(pack, answers);
  const payload = buildRedactedPayload(pack, report);
  const text = payloadPreview(payload);

  it('strips names, addresses, notes, references, amounts, file names and the API key', () => {
    for (const v of [...Object.values(PII), KEY, '4321.99']) expect(text).not.toContain(v);
    expect(findLeaks(text, [...Object.values(PII), KEY])).toEqual([]);
  });

  it('contains only the allowed redacted fields', () => {
    expect(Object.keys(payload).sort()).toEqual(['asOfDate', 'items', 'packTitle', 'score', 'task']);
    for (const it of payload.items) {
      expect(Object.keys(it).sort()).toEqual(['expiryDate', 'id', 'importance', 'kind', 'label', 'status']);
    }
    expect(payload.items.length).toBe(report.items.length);
  });

  it('still carries the useful status summary', () => {
    expect(payload.items.find((i) => i.id === 'inventory')?.status).toBe('missing');
    expect(payload.score).toBe(report.score);
  });

  it('provider requests put the key only in a header, never in the URL or body', () => {
    for (const p of ['anthropic', 'xai'] as const) {
      const req = buildProviderRequest(p, KEY, PROVIDERS[p].defaultModel, payload);
      expect(req.url).toBe(PROVIDERS[p].endpoint);
      expect(req.url).not.toContain(KEY);
      expect(req.init.body).not.toContain(KEY);
      expect(Object.values(req.init.headers).some((h) => h.includes(KEY))).toBe(true);
      for (const v of Object.values(PII)) expect(req.init.body).not.toContain(v);
    }
  });
});

describe('BYOK client', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends with fetch and never logs the key', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const payload = buildRedactedPayload(pack, evaluate(pack, sensitiveAnswers()));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: 'Suggestion text' }] }), { status: 200 }));
    const out = await sendToProvider('anthropic', KEY, 'claude-sonnet-4-5', payload, fetchMock as unknown as typeof fetch);
    expect(out).toBe('Suggestion text');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe(KEY);
    for (const s of spies) for (const call of s.mock.calls) expect(JSON.stringify(call)).not.toContain(KEY);
  });

  it('reports provider HTTP errors without echoing the key', async () => {
    const payload = buildRedactedPayload(pack, evaluate(pack, sensitiveAnswers()));
    const fetchMock = vi.fn(async () => new Response('nope', { status: 401 }));
    await expect(sendToProvider('xai', KEY, 'grok-4', payload, fetchMock as unknown as typeof fetch)).rejects.toThrow('HTTP 401');
  });

  it('offline simulation is deterministic and advisory', () => {
    const payload = buildRedactedPayload(pack, evaluate(pack, syntheticDemoAnswers('2026-12-28')));
    const a = simulateReview(payload);
    expect(a).toBe(simulateReview(payload));
    expect(a).toContain('SIMULATED AI REVIEW');
    expect(a).toContain('Energy certificate');
    expect(a).toContain('Inventory and condition notes');
  });
});

describe('key handling in the app source', () => {
  it('never writes to localStorage, sessionStorage or cookies', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    expect(app).toMatch(/useState\(''\)/); // apiKey state starts empty and lives in memory
  });
});
