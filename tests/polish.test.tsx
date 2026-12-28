// @vitest-environment jsdom
// Regression tests for the persona-walkthrough polish pass.
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import App from '../src/App';
import packJson from '../rule-packs/example-uk-property-readiness.json';
import { validateRulePack } from '../src/engine/schema';
import { evaluate, emptyAnswers, describeCondition } from '../src/engine/evaluate';
import { syntheticDemoAnswers } from '../src/engine/demo';
import { buildReportMarkdown, displayStatusLabel } from '../src/engine/report';
import type { Answers, RulePack } from '../src/engine/types';

const pack = validateRulePack(packJson).pack as RulePack;
const ASOF = '2026-12-28';

afterEach(() => cleanup());

function card(label: string): HTMLElement {
  return screen.getByRole('heading', { name: label }).closest('article')!;
}
function badgeText(label: string): string {
  return card(label).querySelector('.item-head .badge')!.textContent ?? '';
}

describe('polish 1: human-readable conditional labels', () => {
  it('uses the referenced field label and Yes/No instead of the internal id and true/false', () => {
    const a: Answers = { ...emptyAnswers(pack, ASOF), items: { 'property-details': { values: { hasGasSupply: false } } } };
    const gas = evaluate(pack, a).items.find((i) => i.itemId === 'gas-safety-check')!;
    expect(gas.status).toBe('not_applicable');
    expect(gas.reasons).toEqual(['Only applies when "Does the property have a gas supply?" is Yes']);
    expect(gas.reasons.join(' ')).not.toContain('hasGasSupply');
  });

  it('describeCondition falls back to the id only when no definition is known, and formats booleans', () => {
    expect(describeCondition({ field: 'unknownField', equals: false })).toBe('Only applies when "unknownField" is No');
    expect(describeCondition({ field: 'x', equals: 'Flat' })).toBe('Only applies when "x" is Flat');
  });

  it('demo shows the human label in the UI', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    expect(card('Gas safety check').textContent).toContain('Only applies when "Does the property have a gas supply?" is Yes');
    expect(document.body.textContent).not.toContain('"hasGasSupply"');
  });
});

