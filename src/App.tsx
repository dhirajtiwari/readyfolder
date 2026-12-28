import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import bundledPackJson from '../rule-packs/example-uk-property-readiness.json';
import { evaluate, emptyAnswers } from './engine/evaluate';
import { syntheticDemoAnswers, SYNTHETIC_DEMO_LABEL } from './engine/demo';
import { parseRulePackText, validateRulePack, MAX_PACK_BYTES } from './engine/schema';
import { todayLocal, isIsoDate } from './engine/dates';
import { DISCLAIMER_SHORT, STATUS_LABEL } from './engine/report';
import type { Answers, FieldDef, FieldValue, ItemAnswer, ItemStatus, RulePack } from './engine/types';
import { checkAttachment, MAX_ATTACHMENT_BYTES } from './export/files';
import { buildExportZip, syntheticPlaceholderPdf, type ExportAttachment } from './export/zip';
import { buildRedactedPayload, payloadPreview } from './byok/redact';
import { PROVIDERS, sendToProvider, simulateReview, type Provider } from './byok/client';
import * as idb from './store/idb';

const bundled = validateRulePack(bundledPackJson);
if (!bundled.ok || !bundled.pack) {
  throw new Error('Bundled rule pack failed validation: ' + bundled.errors.join('; '));
}
const BUNDLED_PACK: RulePack = bundled.pack;

const STATUSES: ItemStatus[] = ['missing', 'expired', 'expiring_soon', 'valid', 'not_applicable'];

interface LocalFile {
  id: string;
  itemId: string;
  name: string;
  type: string;
  size: number;
  bytes: Uint8Array;
}

