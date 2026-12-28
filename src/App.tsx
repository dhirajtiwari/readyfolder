import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderCheck,
  Home,
  ChevronDown,
  Upload,
  Lock,
  Settings,
  ShieldCheck,
  FileText,
  Folder,
  Check,
  Clock,
  AlertCircle,
  Minus,
  Paperclip,
  FileCheck2,
  FileClock,
  FileWarning,
  X,
  FolderOpen,
  RotateCcw,
  Pencil,
} from 'lucide-react';
import bundledPackJson from '../rule-packs/example-uk-property-readiness.json';
import { evaluate, emptyAnswers } from './engine/evaluate';
import { syntheticDemoAnswers } from './engine/demo';
import { parseRulePackText, validateRulePack, MAX_PACK_BYTES } from './engine/schema';
import { todayLocal, isIsoDate } from './engine/dates';
import { DISCLAIMER_SHORT, displayStatusLabel } from './engine/report';
import type { Answers, FieldDef, FieldValue, ItemAnswer, ItemDef, ItemResult, RulePack } from './engine/types';
import { checkAttachment, MAX_ATTACHMENT_BYTES } from './export/files';
import { buildExportZip, syntheticPlaceholderPdf, type ExportAttachment } from './export/zip';
import { buildRedactedPayload, payloadPreview, findLeaks } from './byok/redact';
import { PROVIDERS, sendToProvider, simulateReview, type Provider } from './byok/client';
import * as idb from './store/idb';
import { HouseIllustration } from './components/HouseIllustration';
import { ProgressRing } from './components/ProgressRing';
import { RenewalOutlook, formatShortDate } from './components/RenewalOutlook';
import { PrivacyDrawer, SettingsDrawer, DisclaimerModal, type AiMode } from './components/Drawers';

const bundled = validateRulePack(bundledPackJson);
if (!bundled.ok || !bundled.pack) {
  throw new Error('Bundled rule pack failed validation: ' + bundled.errors.join('; '));
}
const BUNDLED_PACK: RulePack = bundled.pack;

type Filter = 'all' | 'attention' | 'due_soon' | 'sorted';
type RingGroup = 'safety' | 'tenancy' | 'insurance' | 'files';

interface LocalFile {
  id: string;
  itemId: string;
  name: string;
  type: string;
  size: number;
  bytes: Uint8Array;
}

function isOptionalUnset(r: ItemResult): boolean {
  return r.status === 'missing' && r.importance === 'optional';
}

function isAttention(r: ItemResult): boolean {
  return r.status === 'expired' || (r.status === 'missing' && r.importance !== 'optional');
}

