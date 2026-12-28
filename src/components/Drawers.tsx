import { useEffect, type RefObject } from 'react';
import {
  X,
  Lock,
  Settings,
  ShieldCheck,
  Trash2,
  Copy,
  Check,
  Download,
  Printer,
  Upload,
  FolderOpen,
  RotateCcw,
} from 'lucide-react';
import { DISCLAIMER_SHORT } from '../engine/report';
import { isIsoDate } from '../engine/dates';
import { PROVIDERS, type Provider } from '../byok/client';
import type { Answers, RulePack } from '../engine/types';

export type AiMode = 'simulation' | Provider;

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

export function PrivacyDrawer({
  open,
  onClose,
  storageLabel,
  sessionOnly,
  onToggleSessionOnly,
  onWipe,
  aiMode,
  onChooseMode,
  provider,
  model,
  onModelChange,
  apiKey,
  onApiKeyChange,
  onForgetKey,
  onSimulate,
  onSendAi,
  aiBusy,
  aiError,
  aiResult,
  leaksCount,
  payloadText,
  copied,
  onCopyPayload,
}: {
  open: boolean;
  onClose: () => void;
  storageLabel: string;
  sessionOnly: boolean;
  onToggleSessionOnly: (checked: boolean) => void;
  onWipe: () => void;
  aiMode: AiMode;
  onChooseMode: (m: AiMode) => void;
  provider: Provider;
  model: string;
  onModelChange: (v: string) => void;
  apiKey: string;
  onApiKeyChange: (v: string) => void;
  onForgetKey: () => void;
  onSimulate: () => void;
  onSendAi: () => void;
  aiBusy: boolean;
  aiError: string;
  aiResult: string;
  leaksCount: number;
  payloadText: string;
  copied: boolean;
  onCopyPayload: () => void;
}) {
  useEscapeClose(open, onClose);
  if (!open) return null;

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="glass-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div className="drawer-title-wrap">
            <span className="drawer-icon"><Lock size={18} strokeWidth={2} /></span>
            <div>
              <h2 id="privacy-drawer-title">Privacy &amp; AI Helper</h2>
              <p className="drawer-sub">Everything stays on this device unless you choose otherwise.</p>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close Privacy & AI Helper" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <section className="drawer-section">
            <h3 className="drawer-section-title">Local privacy</h3>
            <p className="drawer-copy">
              <strong>{storageLabel}.</strong> No account, no server, no cookies, and no tracking.
              Files you attach stay in your browser and are never uploaded.
            </p>
            <label className="switch-row">
              <input
                type="checkbox"
                role="switch"
                checked={sessionOnly}
                onChange={(e) => onToggleSessionOnly(e.target.checked)}
              />
              <span>Session only (don&apos;t save on this browser)</span>
            </label>
            <div className="drawer-actions-row">
              <button type="button" className="pill-btn danger-btn" onClick={onWipe}>
                <Trash2 size={15} />
                <span>Wipe all data</span>
              </button>
            </div>
          </section>

          <hr className="drawer-divider" />

          <section className="drawer-section" aria-labelledby="ai-helper-title">
            <h3 id="ai-helper-title" className="drawer-section-title">Optional AI Gap Check (Bring Your Own Key)</h3>
            <p className="drawer-copy">
              Off by default. Your readiness score always comes from local rules. If you run an optional AI review,
              only the redacted summary below is sent — never your address, notes, amounts, or attached files.
            </p>

            <div className="mode-tabs" role="group" aria-label="AI review mode">
              <button
                type="button"
                className={'mode-tab' + (aiMode === 'simulation' ? ' active' : '')}
                aria-pressed={aiMode === 'simulation'}
                onClick={() => onChooseMode('simulation')}
              >
                Offline Simulation
              </button>
              <button
                type="button"
                className={'mode-tab' + (aiMode === 'anthropic' ? ' active' : '')}
                aria-pressed={aiMode === 'anthropic'}
                onClick={() => onChooseMode('anthropic')}
              >
                Claude
              </button>
              <button
                type="button"
                className={'mode-tab' + (aiMode === 'xai' ? ' active' : '')}
                aria-pressed={aiMode === 'xai'}
                onClick={() => onChooseMode('xai')}
              >
                Grok
              </button>
            </div>

            <div className="drawer-actions-row">
              <button
                type="button"
                className="pill-btn primary-btn primary"
                aria-label="Simulate AI Review (Synthetic)"
                onClick={onSimulate}
              >
                Run Offline Simulation
              </button>
              {aiMode !== 'simulation' && (
                <button type="button" className="pill-btn" disabled={aiBusy} onClick={onSendAi}>
                  {aiBusy ? 'Sending…' : 'Send to my provider'}
                </button>
              )}
            </div>

            {aiMode === 'simulation' ? (
              <p className="drawer-hint">Offline simulation runs locally in your browser. No API key and no network call.</p>
            ) : (
              <div className="byok-fields">
                <label className="field-block">
                  <span>Provider</span>
                  <select value={provider} onChange={(e) => onChooseMode(e.target.value as Provider)}>
                    {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                      <option key={p} value={p}>{PROVIDERS[p].label}</option>
                    ))}
                  </select>
                </label>
                <label className="field-block">
                  <span>Model</span>
                  <input type="text" value={model} onChange={(e) => onModelChange(e.target.value)} />
                </label>
                <label className="field-block">
                  <span>Your API key (memory only)</span>
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={apiKey}
                    onChange={(e) => onApiKeyChange(e.target.value)}
                  />
                </label>
                <button type="button" className="pill-btn subtle-btn" onClick={onForgetKey}>
                  Forget key
                </button>
              </div>
            )}

            <div className="sealed-box">
              <div className="sealed-head">
                <ShieldCheck size={16} />
                <span>Sealed Locally — Never Sent</span>
              </div>
              <ul className="sealed-items">
                <li><span>Property references &amp; addresses</span><span className="sealed-chip">Sealed</span></li>
                <li><span>Amounts &amp; reference numbers</span><span className="sealed-chip">Sealed</span></li>
                <li><span>Free-text notes</span><span className="sealed-chip">Sealed</span></li>
                <li><span>File names &amp; file binaries</span><span className="sealed-chip">Sealed</span></li>
                <li><span>API keys (memory only)</span><span className="sealed-chip">Sealed</span></li>
              </ul>
              <ul className="redaction-checks" aria-label="Redaction checks">
                <li className={leaksCount ? 'warn' : ''}>{leaksCount ? '! Check entered values' : '✓ Entered values stripped'}</li>
                <li>✓ Notes stripped</li>
                <li>✓ File binaries stripped</li>
                <li>✓ Key memory-only</li>
              </ul>
            </div>

            <details className="payload-box" open>
              <summary>Exact Redacted Payload (JSON)</summary>
              <div className="inspector-wrap">
                <div className="inspector-top">
                  <span>Redacted summary · JSON</span>
                  <button type="button" className="copy-btn" onClick={onCopyPayload}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copied' : 'Copy JSON'}</span>
                  </button>
                </div>
                <pre className="payload" aria-label="Redacted payload preview" tabIndex={0}>
                  {payloadText}
                </pre>
              </div>
            </details>

            {aiError && <p className="drawer-error" role="alert">{aiError}</p>}
            {aiResult && <AiResultList text={aiResult} />}
          </section>
        </div>
      </aside>
    </div>
  );
}