function download(bytes: Uint8Array | string, fileName: string, type: string) {
  const blob = new Blob([typeof bytes === 'string' ? bytes : (bytes.slice().buffer as ArrayBuffer)], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Banner({ className = '' }: { className?: string }) {
  return (
    <div className={`banner ${className}`.trim()} role="note">
      <strong>Unofficial organisational tool. Not advice.</strong> {DISCLAIMER_SHORT}
    </div>
  );
}

export default function App() {
  const [pack, setPack] = useState<RulePack>(BUNDLED_PACK);
  const [answers, setAnswers] = useState<Answers>(() => emptyAnswers(BUNDLED_PACK, todayLocal()));
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [sessionOnly, setSessionOnly] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<ItemStatus | 'all'>('all');
  const [message, setMessage] = useState<string>('');
  const [demoLoaded, setDemoLoaded] = useState(false);

  // BYOK: key lives only in this React state (memory). Never persisted, never logged, never put in the URL.
  const [byokOpen, setByokOpen] = useState(false);
  const [provider, setProvider] = useState<Provider>('anthropic');
  const [model, setModel] = useState<string>(PROVIDERS.anthropic.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');

  const packInput = useRef<HTMLInputElement>(null);

  // Load saved state once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!idb.storageAvailable()) {
        setLoaded(true);
        return;
      }
      try {
        const st = await idb.loadState();
        const stored = await idb.loadAttachments();
        if (cancelled) return;
        if (st) {
          const v = validateRulePack(st.pack);
          if (v.ok && v.pack) {
            setPack(v.pack);
            setAnswers(st.answers);
          }
        }
        setFiles(stored.map((s) => ({ id: s.id, itemId: s.itemId, name: s.name, type: s.type, size: s.size, bytes: new Uint8Array(s.bytes) })));
      } catch {
        /* storage unavailable: continue in memory */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist answers/pack locally unless session-only.
  useEffect(() => {
    if (!loaded || sessionOnly || !idb.storageAvailable()) return;
    idb.saveState({ pack, answers }).catch(() => undefined);
  }, [pack, answers, loaded, sessionOnly]);

  const report = useMemo(() => evaluate(pack, answers), [pack, answers]);
  const redacted = useMemo(() => buildRedactedPayload(pack, report), [pack, report]);

  const updateItem = useCallback((itemId: string, patch: (prev: ItemAnswer) => ItemAnswer) => {
    setAnswers((prev) => {
      const cur = prev.items[itemId] ?? { values: {} };
      return { ...prev, items: { ...prev.items, [itemId]: patch(cur) } };
    });
  }, []);

  const setField = (itemId: string, fieldId: string, value: FieldValue) =>
    updateItem(itemId, (cur) => ({ ...cur, values: { ...cur.values, [fieldId]: value } }));

  function syncAttachments(itemId: string, list: LocalFile[]) {
    updateItem(itemId, (cur) => ({
      ...cur,
      attachments: list.filter((f) => f.itemId === itemId).map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size })),
    }));
  }

  async function onAttach(itemId: string, fileList: FileList | null, allowed?: string[], maxFiles = 5) {
    if (!fileList) return;
    const existing = files.filter((f) => f.itemId === itemId).length;
    const added: LocalFile[] = [];
    const errors: string[] = [];
    for (const file of Array.from(fileList)) {
      if (existing + added.length >= maxFiles) {
        errors.push(`${file.name}: limit of ${maxFiles} file(s) reached`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        errors.push(`${file.name}: larger than 5 MB`);
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = checkAttachment(bytes, allowed);
      if (!check.ok || !check.type) {
        errors.push(`${file.name}: ${check.error}`);
        continue;
      }
      added.push({ id: crypto.randomUUID(), itemId, name: file.name, type: check.type, size: bytes.length, bytes });
    }
    if (added.length) {
      const next = [...files, ...added];
      setFiles(next);
      syncAttachments(itemId, next);
      if (!sessionOnly && idb.storageAvailable()) {
        for (const a of added) {
          idb.putAttachment({ ...a, bytes: a.bytes.slice().buffer as ArrayBuffer }).catch(() => undefined);
        }
      }
    }
    setMessage(errors.length ? errors.join(' · ') : added.length ? `Attached ${added.length} file(s) locally. Nothing was uploaded.` : '');
  }

  function removeFile(id: string) {
    const f = files.find((x) => x.id === id);
    if (!f) return;
    const next = files.filter((x) => x.id !== id);
    setFiles(next);
    syncAttachments(f.itemId, next);
    if (idb.storageAvailable()) idb.deleteAttachment(id).catch(() => undefined);
  }

  function loadDemo() {
    const demo = syntheticDemoAnswers(todayLocal());
    setPack(BUNDLED_PACK);
    setAnswers(demo);
    setFiles([]);
    setDemoLoaded(true);
    if (idb.storageAvailable()) idb.loadAttachments().then((all) => Promise.all(all.map((a) => idb.deleteAttachment(a.id)))).catch(() => undefined);
    setMessage(`Loaded ${SYNTHETIC_DEMO_LABEL}.`);
  }

  function resetAll() {
    setPack(BUNDLED_PACK);
    setAnswers(emptyAnswers(BUNDLED_PACK, todayLocal()));
    setFiles([]);
    setDemoLoaded(false);
    setApiKey('');
    setAiResult('');
    setMessage('Started a blank checklist.');
  }

  async function wipe() {
    if (!window.confirm('Delete all answers, attachments and the imported pack from this browser?')) return;
    if (idb.storageAvailable()) await idb.wipeAll().catch(() => undefined);
    resetAll();
    setMessage('All local data wiped.');
  }

  async function importPack(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_PACK_BYTES) {
      setMessage('Rule pack file is larger than 5 MB.');
      return;
    }
    const res = parseRulePackText(await file.text());
    if (!res.ok || !res.pack) {
      setMessage('Rule pack rejected: ' + res.errors.slice(0, 5).join(' · '));
      return;
    }
    setPack(res.pack);
    setAnswers(emptyAnswers(res.pack, todayLocal()));
    setFiles([]);
    setDemoLoaded(false);
    setMessage(`Imported rule pack "${res.pack.pack.title}".`);
  }

  function exportPack() {
    download(JSON.stringify(pack, null, 2) + '\n', `${pack.pack.id}.rule-pack.json`, 'application/json');
  }

  function collectAttachments(): ExportAttachment[] {
    const out: ExportAttachment[] = files.map((f) => ({ itemId: f.itemId, name: f.name, bytes: f.bytes }));
    // Synthetic demo attachments have no real bytes; include clearly labelled placeholders.
    for (const [itemId, a] of Object.entries(answers.items)) {
      for (const m of a.attachments ?? []) {
        if (m.synthetic && !files.some((f) => f.id === m.id)) {
          out.push({ itemId, name: m.name, bytes: syntheticPlaceholderPdf(m.name), synthetic: true });
        }
      }
    }
    return out;
  }

  function exportZip() {
    const zip = buildExportZip(pack, answers, report, collectAttachments());
    download(zip.bytes, zip.fileName, 'application/zip');
    setMessage(`Created ${zip.fileName} in your browser (${zip.entries.length} files).`);
  }

  async function sendAi() {
    if (!apiKey.trim()) {
      setAiError('Enter your own API key, or use "Simulate AI review".');
      return;
    }
    setAiBusy(true);
    setAiError('');
    setAiResult('');
    try {
      const text = await sendToProvider(provider, apiKey.trim(), model.trim() || PROVIDERS[provider].defaultModel, redacted);
      setAiResult(text || '(The provider returned no text.)');
    } catch (e) {
      setAiError(
        (e instanceof Error ? e.message : 'Request failed') +
          '. If this is a network/CORS error, your browser or the provider may block direct calls from a static page; use the simulation or a local proxy you control.',
      );
    } finally {
      setAiBusy(false);
    }
  }

  const visible = (status: ItemStatus) => filter === 'all' || filter === status;
  const scoreClass = report.score >= 80 ? 'good' : report.score >= 50 ? 'mid' : 'low';

  return (
    <>
      <a className="skip" href="#main">Skip to checklist</a>
      <Banner className="screen-only" />
      <header className="top">
        <div>
          <h1>readyfolder</h1>
          <p className="tagline">Local-first evidence pack &amp; readiness checklist. Everything stays in your browser.</p>
        </div>
        <div className="toolbar" role="toolbar" aria-label="Checklist actions">
          <button className="primary" onClick={loadDemo}>Load synthetic demo property</button>
          <button onClick={() => packInput.current?.click()}>Import rule pack</button>
          <input
            ref={packInput}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            aria-label="Import rule pack JSON file"
            onChange={(e) => {
              void importPack(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button onClick={exportPack}>Export rule pack</button>
          <button onClick={exportZip}>Download ZIP folder</button>
          <button onClick={() => window.print()}>Print / save as PDF</button>
          <button onClick={resetAll}>Blank checklist</button>
          <button className="danger" onClick={() => void wipe()}>Wipe all data</button>
        </div>
      </header>

      <main id="main">
        {message && (
          <p className="message" role="status">{message}</p>
        )}
        {demoLoaded && <p className="demo-note">{SYNTHETIC_DEMO_LABEL}: names, addresses and references are fictional.</p>}

        <section className="summary" aria-labelledby="summary-title">
          <div className="score-block">
            <h2 id="summary-title">Readiness</h2>
            <div className={`score ${scoreClass}`} aria-live="polite">
              <span className="score-num">{report.score}</span>
              <span className="score-den">/100</span>
            </div>
            <progress max={100} value={report.score} aria-label={`Readiness score ${report.score} out of 100`} />
          </div>
          <div className="counts">
            <button className={filter === 'all' ? 'chip active' : 'chip'} onClick={() => setFilter('all')}>All ({report.items.length})</button>
            {STATUSES.map((s) => (
              <button key={s} className={`chip status-${s}${filter === s ? ' active' : ''}`} onClick={() => setFilter(s)} aria-pressed={filter === s}>
                {STATUS_LABEL[s]} ({report.counts[s]})
              </button>
            ))}
          </div>
          <div className="settings">
            <label>
              Evaluate as of
              <input
                type="date"
                value={answers.asOfDate}
                onChange={(e) => isIsoDate(e.target.value) && setAnswers((p) => ({ ...p, asOfDate: e.target.value }))}
              />
            </label>
            <label>
              Reminder window (days)
              <input
                type="number"
                min={0}
                max={3650}
                value={answers.reminderLeadDays}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) setAnswers((p) => ({ ...p, reminderLeadDays: Math.floor(n) }));
                }}
              />
            </label>
            <label className="inline">
              <input
                type="checkbox"
                checked={sessionOnly}
                onChange={(e) => {
                  setSessionOnly(e.target.checked);
                  if (e.target.checked && idb.storageAvailable()) idb.wipeAll().catch(() => undefined);
                }}
              />
              Session only (keep nothing on this device)
            </label>
          </div>
          {report.gaps.length > 0 && (
            <div className="gaps">
              <h3>Gaps to close</h3>
              <ul>
                {report.gaps.map((g) => (
                  <li key={g.itemId}>{g.label} <span className={`badge status-${g.status}`}>{STATUS_LABEL[g.status]}</span></li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="pack-info" aria-label="Rule pack">
          <h2>{pack.pack.title}</h2>
          {pack.pack.description && <p>{pack.pack.description}</p>}
          <p className="muted">{pack.pack.contentStatement}</p>
        </section>

        {pack.sections.map((section) => {
          const items = section.items.filter((it) => {
            const r = report.items.find((x) => x.itemId === it.id);
            return r ? visible(r.status) : true;
          });
          if (items.length === 0) return null;
          return (
            <section key={section.id} className="checklist-section" aria-labelledby={`sec-${section.id}`}>
              <h2 id={`sec-${section.id}`}>{section.title}</h2>
              {section.description && <p className="muted">{section.description}</p>}
              {items.map((item) => {
                const r = report.items.find((x) => x.itemId === item.id)!;
                const a = answers.items[item.id] ?? { values: {} };
                const itemFiles = files.filter((f) => f.itemId === item.id);
                const synthetic = (a.attachments ?? []).filter((m) => m.synthetic && !files.some((f) => f.id === m.id));
                return (
                  <article key={item.id} className={`item status-border-${r.status}`} aria-labelledby={`item-${item.id}`}>
                    <div className="item-head">
                      <h3 id={`item-${item.id}`}>{item.label}</h3>
                      <span className="importance">{item.importance}</span>
                      <span className={`badge status-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                    </div>
                    {item.helpText && <p className="muted">{item.helpText}</p>}
                    <p className="reasons">{r.reasons.join(' · ')}</p>
                    {r.status !== 'not_applicable' || a.notApplicable ? (
                      <div className="fields">
                        {item.fields.map((f) => (
                          <FieldInput
                            key={f.id}
                            itemId={item.id}
                            field={f}
                            value={a.values[f.id] ?? null}
                            onChange={(v) => setField(item.id, f.id, v)}
                          />
                        ))}
                        {item.expiry?.tracksExpiry && (
                          <label>
                            Your interval (months, optional)
                            <input
                              type="number"
                              min={1}
                              max={600}
                              value={a.intervalMonths ?? ''}
                              placeholder="Used only if no next-due date is entered"
                              onChange={(e) => {
                                const n = e.target.value === '' ? null : Number(e.target.value);
                                updateItem(item.id, (cur) => ({ ...cur, intervalMonths: n && n > 0 ? Math.floor(n) : null }));
                              }}
                            />
                          </label>
                        )}
                      </div>
                    ) : null}
                    {item.attachment?.allowed && r.status !== 'not_applicable' && (
                      <div className="attachments">
                        <label className="file-label">
                          Attach files (PDF, PNG, JPEG; stay on this device)
                          <input
                            type="file"
                            multiple
                            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                            onChange={(e) => {
                              void onAttach(item.id, e.target.files, item.attachment?.acceptedTypes, item.attachment?.maxFiles ?? 5);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <ul>
                          {itemFiles.map((f) => (
                            <li key={f.id}>
                              {f.name} <span className="muted">({Math.max(1, Math.round(f.size / 1024))} KB)</span>{' '}
                              <button className="link" onClick={() => removeFile(f.id)} aria-label={`Remove ${f.name}`}>Remove</button>
                            </li>
                          ))}
                          {synthetic.map((m) => (
                            <li key={m.id}>{m.name} <span className="muted">(synthetic demo placeholder)</span></li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <label className="inline na-toggle">
                      <input
                        type="checkbox"
                        checked={!!a.notApplicable}
                        onChange={(e) => updateItem(item.id, (cur) => ({ ...cur, notApplicable: e.target.checked }))}
                      />
                      Not applicable to me
                    </label>
                  </article>
                );
              })}
            </section>
          );
        })}

        <section className="byok" aria-labelledby="byok-title">
          <h2 id="byok-title">Optional AI gap check (bring your own key)</h2>
          <p className="muted">
            Off by default. Uses your own Anthropic (Claude) or xAI (Grok) API key. The key is kept in memory only and forgotten when you close or reload the tab.
            Only the redacted summary below is sent, and only after you review it. Suggestions are advisory and never change the readiness result.
          </p>
          {!byokOpen ? (
            <button onClick={() => setByokOpen(true)}>Show optional AI gap check</button>
          ) : (
            <div className="byok-body">
              <div className="byok-controls">
                <label>
                  Provider
                  <select
                    value={provider}
                    onChange={(e) => {
                      const p = e.target.value as Provider;
                      setProvider(p);
                      setModel(PROVIDERS[p].defaultModel);
                    }}
                  >
                    {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                      <option key={p} value={p}>{PROVIDERS[p].label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Model
                  <input type="text" value={model} onChange={(e) => setModel(e.target.value)} />
                </label>
                <label>
                  Your API key (memory only)
                  <input type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                </label>
                <button onClick={() => { setApiKey(''); setAiResult(''); setAiError(''); }}>Forget key</button>
              </div>
              <h3>Exact payload that would be sent</h3>
              <pre className="payload" aria-label="Redacted payload preview">{payloadPreview(redacted)}</pre>
              <p className="muted">
                Redacted: no names, addresses, amounts, references, notes, file names or file contents. Your key is sent only as an authentication header to {PROVIDERS[provider].endpoint}.
              </p>
              <div className="toolbar">
                <button onClick={() => { setAiResult(simulateReview(redacted)); setAiError(''); }}>Simulate AI review (synthetic, offline)</button>
                <button className="primary" disabled={aiBusy} onClick={() => void sendAi()}>{aiBusy ? 'Sending…' : 'Send to my provider'}</button>
              </div>
              <p className="muted">
                Note: calling a provider API directly from a static page depends on the provider allowing browser (CORS) requests. If it is blocked, use the offline simulation or route through a small local proxy that you run and control. Your provider's terms apply to your use of your key.
              </p>
              {aiError && <p className="error" role="alert">{aiError}</p>}
              {aiResult && (
                <div className="ai-result">
                  <h3>Suggestions (advisory only)</h3>
                  <pre>{aiResult}</pre>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <section className="print-report" aria-hidden="true">
        <div className="banner"><strong>Unofficial organisational tool. Not advice.</strong> {DISCLAIMER_SHORT}</div>
        <h1>Readiness report: {pack.pack.title}</h1>
        <p>Evaluated as of {report.asOfDate} · Reminder window {report.reminderLeadDays} day(s) · Score <strong>{report.score}/100</strong></p>
        <p>
          Valid {report.counts.valid} · Expiring soon {report.counts.expiring_soon} · Expired {report.counts.expired} · Missing {report.counts.missing} · Not applicable {report.counts.not_applicable}
        </p>
        {pack.sections.map((s) => (
          <div key={s.id}>
            <h2>{s.title}</h2>
            <table>
              <thead><tr><th>Item</th><th>Importance</th><th>Status</th><th>Expiry / next due</th><th>Files</th><th>Notes</th></tr></thead>
              <tbody>
                {s.items.map((it) => {
                  const r = report.items.find((x) => x.itemId === it.id)!;
                  return (
                    <tr key={it.id}>
                      <td>{r.label}</td><td>{r.importance}</td><td>{STATUS_LABEL[r.status]}</td><td>{r.expiryDate ?? ''}</td><td>{r.attachmentCount}</td><td>{r.reasons.join('; ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        <p className="muted">{DISCLAIMER_SHORT}</p>
      </section>

      <footer className="footer">
        <Banner />
        <p className="muted">readyfolder · Apache-2.0 · No cookies, no analytics, no server. See DISCLAIMER.md, PRIVACY.md and SECURITY.md in the repository.</p>
      </footer>
    </>
  );
}

function FieldInput({ itemId, field, value, onChange }: { itemId: string; field: FieldDef; value: FieldValue; onChange: (v: FieldValue) => void }) {
  const id = `f-${itemId}-${field.id}`;
  const label = (
    <>
      {field.label}
      {field.sensitive && <span className="muted"> (sensitive: included in your ZIP export)</span>}
    </>
  );
  switch (field.type) {
    case 'boolean':
      // Tri-state: "not answered" must stay distinct from "No" (e.g. an unanswered gas-supply question
      // should not make the gas check "not applicable").
      return (
        <label htmlFor={id}>
          {label}
          <select
            id={id}
            value={value === true ? 'yes' : value === false ? 'no' : ''}
            onChange={(e) => onChange(e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null)}
          >
            <option value="">— not answered —</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      );
    case 'select':
      return (
        <label htmlFor={id}>
          {label}
          <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || null)}>
            <option value="">—</option>
            {(field.options ?? []).map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </label>
      );
    case 'textarea':
      return (
        <label htmlFor={id}>
          {label}
          <textarea id={id} rows={3} maxLength={field.maxLength ?? 3000} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} />
        </label>
      );
    case 'date':
      return (
        <label htmlFor={id}>
          {label}
          <input id={id} type="date" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || null)} />
        </label>
      );
    case 'number':
    case 'money':
      return (
        <label htmlFor={id}>
          {label}
          <input
            id={id}
            type="number"
            step={field.type === 'money' ? '0.01' : '1'}
            value={typeof value === 'number' ? value : ''}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          />
        </label>
      );
    default:
      return (
        <label htmlFor={id}>
          {label}
          <input
            id={id}
            type="text"
            maxLength={field.maxLength ?? 500}
            placeholder={field.placeholder}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      );
  }
}
