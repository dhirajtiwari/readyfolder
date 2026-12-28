// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import App from '../src/App';

afterEach(() => cleanup());

describe('app UI (jsdom)', () => {
  it('shows the unofficial / not-advice banner and a blank checklist', () => {
    render(<App />);
    expect(screen.getAllByText(/Unofficial organisational tool/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading', { name: 'readyfolder' })).toBeTruthy();
  });

  it('loads the synthetic demo in one click and shows score 79 with gaps', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    expect(screen.getByLabelText(/Readiness score 79 out of 100/i)).toBeTruthy();
    const gaps = screen.getByRole('heading', { name: 'Gaps to close' }).parentElement!;
    expect(within(gaps).getByText('Energy certificate')).toBeTruthy();
    expect(within(gaps).getByText('Inventory and condition notes')).toBeTruthy();
  });

  it('filters by status', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Expired \(1\)/ }));
    expect(screen.getByRole('heading', { name: 'Energy certificate' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Tenancy agreement' })).toBeNull();
  });

  it('BYOK panel shows the redacted payload preview and runs the offline simulation', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic demo property/i }));
    fireEvent.click(screen.getByRole('button', { name: /Show optional AI gap check/i }));
    const preview = screen.getByLabelText('Redacted payload preview');
    expect(preview.textContent).toContain('"status"');
    expect(preview.textContent).not.toContain('Example Street');
    expect(preview.textContent).not.toContain('Synthetic note');
    const keyInput = screen.getByLabelText(/Your API key/i) as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: 'sk-memory-only' } });
    expect(keyInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Simulate AI review/i }));
    expect(screen.getByText(/SIMULATED AI REVIEW/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Forget key/i }));
    expect((screen.getByLabelText(/Your API key/i) as HTMLInputElement).value).toBe('');
  });
});
