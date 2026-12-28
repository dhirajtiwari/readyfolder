// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import App from '../src/App';

afterEach(() => cleanup());

function loadDemoViaHero() {
  fireEvent.click(screen.getByRole('button', { name: /load the demo property/i }));
}

describe('app UI — Sample B glassmorphism (jsdom)', () => {
  it('renders a calm zero-jargon main screen and quiet disclaimer footer', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'readyfolder' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Let's get your folder started/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Renewal outlook/i })).toBeTruthy();

    // Zero engineering/legal jargon on the main screen
    const visibleText = document.querySelector('.page-shell')!.textContent ?? '';
    expect(visibleText).not.toMatch(/IndexedDB/i);
    expect(visibleText).not.toMatch(/Rule pack · v/i);
    expect(visibleText).not.toMatch(/Evaluate as of/i);
    expect(visibleText).not.toMatch(/Redaction manifest/i);

    // Quiet footer opens Disclaimer modal
    fireEvent.click(screen.getByRole('button', { name: 'Disclaimer' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Unofficial organisational tool. Not advice./i)).toBeTruthy();
  });

  it('loads the demo property in one click and shows score 79 with 4 live progress rings', () => {
    render(<App />);
    loadDemoViaHero();
    expect(screen.getByLabelText(/Readiness score 79 out of 100/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Your folder is mostly ready/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /2 items need attention/i })).toBeTruthy();

    // 4 category progress rings
    expect(screen.getByRole('button', { name: /^Safety:/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Tenancy:/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Insurance:/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Files:/ })).toBeTruthy();
  });

  it('filters documents by friendly status pills and category rings', () => {
    render(<App />);
    loadDemoViaHero();
    fireEvent.click(screen.getByRole('button', { name: /^Needs attention/ }));
    expect(screen.getByRole('heading', { name: 'Energy certificate' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Inventory and condition notes' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Tenancy agreement' })).toBeNull();

    // Category ring filter
    fireEvent.click(screen.getByRole('button', { name: /^Safety:/ }));
    expect(screen.getByRole('heading', { name: 'Energy certificate' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Tenancy agreement' })).toBeNull();
  });

  it('uses progressive disclosure: cards start collapsed and expand on click', () => {
    render(<App />);
    loadDemoViaHero();
    expect(document.getElementById('f-energy-certificate-energyCertDate')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Energy certificate/i }));
    expect(document.getElementById('f-energy-certificate-energyCertDate')).toBeTruthy();
  });

  it('Privacy & AI Helper drawer shows Sealed Locally, redacted JSON preview, and runs offline simulation', () => {
    render(<App />);
    loadDemoViaHero();
    fireEvent.click(screen.getByRole('button', { name: 'Privacy & AI Helper' }));
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText(/Sealed Locally — Never Sent/i)).toBeTruthy();

    const preview = within(drawer).getByLabelText('Redacted payload preview');
    expect(preview.textContent).toContain('"status"');
    expect(preview.textContent).not.toContain('Example Street');
    expect(preview.textContent).not.toContain('Synthetic note');

    // Switch to Claude mode to verify memory-only password input & Forget key
    fireEvent.click(within(drawer).getByRole('button', { name: 'Claude' }));
    const keyInput = within(drawer).getByLabelText(/Your API key/i) as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: 'sk-memory-only' } });
    expect(keyInput.type).toBe('password');
    fireEvent.click(within(drawer).getByRole('button', { name: /Simulate AI Review/i }));
    expect(within(drawer).getByText(/SIMULATED AI REVIEW/)).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: /Forget key/i }));
    expect((within(drawer).getByLabelText(/Your API key/i) as HTMLInputElement).value).toBe('');
  });

  it('Settings & Packs drawer exposes folder actions, print, import pack, and reminder settings', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings & Packs' }));
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByRole('button', { name: /Load Demo Property/i })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: /Start Blank Folder/i })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: /Print Summary/i })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: /Import Custom Rule Pack/i })).toBeTruthy();
    expect(within(drawer).getByLabelText(/Check date/i)).toBeTruthy();
    expect(within(drawer).getByLabelText(/Reminder window/i)).toBeTruthy();
  });
});