function AiResultList({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const [head, ...rest] = lines;
  return (
    <div className="ai-result-card">
      <h4>Advisory suggestions</h4>
      {head && <p className="ai-result-lead">{head}</p>}
      <ol className="ai-result-list">
        {rest.map((line, i) => {
          const m = line.match(/^(\d+)\.\s+(.*)$/);
          if (m) {
            return (
              <li key={i} className="ai-result-step">
                <span className="ai-step-no">{pad2(Number(m[1]))}</span>
                <span>{m[2]}</span>
              </li>
            );
          }
          return <li key={i} className="ai-result-note">{line.replace(/^-\s+/, '')}</li>;
        })}
      </ol>
    </div>
  );
}

export function SettingsDrawer({
  open,
  onClose,
  pack,
  answers,
  onAsOfChange,
  onLeadDaysChange,
  onLoadDemo,
  onStartBlank,
  onExportZip,
  onPrint,
  onExportPack,
  packInputRef,
  onImportPack,
}: {
  open: boolean;
  onClose: () => void;
  pack: RulePack;
  answers: Answers;
  onAsOfChange: (iso: string) => void;
  onLeadDaysChange: (days: number) => void;
  onLoadDemo: () => void;
  onStartBlank: () => void;
  onExportZip: () => void;
  onPrint: () => void;
  onExportPack: () => void;
  packInputRef: RefObject<HTMLInputElement | null>;
  onImportPack: (file: File | undefined) => void;
}) {
  useEscapeClose(open, onClose);
  if (!open) return null;

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="glass-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div className="drawer-title-wrap">
            <span className="drawer-icon"><Settings size={18} strokeWidth={2} /></span>
            <div>
              <h2 id="settings-drawer-title">Settings &amp; Packs</h2>
              <p className="drawer-sub">Switch folders, print summaries, or customise your checklist.</p>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close Settings & Packs" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <section className="drawer-section">
            <h3 className="drawer-section-title">Property folder</h3>
            <div className="drawer-stack">
              <button
                type="button"
                className="pill-btn primary-btn"
                onClick={() => { onLoadDemo(); onClose(); }}
              >
                <FolderOpen size={16} />
                <span>Load Demo Property</span>
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => { onStartBlank(); onClose(); }}
              >
                <RotateCcw size={16} />
                <span>Start Blank Folder</span>
              </button>
            </div>
          </section>

          <hr className="drawer-divider" />

          <section className="drawer-section">
            <h3 className="drawer-section-title">Export &amp; Print</h3>
            <div className="drawer-stack">
              <button type="button" className="pill-btn" onClick={onExportZip}>
                <Download size={16} />
                <span>Download ZIP Pack</span>
              </button>
              <button type="button" className="pill-btn" onClick={onPrint}>
                <Printer size={16} />
                <span>Print Summary</span>
              </button>
            </div>
          </section>

          <hr className="drawer-divider" />

          <section className="drawer-section">
            <h3 className="drawer-section-title">Reminder dates</h3>
            <div className="byok-fields">
              <label className="field-block">
                <span>Check date</span>
                <input
                  type="date"
                  value={answers.asOfDate}
                  onChange={(e) => isIsoDate(e.target.value) && onAsOfChange(e.target.value)}
                />
              </label>
              <label className="field-block">
                <span>Reminder window (days)</span>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={answers.reminderLeadDays}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n >= 0) onLeadDaysChange(Math.floor(n));
                  }}
                />
              </label>
            </div>
          </section>

          <hr className="drawer-divider" />

          <section className="drawer-section">
            <h3 className="drawer-section-title">Checklist pack</h3>
            <p className="drawer-copy">
              <strong>{pack.pack.title}</strong> · v{pack.pack.version}
            </p>
            <div className="drawer-stack">
              <button type="button" className="pill-btn" onClick={() => packInputRef.current?.click()}>
                <Upload size={16} />
                <span>Import Custom Rule Pack (.json)</span>
              </button>
              <button type="button" className="pill-btn subtle-btn" onClick={onExportPack}>
                <Download size={16} />
                <span>Download Current Pack (.json)</span>
              </button>
              <input
                ref={packInputRef}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                aria-label="Import rule pack JSON"
                onChange={(e) => {
                  void onImportPack(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

export function DisclaimerModal({
  open,
  onClose,
  contentStatement,
}: {
  open: boolean;
  onClose: () => void;
  contentStatement?: string;
}) {
  useEscapeClose(open, onClose);
  if (!open) return null;

  return (
    <div className="drawer-backdrop modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="glass-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="disclaimer-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h2 id="disclaimer-modal-title">Independent organiser, not legal advice</h2>
          <button type="button" className="icon-btn" aria-label="Close disclaimer" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <p><strong>Unofficial organisational tool. Not advice.</strong></p>
          <p>{DISCLAIMER_SHORT}</p>
          {contentStatement && <p className="modal-muted">{contentStatement}</p>}
          <p className="modal-muted">
            readyfolder runs locally in your browser with no cookies, no analytics, and no server.
          </p>
        </div>
        <div className="modal-foot">
          <button type="button" className="pill-btn primary-btn" onClick={onClose}>
            Understood
          </button>
        </div>
      </div>
    </div>
  );
}