describe('polish 2: optional items are not shown as Missing', () => {
  it('blank optional items show "Optional (not set)" and are left out of the Missing filter', () => {
    render(<App />);
    expect(badgeText('My own target date')).toBe('Optional (not set)');
    expect(badgeText('My notes')).toBe('Optional (not set)');
    expect(badgeText('Inventory and condition notes')).toBe('Missing');

    const optionalChip = screen.getByRole('button', { name: /^Optional \(not set\) \((\d+)\)/ });
    const optionalCount = Number(optionalChip.textContent!.match(/\((\d+)\)/)![1]);
    const missingChip = screen.getByRole('button', { name: /^Missing \((\d+)\)/ });
    const missingCount = Number(missingChip.textContent!.match(/\((\d+)\)/)![1]);
    const total = pack.sections.reduce((n, s) => n + s.items.length, 0);
    expect(optionalCount).toBeGreaterThanOrEqual(2);
    expect(missingCount + optionalCount).toBe(total);

    fireEvent.click(missingChip);
    expect(screen.queryByRole('heading', { name: 'My notes' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Inventory and condition notes' })).toBeTruthy();

    fireEvent.click(optionalChip);
    expect(screen.getByRole('heading', { name: 'My notes' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Inventory and condition notes' })).toBeNull();
  });

  it('engine statuses and counts are unchanged (presentation only)', () => {
    const r = evaluate(pack, emptyAnswers(pack, ASOF));
    expect(r.counts.missing).toBe(r.items.length);
    expect(displayStatusLabel({ status: 'missing', importance: 'core' })).toBe('Missing');
    expect(displayStatusLabel({ status: 'missing', importance: 'optional' })).toBe('Optional (not set)');
  });
});

describe('polish 3: valid without an expiry date', () => {
  it('shows "Valid (no expiry date set)" when a dated item has an issue date but no expiry or interval', () => {
    render(<App />);
    const input = document.getElementById('f-energy-certificate-energyCertDate') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2020-01-01' } });
    expect(badgeText('Energy certificate')).toBe('Valid (no expiry date set)');
    expect(card('Energy certificate').textContent).toContain('expiry is not checked');
  });

  it('markdown report uses the same clearer wording', () => {
    const a: Answers = { ...emptyAnswers(pack, ASOF), items: { 'energy-certificate': { values: { energyCertDate: '2020-01-01' } } } };
    const md = buildReportMarkdown(pack, evaluate(pack, a));
    expect(md).toContain('| Energy certificate | core | Valid (no expiry date set) |');
    expect(md).toContain('| My notes | optional | Optional (not set) |');
  });

  it('a valid item with an expiry date keeps the plain "Valid" badge', () => {
    expect(displayStatusLabel({ status: 'valid', importance: 'core' }, { tracksExpiry: true, expiryDate: '2030-01-01' })).toBe('Valid');
    expect(displayStatusLabel({ status: 'valid', importance: 'core' }, { tracksExpiry: false, expiryDate: null })).toBe('Valid');
  });
});

describe('polish 4 and 5: inputs and file picker', () => {
  it('interval placeholder is short and notes textarea spans the card', () => {
    render(<App />);
    const interval = screen.getAllByPlaceholderText('Months (optional)');
    expect(interval.length).toBeGreaterThan(0);
    expect(screen.queryByPlaceholderText(/Used only if no next-due date/)).toBeNull();
    const notes = document.getElementById('f-my-notes-notes')!;
    expect(notes.closest('label')!.classList.contains('field-wide')).toBe(true);
  });

  it('file input is visually hidden behind an "Attach local file" button label', () => {
    render(<App />);
    const input = screen.getByLabelText(/Attach local file to Energy certificate/) as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.classList.contains('visually-hidden')).toBe(true);
    expect(input.closest('label')!.textContent).toContain('Attach local file');
  });

  it('attachment confirmation uses singular and plural correctly', async () => {
    render(<App />);
    const input = screen.getByLabelText(/Attach local file to Energy certificate/) as HTMLInputElement;
    const pdf = (name: string) => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], name, { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [pdf('one.pdf')] } });
    expect(await screen.findByText('Attached 1 file locally. Nothing was uploaded.')).toBeTruthy();
    fireEvent.change(input, { target: { files: [pdf('two.pdf'), pdf('three.pdf')] } });
    expect(await screen.findByText('Attached 2 files locally. Nothing was uploaded.')).toBeTruthy();
  });
});

describe('polish 6: single demo notice, sticky summary, gap links', () => {
  it('shows exactly one demo notice after loading the demo', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    const hits = screen.getAllByText(/Synthetic demo property \(fictional data\)/);
    expect(hits.length).toBe(1);
    expect(document.querySelector('p.message')).toBeNull();
  });

  it('gap entries link to their checklist card anchors', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    const gaps = screen.getByRole('heading', { name: 'Gaps to close' }).parentElement!;
    const link = within(gaps).getByRole('link', { name: 'Inventory and condition notes' });
    expect(link.getAttribute('href')).toBe('#item-inventory');
    const target = document.getElementById('item-inventory')!;
    expect(target.tagName).toBe('ARTICLE');
    fireEvent.click(link);
    expect(document.activeElement).toBe(target);
  });

  it('clicking a gap link while a filter hides the card clears the filter first', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Valid \(/ }));
    expect(document.getElementById('item-inventory')).toBeNull();
    const gaps = screen.getByRole('heading', { name: 'Gaps to close' }).parentElement!;
    fireEvent.click(within(gaps).getByRole('link', { name: 'Inventory and condition notes' }));
    expect(document.getElementById('item-inventory')).not.toBeNull();
  });
});

describe('polish 7: compact AI payload preview', () => {
  it('puts the simulate button before a collapsible, scrollable payload preview', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    fireEvent.click(screen.getByRole('button', { name: /Show optional AI gap check/i }));
    const sim = screen.getByRole('button', { name: 'Simulate AI Review (Synthetic)' });
    expect(sim.classList.contains('primary')).toBe(true);
    const preview = screen.getByLabelText('Redacted payload preview');
    expect(preview.classList.contains('payload')).toBe(true);
    const details = preview.closest('details')!;
    expect(details).toBeTruthy();
    expect(sim.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.textContent).not.toContain('Example Street');
    fireEvent.click(sim);
    expect(screen.getByText(/SIMULATED AI REVIEW/)).toBeTruthy();
  });

  it('demo answers stay synthetic', () => {
    expect(JSON.stringify(syntheticDemoAnswers(ASOF))).toContain('Example Street');
  });
});
