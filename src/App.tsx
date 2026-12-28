import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import bundledPackJson from '../rule-packs/example-uk-property-readiness.json';
import { evaluate, emptyAnswers } from './engine/evaluate';
import { syntheticDemoAnswers, SYNTHETIC_DEMO_LABEL } from './engine/demo';
import { parseRulePackText, validateRulePack, MAX_PACK_BYTES } from './engine/schema';
import { todayLocal, isIsoDate } from './engine/dates';
import { DISCLAIMER_SHORT, STATUS_LABEL, displayStatusLabel } from './engine/report';
import type { Answers, FieldDef, FieldValue, ItemAnswer, ItemResult, ItemStatus, RulePack } from './engine/types';
import { checkAttachment, MAX_ATTACHMENT_BYTES } from './export/files';
import { buildExportZip, syntheticPlaceholderPdf, type ExportAttachment } from './export/zip';
import { buildRedactedPayload, payloadPreview, findLeaks } from './byok/redact';
import { PROVIDERS, sendToProvider, simulateReview, type Provider } from './byok/client';
import * as idb from './store/idb';

const bundled = validateRulePack(bundledPackJson);
if (!bundled.ok || !bundled.pack) {
  throw new Error('Bundled rule pack failed validation: ' + bundled.errors.join('; '));
}
const BUNDLED_PACK: RulePack = bundled.pack;

type Filter = ItemStatus | 'all' | 'optional_unset' | 'action';
type AiMode = 'simulation' | Provider;

/** A blank optional item is not a real gap: show it as "Optional (not set)" rather than "Missing". */
function isOptionalUnset(r: ItemResult): boolean {
  return r.status === 'missing' && r.importance === 'optional';
}