function plural(n: number, one: string, many: string): string {
  return n + ' ' + (n === 1 ? one : many);
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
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

function groupForSection(sectionId: string): 'safety' | 'tenancy' | 'insurance' {
  if (sectionId === 'safety-checks' || sectionId === 'energy') return 'safety';
  if (sectionId === 'property-basics' || sectionId === 'tenancy-paperwork') return 'tenancy';
  return 'insurance';
}

function toneForPercent(pct: number, hasData: boolean): 'sage' | 'amber' | 'coral' | 'mist' {
  if (!hasData) return 'mist';
  if (pct >= 80) return 'sage';
  if (pct >= 50) return 'amber';
  return 'coral';
}

function cardTone(r: ItemResult): 'sorted' | 'due_soon' | 'attention' | 'optional' | 'not_applicable' {
  if (r.status === 'valid') return 'sorted';
  if (r.status === 'expiring_soon') return 'due_soon';
  if (r.status === 'not_applicable') return 'not_applicable';
  if (isOptionalUnset(r)) return 'optional';
  return 'attention';
}

function cardPillLabel(r: ItemResult, item: ItemDef): string {
  if (r.status === 'valid') {
    if (item.expiry?.tracksExpiry && !r.expiryDate) return 'Valid (no expiry date set)';
    return 'Sorted';
  }
  if (r.status === 'expiring_soon') {
    if (r.daysUntilExpiry === 0) return 'Due today';
    if (r.daysUntilExpiry !== null) return 'Due in ' + plural(r.daysUntilExpiry, 'day', 'days');
    return 'Due soon';
  }
  if (r.status === 'expired') return 'Expired';
  if (r.status === 'not_applicable') return 'Not needed';
  if (isOptionalUnset(r)) return 'Optional';
  return 'Missing';
}

function cardSubtitle(r: ItemResult, item: ItemDef): string {
  if (r.status === 'expired' && r.expiryDate) return 'Expired ' + formatShortDate(r.expiryDate);
  if (r.status === 'expiring_soon' && r.expiryDate) return 'Expires ' + formatShortDate(r.expiryDate);
  if (r.status === 'valid') {
    if (r.expiryDate) return 'Expires ' + formatShortDate(r.expiryDate);
    if (item.expiry?.tracksExpiry) return 'No expiry date set';
    return r.attachmentCount > 0 ? 'Recorded · ' + plural(r.attachmentCount, 'file', 'files') : 'Recorded';
  }
  if (r.status === 'not_applicable') {
    return r.reasons[0] ?? 'Not applicable to this property';
  }
  if (isOptionalUnset(r)) return 'Optional — click to add';
  return 'Missing — click to add';
}

export default function App() {
  const [pack, setPack] = useState<RulePack>(BUNDLED_PACK);
  const [answers, setAnswers] = useState<Answers>(() => emptyAnswers(BUNDLED_PACK, todayLocal()));
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [sessionOnly, setSessionOnly] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [ringFilter, setRingFilter] = useState<RingGroup | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string>('');
  const [demoLoaded, setDemoLoaded] = useState(false);

  // Popovers, drawers & modals
  const [propMenuOpen, setPropMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);

  // BYOK: memory-only API key (never persisted, never logged)
  const [aiMode, setAiMode] = useState<AiMode>('simulation');
  const [provider, setProvider] = useState<Provider>('anthropic');
  const [model, setModel] = useState<string>(PROVIDERS.anthropic.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [copied, setCopied] = useState(false);

  const packInput = useRef<HTMLInputElement>(null);
  const checklistRef = useRef<HTMLDivElement>(null);

  // Load saved state once from IndexedDB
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
        setFiles(
          stored.map((s) => ({
            id: s.id,
            itemId: s.itemId,
            name: s.name,
            type: s.type,
            size: s.size,
            bytes: new Uint8Array(s.bytes),
          })),
        );
      } catch {
        /* continue in memory */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist answers/pack locally unless session-only
  useEffect(() => {
    if (!loaded || sessionOnly || !idb.storageAvailable()) return;
    idb.saveState({ pack, answers }).catch(() => undefined);
  }, [pack, answers, loaded, sessionOnly]);

  const report = useMemo(() => evaluate(pack, answers), [pack, answers]);
  const redacted = useMemo(() => buildRedactedPayload(pack, report), [pack, report]);

  const allItems = useMemo(() => {
    const out: { item: ItemDef; sectionId: string; sectionTitle: string }[] = [];
    for (const s of pack.sections) {
      for (const item of s.items) {
        out.push({ item, sectionId: s.id, sectionTitle: s.title });
      }
    }
    return out;
  }, [pack]);

  const itemDefMap = useMemo(() => new Map(allItems.map((x) => [x.item.id, x.item])), [allItems]);
  const resultMap = useMemo(() => new Map(report.items.map((r) => [r.itemId, r])), [report]);

  const leaks = useMemo(() => {
    const values: string[] = [];
    for (const a of Object.values(answers.items)) {
      for (const v of Object.values(a.values ?? {})) {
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
      attachments: list
        .filter((f) => f.itemId === itemId)
        .map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size })),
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
    setMessage(
      errors.length
        ? errors.join(' · ')
        : added.length
          ? 'Attached ' + plural(added.length, 'file', 'files') + ' locally. Nothing was uploaded.'
          : '',
    );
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
    setRingFilter(null);
    setExpandedId(null);
    setPropMenuOpen(false);
    if (idb.storageAvailable()) {
      idb.loadAttachments()
        .then((all) => Promise.all(all.map((a) => idb.deleteAttachment(a.id))))
        .catch(() => undefined);
    }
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
    setRingFilter(null);
    setExpandedId(null);
    setPropMenuOpen(false);
    setMessage('Started a blank folder.');
  }

  async function wipe() {
    if (!window.confirm('Delete all answers, attachments and any imported checklist from this browser?')) return;
    if (idb.storageAvailable()) await idb.wipeAll().catch(() => undefined);
    resetAll();
    setMessage('All local data wiped.');
  }

  async function importPack(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_PACK_BYTES) {
      setMessage('Checklist file is larger than 5 MB.');
      return;
    }
    const res = parseRulePackText(await file.text());
    if (!res.ok || !res.pack) {
      setMessage('Checklist file rejected: ' + res.errors.slice(0, 4).join(' · '));
      return;
    }
    setPack(res.pack);
    setAnswers(emptyAnswers(res.pack, todayLocal()));
    setFiles([]);
    setDemoLoaded(false);
    setFilter('all');
    setRingFilter(null);
    setExpandedId(null);
    setMessage('Imported checklist "' + res.pack.pack.title + '".');
  }

  function exportPack() {
    download(JSON.stringify(pack, null, 2) + '\n', pack.pack.id + '.rule-pack.json', 'application/json');
  }

  function collectAttachments(): ExportAttachment[] {
    const out: ExportAttachment[] = files.map((f) => ({ itemId: f.itemId, name: f.name, bytes: f.bytes }));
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
    setMessage('Created ' + zip.fileName + ' (' + plural(zip.entries.length, 'file', 'files') + ') on this device.');
  }

  async function sendAi() {
    if (!apiKey.trim()) {
      setAiError('Enter your own API key, or run the Offline Simulation.');
      return;
    }
    setAiBusy(true);
    setAiError('');
    setAiResult('');
    try {
      const text = await sendToProvider(provider, apiKey.trim(), model.trim() || PROVIDERS[provider].defaultModel, redacted);
      setAiResult(text || '(No response text returned.)');
    } catch (e) {
      setAiError(
        (e instanceof Error ? e.message : 'Request failed') +
          '. If blocked by browser CORS, use the Offline Simulation or a local proxy you control.',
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

  // Property label for top-center pill
  const propertyName = useMemo(() => {
    const ref = answers.items['property-details']?.values?.propertyRef;
    if (typeof ref === 'string' && ref.trim()) {
      return demoLoaded ? ref.trim() + ' (Demo)' : ref.trim();
    }
    return demoLoaded ? 'Demo property' : 'My property';
  }, [answers, demoLoaded]);

  // 4 Apple Health progress rings
  const ringData = useMemo(() => {
    const calcGroup = (group: 'safety' | 'tenancy' | 'insurance') => {
      const groupResults = report.items.filter((r) => groupForSection(r.sectionId) === group && r.status !== 'not_applicable');
      const nonOptionalUnset = groupResults.filter((r) => !isOptionalUnset(r));
      const pool = nonOptionalUnset.length > 0 ? nonOptionalUnset : groupResults;
      if (pool.length === 0) return { pct: 100, hasData: false };
      let sum = 0;
      let anyAnswered = false;
      for (const r of pool) {
        if (r.status === 'valid') { sum += 100; anyAnswered = true; }
        else if (r.status === 'expiring_soon') { sum += 75; anyAnswered = true; }
        else if (r.status === 'expired') { anyAnswered = true; }
      }
      return { pct: Math.round(sum / pool.length), hasData: anyAnswered };
    };

    const attachable = report.items.filter((r) => {
      const def = itemDefMap.get(r.itemId);
      return def?.attachment?.allowed && r.status !== 'not_applicable';
    });
    const withFile = attachable.filter((r) => r.attachmentCount > 0).length;
    const filesPct = attachable.length > 0 ? Math.round((withFile / attachable.length) * 100) : 0;

    const safety = calcGroup('safety');
    const tenancy = calcGroup('tenancy');
    const insurance = calcGroup('insurance');

    return [
      { id: 'safety' as const, label: 'Safety', percent: safety.pct, tone: toneForPercent(safety.pct, safety.hasData), icon: ShieldCheck },
      { id: 'tenancy' as const, label: 'Tenancy', percent: tenancy.pct, tone: toneForPercent(tenancy.pct, tenancy.hasData), icon: Home },
      { id: 'insurance' as const, label: 'Insurance', percent: insurance.pct, tone: toneForPercent(insurance.pct, insurance.hasData), icon: FileText },
      { id: 'files' as const, label: 'Files', percent: filesPct, tone: toneForPercent(filesPct, withFile > 0), icon: Folder },
    ];
  }, [report, itemDefMap]);

  // Hero headline & subline
  const isBlankFolder = report.score === 0 && report.counts.valid === 0 && report.counts.expiring_soon === 0 && report.counts.expired === 0;
  const attentionCount = report.items.filter(isAttention).length;
  const dueSoonCount = report.counts.expiring_soon;
  const sortedCount = report.counts.valid;

  const heroHeadline = isBlankFolder
    ? "Let's get your folder started"
    : attentionCount === 0 && dueSoonCount === 0
      ? 'Your folder is all set'
      : report.score >= 70
        ? 'Your folder is mostly ready'
        : report.score >= 40
          ? 'Your folder is coming together'
          : 'Your folder needs a few details';

  function openAndFocusItem(itemId: string) {
    setFilter('all');
    setRingFilter(null);
    setExpandedId(itemId);
    setAttachMenuOpen(false);
    setPropMenuOpen(false);
    setTimeout(() => {
      const el = document.getElementById('item-' + itemId);
      if (el) {
        el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    }, 20);
  }

  function jumpToAttention() {
    setRingFilter(null);
    setFilter('attention');
    const first = report.items.find(isAttention);
    if (first) setExpandedId(first.itemId);
    checklistRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  function jumpToDueSoon() {
    setRingFilter(null);
    setFilter('due_soon');
    const first = report.items.find((r) => r.status === 'expiring_soon');
    if (first) setExpandedId(first.itemId);
    checklistRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  function toggleRing(group: RingGroup) {
    const next = ringFilter === group ? null : group;
    setRingFilter(next);
    if (next) {
      setFilter('all');
      checklistRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }

  const visibleItems = useMemo(() => {
    return allItems.filter(({ item, sectionId }) => {
      const r = resultMap.get(item.id);
      if (!r) return false;
      if (ringFilter === 'files') {
        if (!item.attachment?.allowed || r.status === 'not_applicable') return false;
      } else if (ringFilter) {
        if (groupForSection(sectionId) !== ringFilter) return false;
      }
      if (filter === 'attention') return isAttention(r);
      if (filter === 'due_soon') return r.status === 'expiring_soon';
      if (filter === 'sorted') return r.status === 'valid';
      return true;
    });
  }, [allItems, resultMap, ringFilter, filter]);

  const attachableItems = useMemo(
    () => allItems.filter(({ item }) => item.attachment?.allowed && resultMap.get(item.id)?.status !== 'not_applicable'),
    [allItems, resultMap],
  );

  const storageLabel = sessionOnly
    ? 'Session only — cleared when you close this tab'
    : idb.storageAvailable()
      ? 'Saved privately on this device'
      : 'Memory only in this browser';

  const printBadge = (r: ItemResult) =>
    displayStatusLabel(r, { tracksExpiry: !!itemDefMap.get(r.itemId)?.expiry?.tracksExpiry, expiryDate: r.expiryDate });

  return (
    <div className="app-bg">
      {/* Subtle botanical daylight accents (pure CSS/SVG, zero external images) */}
      <div className="sunlight-wash" aria-hidden="true" />

      <div className="page-shell screen-only">
        {/* Minimal Top Bar */}
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <FolderCheck size={20} strokeWidth={2.1} />
            </span>
            <h1 className="brand-wordmark">readyfolder</h1>
          </div>

          <div className="prop-selector-wrap">
            <button
              type="button"
              className="glass-pill prop-pill"
              aria-expanded={propMenuOpen}
              aria-haspopup="menu"
              onClick={() => { setPropMenuOpen((v) => !v); setAttachMenuOpen(false); }}
            >
              <Home size={16} strokeWidth={2} aria-hidden="true" />
              <span className="prop-pill-text">{propertyName}</span>
              <ChevronDown size={15} strokeWidth={2} aria-hidden="true" className={'chev' + (propMenuOpen ? ' open' : '')} />
            </button>

            {propMenuOpen && (
              <div className="glass-popover prop-popover" role="menu">
                <button type="button" role="menuitem" className="popover-item" onClick={loadDemo}>
                  <FolderOpen size={15} />
                  <span>Load Demo Property</span>
                </button>
                <button type="button" role="menuitem" className="popover-item" onClick={resetAll}>
                  <RotateCcw size={15} />
                  <span>Start Blank Folder</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="popover-item"
                  onClick={() => openAndFocusItem('property-details')}
                >
                  <Pencil size={15} />
                  <span>Edit property name &amp; details</span>
                </button>
              </div>
            )}
          </div>

          <div className="topbar-right">
            <button type="button" className="glass-pill export-pill" onClick={exportZip}>
              <Upload size={15} strokeWidth={2} aria-hidden="true" />
              <span>Export PDF &amp; ZIP</span>
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              aria-label="Privacy & AI Helper"
              title="Privacy & AI Helper"
              onClick={() => setPrivacyOpen(true)}
            >
              <Lock size={17} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              aria-label="Settings & Packs"
              title="Settings & Packs"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={17} strokeWidth={2} />
            </button>
          </div>
        </header>

        <main className="main-stack">
          {/* Hero Frosted Glass Card */}
          <section
            className="glass-card hero-card"
            aria-label={'Readiness score ' + report.score + ' out of 100'}
          >
            <div className="hero-left">
              <HouseIllustration />
              <div className="hero-copy">
                <h2 className="hero-headline">{heroHeadline}</h2>
                {isBlankFolder ? (
                  <p className="hero-sub">
                    Add your property details below, or{' '}
                    <button type="button" className="hero-inline-btn" onClick={loadDemo}>
                      load the demo property
                    </button>
                  </p>
                ) : attentionCount > 0 ? (
                  <p className="hero-sub">
                    and{' '}
                    <button type="button" className="hero-attention-btn" onClick={jumpToAttention}>
                      {plural(attentionCount, 'item needs', 'items need')} attention
                    </button>
                  </p>
                ) : dueSoonCount > 0 ? (
                  <p className="hero-sub">
                    and{' '}
                    <button type="button" className="hero-due-btn" onClick={jumpToDueSoon}>
                      {plural(dueSoonCount, 'item is', 'items are')} due soon
                    </button>
                  </p>
                ) : (
                  <p className="hero-sub hero-sub-calm">Everything is up to date.</p>
                )}
              </div>
            </div>

            <div className="hero-rings" role="group" aria-label="Readiness by category">
              {ringData.map((r) => (
                <ProgressRing
                  key={r.id}
                  id={r.id}
                  label={r.label}
                  percent={r.percent}
                  icon={r.icon}
                  tone={r.tone}
                  active={ringFilter === r.id}
                  onClick={() => toggleRing(r.id)}
                />
              ))}
            </div>
          </section>

          {/* 12-Month Renewal Outlook Glass Card */}
          <RenewalOutlook
            asOfDate={answers.asOfDate}
            items={report.items}
            onSelectItem={openAndFocusItem}
          />

          {/* Quiet status toast (only when user takes an action) */}
          {message && (
            <div className="status-toast" role="status">
              <span>{message}</span>
              <button type="button" className="toast-close" aria-label="Dismiss notice" onClick={() => setMessage('')}>
                <X size={14} />
              </button>
            </div>
          )}

          {/* Filter Pills + 2-Column Frosted Glass Checklist Grid */}
          <section ref={checklistRef} className="checklist-wrap" aria-label="Property documents">
            <div className="filter-row">
              <div className="filter-pills" role="group" aria-label="Filter documents">
                {(
                  [
                    { key: 'all', label: 'All', count: report.items.length },
                    { key: 'attention', label: 'Needs attention', count: attentionCount },
                    { key: 'due_soon', label: 'Due soon', count: dueSoonCount },
                    { key: 'sorted', label: 'Sorted', count: sortedCount },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={'filter-pill' + (filter === f.key ? ' active' : '')}
                    aria-pressed={filter === f.key}
                    onClick={() => setFilter(f.key)}
                  >
                    <span>{f.label}</span>
                    <span className="filter-count">{f.count}</span>
                  </button>
                ))}
              </div>

              {ringFilter && (
                <button type="button" className="active-chip" onClick={() => setRingFilter(null)}>
                  <span>Category: {ringFilter.charAt(0).toUpperCase() + ringFilter.slice(1)}</span>
                  <X size={13} />
                </button>
              )}
            </div>

            {visibleItems.length === 0 ? (
              <div className="glass-card empty-state">
                <p>No documents match this filter.</p>
                <button type="button" className="pill-btn" onClick={() => { setFilter('all'); setRingFilter(null); }}>
                  Show all documents
                </button>
              </div>
            ) : (
              <div className="doc-grid">
                {visibleItems.map(({ item }) => {
                  const r = resultMap.get(item.id)!;
                  const a = answers.items[item.id] ?? { values: {} };
                  const itemFiles = files.filter((f) => f.itemId === item.id);
                  const synthetic = (a.attachments ?? []).filter((m) => m.synthetic && !files.some((f) => f.id === m.id));
                  const tone = cardTone(r);
                  const isExpanded = expandedId === item.id;
                  const pillText = cardPillLabel(r, item);
                  const subText = cardSubtitle(r, item);

                  return (
                    <article
                      key={item.id}
                      id={'item-' + item.id}
                      tabIndex={-1}
                      className={'glass-card doc-card tone-' + tone + (isExpanded ? ' expanded' : '')}
                      aria-labelledby={'item-title-' + item.id}
                    >
                      <button
                        type="button"
                        className="doc-card-head"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      >
                        <span className={'status-circle circle-' + tone} aria-hidden="true">
                          {tone === 'sorted' ? (
                            <Check size={22} strokeWidth={2.6} />
                          ) : tone === 'due_soon' ? (
                            <Clock size={22} strokeWidth={2.1} />
                          ) : tone === 'attention' ? (
                            <AlertCircle size={22} strokeWidth={2.2} />
                          ) : (
                            <Minus size={20} strokeWidth={2.2} />
                          )}
                        </span>

                        <span className="doc-meta">
                          <h3 id={'item-title-' + item.id} className="doc-title">{item.label}</h3>
                          <span className="doc-sub">{subText}</span>
                        </span>

                        <span className="doc-right">
                          <span className={'status-pill pill-' + tone}>{pillText}</span>
                          <span className={'doc-glyph glyph-' + tone} aria-hidden="true">
                            {tone === 'sorted' ? (
                              <FileCheck2 size={24} strokeWidth={1.6} />
                            ) : tone === 'due_soon' ? (
                              <FileClock size={24} strokeWidth={1.6} />
                            ) : tone === 'attention' ? (
                              <FileWarning size={24} strokeWidth={1.6} />
                            ) : (
                              <FileText size={24} strokeWidth={1.6} />
                            )}
                          </span>
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="doc-panel">
                          {item.helpText && <p className="doc-help">{item.helpText}</p>}
                          {r.reasons.length > 0 && <p className="doc-reasons">{r.reasons.join(' · ')}</p>}

                          {(r.status !== 'not_applicable' || a.notApplicable) && (
                            <div className="doc-fields">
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
                                <label className="field-block">
                                  <span>Renewal interval (months, optional)</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={600}
                                    value={a.intervalMonths ?? ''}
                                    placeholder="e.g. 12"
                                    onChange={(e) => {
                                      const n = e.target.value === '' ? null : Number(e.target.value);
                                      updateItem(item.id, (cur) => ({
                                        ...cur,
                                        intervalMonths: n && n > 0 ? Math.floor(n) : null,
                                      }));
                                    }}
                                  />
                                </label>
                              )}
                            </div>
                          )}

                          {item.attachment?.allowed && r.status !== 'not_applicable' && (
                            <div className="doc-attachments">
                              <div className="attach-row">
                                <label className="attach-btn">
                                  <Paperclip size={15} />
                                  <span>Attach local file</span>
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
                                <span className="attach-hint">PDF, PNG or JPEG · stays on this device</span>
                              </div>

                              {(itemFiles.length > 0 || synthetic.length > 0) && (
                                <table className="file-table">
                                  <tbody>
                                    {itemFiles.map((f) => (
                                      <tr key={f.id}>
                                        <td className="file-name">{f.name}</td>
                                        <td className="file-size">{formatSize(f.size)}</td>
                                        <td className="file-act">
                                          <button
                                            type="button"
                                            className="remove-btn"
                                            onClick={() => removeFile(f.id)}
                                            aria-label={'Remove ' + f.name}
                                          >
                                            Remove
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                    {synthetic.map((m) => (
                                      <tr key={m.id} className="synthetic-row">
                                        <td className="file-name">{m.name}</td>
                                        <td className="file-size" colSpan={2}>demo placeholder</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )}

                          <div className="doc-panel-foot">
                            <label className="na-check">
                              <input
                                type="checkbox"
                                checked={!!a.notApplicable}
                                onChange={(e) => updateItem(item.id, (cur) => ({ ...cur, notApplicable: e.target.checked }))}
                              />
                              <span>Not applicable to me</span>
                            </label>
                            <button type="button" className="done-btn" onClick={() => setExpandedId(null)}>
                              Done
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bottom Centered Quick Attach Pill */}
          <div className="quick-attach-wrap">
            <button
              type="button"
              className="glass-pill quick-attach-pill"
              aria-expanded={attachMenuOpen}
              onClick={() => { setAttachMenuOpen((v) => !v); setPropMenuOpen(false); }}
            >
              <Paperclip size={16} strokeWidth={2} aria-hidden="true" />
              <span>Attach file</span>
            </button>

            {attachMenuOpen && (
              <div className="glass-popover attach-popover" role="menu" aria-label="Choose a document to attach a file">
                <p className="popover-title">Choose a document</p>
                {attachableItems.map(({ item }) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className="popover-item"
                    onClick={() => openAndFocusItem(item.id)}
                  >
                    <FileText size={15} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>

        {/* Quiet 1-Line Footer */}
        <footer className="quiet-footer">
          <span>Saved privately on this device</span>
          <span aria-hidden="true">·</span>
          <span>Independent organiser, not legal advice</span>
          <span aria-hidden="true">·</span>
          <button type="button" className="footer-link" onClick={() => setDisclaimerOpen(true)}>
            Disclaimer
          </button>
        </footer>
      </div>

      {/* Frosted Glass Drawers & Disclaimer Modal */}
      <PrivacyDrawer
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        storageLabel={storageLabel}
        sessionOnly={sessionOnly}
        onToggleSessionOnly={(checked) => {
          setSessionOnly(checked);
          if (checked && idb.storageAvailable()) idb.wipeAll().catch(() => undefined);
        }}
        onWipe={() => void wipe()}
        aiMode={aiMode}
        onChooseMode={chooseMode}
        provider={provider}
        model={model}
        onModelChange={setModel}
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        onForgetKey={() => { setApiKey(''); setAiResult(''); setAiError(''); }}
        onSimulate={() => { setAiResult(simulateReview(redacted)); setAiError(''); }}
        onSendAi={() => void sendAi()}
        aiBusy={aiBusy}
        aiError={aiError}
        aiResult={aiResult}
        leaksCount={leaks.length}
        payloadText={payloadPreview(redacted)}
        copied={copied}
        onCopyPayload={() => void copyPayload()}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        pack={pack}
        answers={answers}
        onAsOfChange={(iso) => setAnswers((p) => ({ ...p, asOfDate: iso }))}
        onLeadDaysChange={(days) => setAnswers((p) => ({ ...p, reminderLeadDays: days }))}
        onLoadDemo={loadDemo}
        onStartBlank={resetAll}
        onExportZip={exportZip}
        onPrint={() => window.print()}
        onExportPack={exportPack}
        packInputRef={packInput}
        onImportPack={(f) => void importPack(f)}
      />

      <DisclaimerModal
        open={disclaimerOpen}
        onClose={() => setDisclaimerOpen(false)}
        contentStatement={pack.pack.contentStatement}
      />

      {/* Print-only Summary Report */}
      <section className="print-report" aria-hidden="true">
        <div className="print-banner"><strong>Unofficial organisational tool. Not advice.</strong> {DISCLAIMER_SHORT}</div>
        <h1>Readiness report: {pack.pack.title}</h1>
        <p>Checked as of {report.asOfDate} · Reminder window {report.reminderLeadDays} day(s) · Score <strong>{report.score}/100</strong></p>
        {pack.sections.map((s) => (
          <div key={s.id}>
            <h2>{s.title}</h2>
            <table>
              <thead>
                <tr><th>Item</th><th>Importance</th><th>Status</th><th>Expiry / next due</th><th>Files</th><th>Notes</th></tr>
              </thead>
              <tbody>
                {s.items.map((it) => {
                  const r = resultMap.get(it.id)!;
                  return (
                    <tr key={it.id}>
                      <td>{r.label}</td>
                      <td>{r.importance}</td>
                      <td>{printBadge(r)}</td>
                      <td>{r.expiryDate ?? ''}</td>
                      <td>{r.attachmentCount}</td>
                      <td>{r.reasons.join('; ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        <p className="print-muted">{DISCLAIMER_SHORT}</p>
      </section>
    </div>
  );
}

function FieldInput({
  itemId,
  field,
  value,
  onChange,
}: {
  itemId: string;
  field: FieldDef;
  value: FieldValue;
  onChange: (v: FieldValue) => void;
}) {
  const id = 'f-' + itemId + '-' + field.id;
  const label = (
    <span className="field-label-text">
      {field.label}
      {field.sensitive && <span className="sensitive-pill">stays in ZIP</span>}
    </span>
  );

  switch (field.type) {
    case 'boolean': {
      const opts: { key: string; text: string; val: boolean | null }[] = [
        { key: 'unset', text: '—', val: null },
        { key: 'yes', text: 'Yes', val: true },
        { key: 'no', text: 'No', val: false },
      ];
      const current = value === true ? 'yes' : value === false ? 'no' : 'unset';
      return (
        <div className="field-block" role="group" aria-labelledby={id + '-label'}>
          <span id={id + '-label'}>{label}</span>
          <div className="tri-group">
            {opts.map((o) => (
              <button
                key={o.key}
                type="button"
                id={o.key === 'unset' ? id : undefined}
                className={'tri-btn' + (current === o.key ? ' active active-' + o.key : '')}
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
        <label htmlFor={id} className="field-block">
          {label}
          <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || null)}>
            <option value="">Choose…</option>
            {(field.options ?? []).map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </label>
      );
    case 'textarea':
      return (
        <label htmlFor={id} className="field-block field-wide">
          {label}
          <textarea
            id={id}
            rows={3}
            maxLength={field.maxLength ?? 3000}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      );
    case 'date':
      return (
        <label htmlFor={id} className="field-block">
          {label}
          <input id={id} type="date" value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || null)} />
        </label>
      );
    case 'number':
    case 'money':
      return (
        <label htmlFor={id} className="field-block">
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
        <label htmlFor={id} className="field-block">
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