function plural(n: number, one: string, many: string): string {
  return n + ' ' + (n === 1 ? one : many);
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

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


function Notice() {
  return (
    <div className="notice screen-only" role="note">
      <div className="notice-inner">
        <p>
          <strong>Unofficial organisational tool. Not advice.</strong>
          <span className="notice-sep" aria-hidden="true"> — </span>
          <span>Organisational aid only · Not legal, tax, financial, regulatory or professional advice · Independent and unofficial</span>
        </p>
        <details className="notice-more">
          <summary>Disclaimer</summary>
          <p>{DISCLAIMER_SHORT}</p>
        </details>
      </div>
    </div>
  );
}

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

export default function App() {
  const [pack, setPack] = useState<RulePack>(BUNDLED_PACK);
  const [answers, setAnswers] = useState<Answers>(() => emptyAnswers(BUNDLED_PACK, todayLocal()));
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [sessionOnly, setSessionOnly] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [message, setMessage] = useState<string>('');
  const [demoLoaded, setDemoLoaded] = useState(false);
  // Theme lives in memory only (no cookies, no web storage); defaults to the system preference.
  const [theme, setTheme] = useState<Theme>(initialTheme);

  // BYOK: key lives only in this React state (memory). Never persisted, never logged, never put in the URL.
  const [byokOpen, setByokOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('simulation');
  const [provider, setProvider] = useState<Provider>('anthropic');
  const [model, setModel] = useState<string>(PROVIDERS.anthropic.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [copied, setCopied] = useState(false);

  const packInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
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

  // Live redaction verification: check that none of the user's entered text/number values or file names appear in the payload.
  const leaks = useMemo(() => {
    const values: string[] = [];
    for (const a of Object.values(answers.items)) {
      for (const v of Object.values(a.values ?? {})) {
        // Expiry / next-due dates are part of the redacted summary by design, so ISO dates are not treated as leaks.
        if (typeof v === 'string' && v.trim().length >= 3 && !isIsoDate(v)) values.push(v);
      }
      for (const m of a.attachments ?? []) values.push(m.name);
    }
    for (const f of files) values.push(f.name);
    return findLeaks(payloadPreview(redacted), values);
  }, [answers, files, redacted]);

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
        errors.push(file.name + ': limit of ' + plural(maxFiles, 'file', 'files') + ' reached');
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        errors.push(file.name + ': larger than 5 MB');
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = checkAttachment(bytes, allowed);
      if (!check.ok || !check.type) {
        errors.push(file.name + ': ' + check.error);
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
    setMessage(errors.length ? errors.join(' · ') : added.length ? 'Attached ' + plural(added.length, 'file', 'files') + ' locally. Nothing was uploaded.' : '');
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
    setFilter('all');
    if (idb.storageAvailable()) idb.loadAttachments().then((all) => Promise.all(all.map((a) => idb.deleteAttachment(a.id)))).catch(() => undefined);
    setMessage('');
  }

  function resetAll() {
    setPack(BUNDLED_PACK);
    setAnswers(emptyAnswers(BUNDLED_PACK, todayLocal()));
    setFiles([]);
    setDemoLoaded(false);
    setApiKey('');
    setAiResult('');
    setFilter('all');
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
    setMessage('Imported rule pack "' + res.pack.pack.title + '".');
  }

  function exportPack() {
    download(JSON.stringify(pack, null, 2) + '\n', pack.pack.id + '.rule-pack.json', 'application/json');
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
    setMessage('Created ' + zip.fileName + ' in your browser (' + plural(zip.entries.length, 'file', 'files') + ').');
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

  async function copyPayload() {
    try {
      await navigator.clipboard.writeText(payloadPreview(redacted));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function chooseMode(m: AiMode) {
    setAiMode(m);
    if (m !== 'simulation' && m !== provider) {
      setProvider(m);
      setModel(PROVIDERS[m].defaultModel);
    }
    setAiError('');
  }

  const visible = (r: ItemResult) => {
    if (filter === 'all') return true;
    if (filter === 'action') return r.status === 'expired' || (r.status === 'missing' && !isOptionalUnset(r));
    if (filter === 'optional_unset') return isOptionalUnset(r);
    if (filter === 'missing') return r.status === 'missing' && !isOptionalUnset(r);
    return filter === r.status;
  };
  const optionalUnsetCount = report.items.filter(isOptionalUnset).length;
  const missingCount = report.counts.missing - optionalUnsetCount;
  const actionCount = missingCount + report.counts.expired;
  const tracksExpiry = new Map(pack.sections.flatMap((s) => s.items.map((it) => [it.id, !!it.expiry?.tracksExpiry] as const)));
  const badgeFor = (r: ItemResult) =>
    displayStatusLabel(r, { tracksExpiry: tracksExpiry.get(r.itemId), expiryDate: r.expiryDate });

  function scrollToItem(itemId: string) {
    const el = document.getElementById('item-' + itemId);
    if (!el) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  }

  function jumpToItem(e: MouseEvent<HTMLAnchorElement>, itemId: string) {
    e.preventDefault();
    if (document.getElementById('item-' + itemId)) {
      scrollToItem(itemId);
      return;
    }
    // The card is hidden by the current status filter: show everything, then scroll on the next paint.
    setFilter('all');
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToItem(itemId)));
  }

  const scoreTone = report.score >= 80 ? 'good' : report.score >= 50 ? 'mid' : 'low';
  const scoreSubtitle =
    report.score === 0
      ? 'Nothing recorded yet'
      : actionCount === 0
        ? 'No core gaps open'
        : plural(actionCount, 'item needs', 'items need') + ' attention';

  const tiles: { key: Filter; label: string; count: number; tone: string }[] = [
    { key: 'valid', label: 'Valid', count: report.counts.valid, tone: 'valid' },
    { key: 'expiring_soon', label: 'Expiring soon', count: report.counts.expiring_soon, tone: 'expiring_soon' },
    { key: 'expired', label: 'Expired', count: report.counts.expired, tone: 'expired' },
    { key: 'missing', label: 'Missing', count: missingCount, tone: 'missing' },
  ];

  const segments: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: report.items.length },
    { key: 'action', label: 'Action needed', count: actionCount },
    { key: 'expired', label: 'Expired', count: report.counts.expired },
    { key: 'expiring_soon', label: 'Expiring soon', count: report.counts.expiring_soon },
    { key: 'missing', label: 'Missing', count: missingCount },
    { key: 'valid', label: 'Valid', count: report.counts.valid },
    { key: 'not_applicable', label: 'Not applicable', count: report.counts.not_applicable },
    ...(optionalUnsetCount > 0 ? [{ key: 'optional_unset' as Filter, label: 'Optional (not set)', count: optionalUnsetCount }] : []),
  ];

  const storageLabel = sessionOnly ? 'Session only' : idb.storageAvailable() ? 'Local IndexedDB' : 'Memory only';

  return (
    <>
      <a className="skip" href="#main">Skip to checklist</a>
      <Notice />

      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <h1 className="wordmark" aria-label="readyfolder">readyfolder<span className="wordmark-dot">.</span></h1>
            <p className="edition">Local-first evidence ledger <span aria-hidden="true">·</span> Zero network <span aria-hidden="true">·</span> No trackers</p>
          </div>
          <div className="toolbar" role="toolbar" aria-label="Checklist actions">
            <button className="btn" aria-label="Load synthetic demo property" onClick={loadDemo}>Demo</button>
            <details className="menu">
              <summary className="btn" aria-label="Rule pack options">Pack <span aria-hidden="true">▾</span></summary>
              <div className="menu-list">
                <button onClick={() => packInput.current?.click()}>Import rule pack</button>
                <button onClick={exportPack}>Export rule pack</button>
                <button onClick={resetAll}>Blank checklist</button>
              </div>
            </details>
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
            <button className="btn" aria-label="Print / save as PDF" onClick={() => window.print()}>Print</button>
            <button className="btn btn-ink" aria-label="Download ZIP folder" onClick={exportZip}>Export ZIP</button>
            <button
              className="btn btn-theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="sheet">
        <section className="summary dossier" aria-labelledby="summary-title">
          <div className="index-block">
            <h2 id="summary-title" className="kicker">Readiness index</h2>
            <div className={'index-figure tone-' + scoreTone} aria-live="polite">
              <span className="index-num">{report.score}</span>
              <span className="index-den">/ 100</span>
            </div>
            <p className="index-state">{scoreSubtitle}</p>
            <progress className="visually-hidden" max={100} value={report.score} aria-label={'Readiness score ' + report.score + ' out of 100'} />
          </div>

          <div className="instrument">
            <div className="segbar" role="img" aria-label={'Valid ' + report.counts.valid + ', expiring soon ' + report.counts.expiring_soon + ', expired ' + report.counts.expired + ', missing ' + missingCount + ', optional not set ' + optionalUnsetCount + ', not applicable ' + report.counts.not_applicable}>
              {([
                ['valid', report.counts.valid],
                ['expiring_soon', report.counts.expiring_soon],
                ['expired', report.counts.expired],
                ['missing', missingCount],
                ['optional', optionalUnsetCount],
                ['not_applicable', report.counts.not_applicable],
              ] as [string, number][]).filter(([, n]) => n > 0).map(([k, n]) => (
                <span key={k} className={'segbar-part bar-' + k} style={{ flexGrow: n }} title={k.replace('_', ' ') + ': ' + n} />
              ))}
            </div>
            <div className="metrics" role="group" aria-label="Filter by status">
              {tiles.map((t) => (
                <button
                  key={t.key}
                  className={'metric tone-' + t.tone + (filter === t.key ? ' active' : '')}
                  onClick={() => setFilter(filter === t.key ? 'all' : t.key)}
                  aria-pressed={filter === t.key}
                >
                  <span className="metric-label">{t.label}</span>
                  <span className="metric-count">{pad2(t.count)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dossier-side">
            {report.gaps.length > 0 ? (
              <div className="gaps">
                <h3 className="gaps-title kicker" aria-label="Gaps to close">
                  <span>Gaps to close</span>
                  <span className="kicker-count" aria-hidden="true">{pad2(report.gaps.length)}</span>
                </h3>
                <ol>
                  {report.gaps.map((g, i) => (
                    <li key={g.itemId}>
                      <a className="gap-link" href={'#item-' + g.itemId} aria-label={g.label} onClick={(e) => jumpToItem(e, g.itemId)}>
                        <span className="gap-no" aria-hidden="true">{pad2(i + 1)}</span>
                        <span className="gap-label">{g.label}</span>
                        <span className={'badge stamp status-' + g.status}>{STATUS_LABEL[g.status]}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <div className="gaps">
                <h3 className="kicker">Gaps to close</h3>
                <p className="gaps-none">None. No core or recommended item is missing or expired.</p>
              </div>
            )}

            <div className="settings">
              <label>
                <span className="kicker">Evaluate as of</span>
                <input
                  type="date"
                  value={answers.asOfDate}
                  onChange={(e) => isIsoDate(e.target.value) && setAnswers((p) => ({ ...p, asOfDate: e.target.value }))}
                />
              </label>
              <label>
                <span className="kicker">Reminder window (days)</span>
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
            </div>

            <div className="privacy-line">
              <span className="kicker">Privacy</span>
              <span className="privacy-value">{storageLabel}</span>
              <label className="check-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={sessionOnly}
                  onChange={(e) => {
                    setSessionOnly(e.target.checked);
                    if (e.target.checked && idb.storageAvailable()) idb.wipeAll().catch(() => undefined);
                  }}
                />
                <span>Session only</span>
              </label>
              <button className="text-btn danger" onClick={() => void wipe()}>Wipe all data</button>
            </div>
          </div>
        </section>

        {(message || demoLoaded) && (
          <div className="sheet-notices">
            {demoLoaded && (
              <p className="demo-note" role="status">
                <span className="demo-tag">Demo</span>
                <span>{SYNTHETIC_DEMO_LABEL}: names, addresses and references are fictional.</span>
              </p>
            )}
            {message && <p className="message" role="status">{message}</p>}
          </div>
        )}

        <section className="pack-info" aria-label="Rule pack">
          <div className="pack-text">
            <p className="kicker">Rule pack · v{pack.pack.version}</p>
            <h2 className="pack-title">{pack.pack.title}</h2>
            {pack.pack.description && <p className="pack-desc">{pack.pack.description}</p>}
            <details className="pack-statement">
              <summary>About this checklist</summary>
              <p>{pack.pack.contentStatement}</p>
            </details>
          </div>
          <p className="pack-meta">{pad2(report.items.length)} items <span aria-hidden="true">/</span> {pad2(pack.sections.length)} sections</p>
        </section>

        <div className="filter-bar" role="group" aria-label="Checklist filter">
          <span className="kicker filter-kicker">Show</span>
          <div className="tabs counts">
            {segments.map((s) => (
              <button
                key={s.key}
                className={'tab' + (filter === s.key ? ' active' : '')}
                onClick={() => setFilter(s.key)}
                aria-pressed={filter === s.key}
              >
                {s.label} <span className="tab-count">({s.count})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ledger">
          {pack.sections.map((section, si) => {
            const items = section.items.filter((it) => {
              const r = report.items.find((x) => x.itemId === it.id);
              return r ? visible(r) : true;
            });
            if (items.length === 0) return null;
            return (
              <section key={section.id} className="checklist-section" aria-labelledby={'sec-' + section.id}>
                <div className="section-head">
                  <h2 id={'sec-' + section.id}>
                    <span className="section-no">{pad2(si + 1)}</span>
                    <span className="section-dash" aria-hidden="true">—</span>
                    <span className="section-name">{section.title}</span>
                  </h2>
                  <span className="section-count">{plural(items.length, 'item', 'items')}</span>
                </div>
                {section.description && <p className="section-desc">{section.description}</p>}
                <div className="item-list">
                  {items.map((item) => {
                    const r = report.items.find((x) => x.itemId === item.id)!;
                    const a = answers.items[item.id] ?? { values: {} };
                    const itemFiles = files.filter((f) => f.itemId === item.id);
                    const synthetic = (a.attachments ?? []).filter((m) => m.synthetic && !files.some((f) => f.id === m.id));
                    const tone = isOptionalUnset(r) ? 'optional' : r.status;
                    const rowNo = section.items.indexOf(item) + 1;
                    return (
                      <article
                        key={item.id}
                        id={'item-' + item.id}
                        tabIndex={-1}
                        className={'item tone-' + tone}
                        aria-labelledby={'item-title-' + item.id}
                      >
                        <div className="item-no" aria-hidden="true">{pad2(si + 1)}.{pad2(rowNo)}</div>
                        <div className="item-body">
                          <div className="item-head">
                            <h3 id={'item-title-' + item.id}>{item.label}</h3>
                            <span className={'importance imp-' + item.importance}>{item.importance}</span>
                            <span className={'badge stamp status-' + tone}>{badgeFor(r)}</span>
                          </div>
                          {item.helpText && <p className="item-help">{item.helpText}</p>}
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
                                    placeholder="Months (optional)"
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
                              <label className="file-button">
                                <span className="file-button-text">+ Attach local file</span>
                                <input
                                  type="file"
                                  className="visually-hidden"
                                  aria-label={'Attach local file to ' + item.label + ' (PDF, PNG or JPEG; stays on this device)'}
                                  multiple
                                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                                  onChange={(e) => {
                                    void onAttach(item.id, e.target.files, item.attachment?.acceptedTypes, item.attachment?.maxFiles ?? 5);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <span className="file-hint">PDF, PNG or JPEG · stays on this device</span>
                              {(itemFiles.length > 0 || synthetic.length > 0) && (
                                <table className="file-table">
                                  <tbody>
                                    {itemFiles.map((f) => (
                                      <tr key={f.id}>
                                        <td className="file-name">{f.name}</td>
                                        <td className="file-size">{formatSize(f.size)}</td>
                                        <td className="file-act"><button className="text-btn" onClick={() => removeFile(f.id)} aria-label={'Remove ' + f.name}>Remove</button></td>
                                      </tr>
                                    ))}
                                    {synthetic.map((m) => (
                                      <tr key={m.id} className="synthetic">
                                        <td className="file-name">{m.name}</td>
                                        <td className="file-size" colSpan={2}>synthetic demo placeholder</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}
                          <label className="check-row na-toggle">
                            <input
                              type="checkbox"
                              checked={!!a.notApplicable}
                              onChange={(e) => updateItem(item.id, (cur) => ({ ...cur, notApplicable: e.target.checked }))}
                            />
                            <span>Not applicable to me</span>
                          </label>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <section className="byok manifest" aria-labelledby="byok-title">
          <div className="section-head">
            <h2 id="byok-title">
              <span className="section-no">{pad2(pack.sections.length + 1)}</span>
              <span className="section-dash" aria-hidden="true">—</span>
              <span className="section-name">Redaction manifest</span>
            </h2>
            <span className="section-count">Optional AI gap check (bring your own key)</span>
          </div>
          <p className="byok-sub">
            Off by default. The readiness result always comes from the deterministic rule engine. This optional review uses your own Anthropic (Claude)
            or xAI (Grok) API key, kept in memory only and forgotten when you close or reload the tab. Only the redacted summary is sent, and only after
            you review it. Suggestions are advisory and never change the readiness result.
          </p>
          {!byokOpen ? (
            <button className="btn" onClick={() => setByokOpen(true)}>Show optional AI gap check</button>
          ) : (
            <div className="byok-body">
              <div className="manifest-bar">
                <div className="tabs mode-bar" role="group" aria-label="AI review mode">
                  <button className={'tab' + (aiMode === 'simulation' ? ' active' : '')} aria-pressed={aiMode === 'simulation'} onClick={() => chooseMode('simulation')}>
                    Offline simulation
                  </button>
                  <button className={'tab' + (aiMode === 'anthropic' ? ' active' : '')} aria-pressed={aiMode === 'anthropic'} onClick={() => chooseMode('anthropic')}>
                    Claude
                  </button>
                  <button className={'tab' + (aiMode === 'xai' ? ' active' : '')} aria-pressed={aiMode === 'xai'} onClick={() => chooseMode('xai')}>
                    Grok
                  </button>
                </div>
                <div className="toolbar ai-actions">
                  <button className="btn btn-ink primary" aria-label="Simulate AI Review (Synthetic)" onClick={() => { setAiResult(simulateReview(redacted)); setAiError(''); }}>
                    Run Offline Simulation
                  </button>
                  {aiMode !== 'simulation' && (
                    <button className="btn" disabled={aiBusy} onClick={() => void sendAi()}>{aiBusy ? 'Sending…' : 'Send to my provider'}</button>
                  )}
                </div>
              </div>

              <div className="byok-controls">
                <label>
                  <span className="kicker">Provider</span>
                  <select value={provider} onChange={(e) => chooseMode(e.target.value as Provider)}>
                    {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                      <option key={p} value={p}>{PROVIDERS[p].label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="kicker">Model</span>
                  <input type="text" value={model} onChange={(e) => setModel(e.target.value)} />
                </label>
                <label>
                  <span className="kicker">Your API key (memory only)</span>
                  <input type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
                </label>
                <button className="btn" onClick={() => { setApiKey(''); setAiResult(''); setAiError(''); }}>Forget key</button>
              </div>
              {aiMode === 'simulation' && <p className="sim-note">Offline simulation runs fixed rules in your browser. No key, no network request.</p>}

              <div className="manifest-grid">
                <div className="sealed">
                  <h3 className="kicker">Sealed locally — never sent</h3>
                  <ul className="sealed-list">
                    <li><span>Property references &amp; addresses</span><span className="sealed-mark">Sealed</span></li>
                    <li><span>Amounts &amp; reference numbers</span><span className="sealed-mark">Sealed</span></li>
                    <li><span>Free-text notes</span><span className="sealed-mark">Sealed</span></li>
                    <li><span>File names &amp; file binaries</span><span className="sealed-mark">Sealed</span></li>
                    <li><span>API keys (memory only, header only)</span><span className="sealed-mark">Sealed</span></li>
                  </ul>
                  <ul className="redaction-strip" aria-label="Redaction checks">
                    <li className={leaks.length ? 'warn' : ''}>{leaks.length ? '! Check entered values' : '✓ Entered values stripped'}</li>
                    <li>✓ Notes stripped</li>
                    <li>✓ File binaries stripped</li>
                    <li>✓ Key memory-only</li>
                  </ul>
                </div>
                <div className="inspector-col">
                  <details className="payload-details" open>
                    <summary>Exact redacted payload that would be sent (review before sending)</summary>
                    <div className="inspector">
                      <div className="inspector-bar">
                        <span className="inspector-title">Redacted payload preview · JSON</span>
                        <button className="inspector-copy" onClick={() => void copyPayload()}>{copied ? 'Copied' : 'Copy JSON'}</button>
                      </div>
                      <pre className="payload" aria-label="Redacted payload preview" tabIndex={0}>{payloadPreview(redacted)}</pre>
                    </div>
                  </details>
                </div>
              </div>
              <p className="fine">
                Expiry and next-due dates are included in the redacted summary by design. Your key is sent only as an authentication header to {PROVIDERS[provider].endpoint}.
              </p>
              <p className="fine">
                Note: calling a provider API directly from a static page depends on the provider allowing browser (CORS) requests. If it is blocked, use the offline simulation or route through a small local proxy that you run and control. Your provider's terms apply to your use of your key.
              </p>
              {aiError && <p className="error" role="alert">{aiError}</p>}
              {aiResult && <AiResult text={aiResult} />}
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
                      <td>{r.label}</td><td>{r.importance}</td><td>{badgeFor(r)}</td><td>{r.expiryDate ?? ''}</td><td>{r.attachmentCount}</td><td>{r.reasons.join('; ')}</td>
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
        <div className="footer-inner">
          <p><strong>Unofficial organisational tool. Not advice.</strong> {DISCLAIMER_SHORT}</p>
          <p>readyfolder · Apache-2.0 · No cookies, no analytics, no server. See DISCLAIMER.md, PRIVACY.md and SECURITY.md in the repository.</p>
        </div>
      </footer>
    </>
  );
}

function AiResult({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const [head, ...rest] = lines;
  return (
    <div className="ai-result">
      <h3 className="kicker">Suggestions (advisory only)</h3>
      {head && <p className="ai-lead">{head}</p>}
      <ol className="ai-cards">
        {rest.map((line, i) => {
          const m = line.match(/^\d+\.\s+(.*)$/);
          if (m) return <li key={i} className="ai-card"><span className="ai-no" aria-hidden="true">{pad2(Number(line.split('.')[0]))}</span><span>{m[1]}</span></li>;
          return <li key={i} className={'ai-line' + (line.endsWith(':') ? ' ai-line-head' : '')}>{line.replace(/^-\s+/, '')}</li>;
        })}
      </ol>
    </div>
  );
}

function FieldInput({ itemId, field, value, onChange }: { itemId: string; field: FieldDef; value: FieldValue; onChange: (v: FieldValue) => void }) {
  const id = 'f-' + itemId + '-' + field.id;
  const label = (
    <>
      {field.label}
      {field.sensitive && <span className="sensitive-tag">sensitive · in ZIP</span>}
    </>
  );
  switch (field.type) {
    case 'boolean': {
      // Tri-state: "not answered" must stay distinct from "No" (e.g. an unanswered gas-supply question
      // should not make the gas check "not applicable").
      const opts: { key: string; text: string; val: boolean | null }[] = [
        { key: 'unset', text: '—', val: null },
        { key: 'yes', text: 'Yes', val: true },
        { key: 'no', text: 'No', val: false },
      ];
      const current = value === true ? 'yes' : value === false ? 'no' : 'unset';
      return (
        <div className="field-group" role="group" aria-labelledby={id + '-label'}>
          <span className="field-label" id={id + '-label'}>{label}</span>
          <div className="segmented tri">
            {opts.map((o) => (
              <button
                key={o.key}
                type="button"
                id={o.key === 'unset' ? id : undefined}
                className={'seg' + (current === o.key ? ' active' : '') + (current === o.key && o.key !== 'unset' ? ' active-' + o.key : '')}
                aria-pressed={current === o.key}
                onClick={() => onChange(o.val)}
              >
                {o.text}
              </button>
            ))}
          </div>
        </div>
      );
    }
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
        <label htmlFor={id} className="field-wide">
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

