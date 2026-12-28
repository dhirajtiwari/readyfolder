import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ItemResult } from '../engine/types';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MonthBucket {
  key: string; // YYYY-MM
  label: string;
  year: number;
  monthIndex: number; // 0-11
  tone: 'sorted' | 'expiring_soon' | 'expired';
  items: ItemResult[];
  hasOverdueCarryIn: boolean;
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const day = Number(m[3]);
  const month = SHORT_MONTHS[Number(m[2]) - 1] ?? m[2];
  return day + ' ' + month + ' ' + m[1];
}

export function RenewalOutlook({
  asOfDate,
  items,
  onSelectItem,
}: {
  asOfDate: string;
  items: ItemResult[];
  onSelectItem: (itemId: string) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const buckets = useMemo<MonthBucket[]>(() => {
    const m = asOfDate.match(/^(\d{4})-(\d{2})-/);
    const startYear = m ? Number(m[1]) : 2026;
    const startMonth = m ? Number(m[2]) - 1 : 0;

    const list: MonthBucket[] = [];
    for (let i = 0; i < 12; i++) {
      const total = startMonth + i;
      const year = startYear + Math.floor(total / 12);
      const monthIndex = total % 12;
      const key = year + '-' + (monthIndex + 1 < 10 ? '0' + (monthIndex + 1) : String(monthIndex + 1));
      list.push({
        key,
        label: SHORT_MONTHS[monthIndex],
        year,
        monthIndex,
        tone: 'sorted',
        items: [],
        hasOverdueCarryIn: false,
      });
    }

    const byKey = new Map(list.map((b) => [b.key, b]));
    const first = list[0];

    for (const it of items) {
      if (it.status === 'not_applicable' || !it.expiryDate) continue;
      const ym = it.expiryDate.slice(0, 7);
      const target = byKey.get(ym);
      if (target) {
        target.items.push(it);
      } else if (it.status === 'expired' && ym < first.key) {
        // Items that expired before the current 12-month window surface on the current month so they are never hidden.
        first.items.push(it);
        first.hasOverdueCarryIn = true;
      }
    }

    for (const b of list) {
      if (b.items.some((x) => x.status === 'expired')) b.tone = 'expired';
      else if (b.items.some((x) => x.status === 'expiring_soon')) b.tone = 'expiring_soon';
      else b.tone = 'sorted';
    }
    return list;
  }, [asOfDate, items]);

  const activeBucket = buckets.find((b) => b.key === selectedKey) ?? null;

  return (
    <section className="glass-card outlook-card" aria-labelledby="outlook-heading">
      <div className="outlook-head">
        <div>
          <h2 id="outlook-heading" className="outlook-title">Renewal outlook — next 12 months</h2>
          <p className="outlook-sub">When your documents expire.</p>
        </div>
        <div className="outlook-legend" aria-label="Renewal legend">
          <span className="legend-item"><i className="dot dot-amber" aria-hidden="true" />Expiring soon</span>
          <span className="legend-item"><i className="dot dot-coral" aria-hidden="true" />Expired</span>
          <span className="legend-item"><i className="dot dot-sage" aria-hidden="true" />Sorted</span>
        </div>
      </div>

      <div className="outlook-strip" role="list" aria-label="12-month renewal calendar">
        <div className="outlook-rail" aria-hidden="true" />
        {buckets.map((b) => {
          const isSelected = selectedKey === b.key;
          const hasItems = b.items.length > 0;
          const statusWord = b.tone === 'expired' ? 'expired' : b.tone === 'expiring_soon' ? 'expiring soon' : 'sorted';
          return (
            <button
              key={b.key}
              type="button"
              role="listitem"
              className={
                'month-col tone-' +
                b.tone +
                (hasItems ? ' has-items' : '') +
                (isSelected ? ' selected' : '')
              }
              aria-pressed={isSelected}
              aria-label={
                b.label +
                ' ' +
                b.year +
                ': ' +
                (hasItems ? b.items.length + ' document(s) (' + statusWord + ')' : 'no renewals due')
              }
              onClick={() => setSelectedKey(isSelected ? null : b.key)}
            >
              <span className="month-name">{b.label}</span>
              <span className="month-tile" aria-hidden="true">
                {b.items.length > 1 && <span className="month-badge">{b.items.length}</span>}
              </span>
              <span className="month-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {activeBucket && (
        <div className="outlook-detail" role="region" aria-label={activeBucket.label + ' ' + activeBucket.year + ' renewals'}>
          <div className="outlook-detail-head">
            <strong>{activeBucket.label} {activeBucket.year}</strong>
            {activeBucket.hasOverdueCarryIn && (
              <span className="outlook-carry">Includes earlier expired documents</span>
            )}
          </div>
          {activeBucket.items.length === 0 ? (
            <p className="outlook-empty">Nothing expiring in {activeBucket.label} {activeBucket.year}.</p>
          ) : (
            <ul className="outlook-list">
              {activeBucket.items.map((it) => (
                <li key={it.itemId}>
                  <button
                    type="button"
                    className="outlook-item-btn"
                    onClick={() => onSelectItem(it.itemId)}
                  >
                    <span className="outlook-item-name">{it.label}</span>
                    <span className="outlook-item-meta">
                      {it.status === 'expired' ? 'Expired ' : 'Expires '}
                      {formatShortDate(it.expiryDate)}
                    </span>
                    <span className={'status-pill pill-' + it.status}>
                      {it.status === 'expired'
                        ? 'Expired'
                        : it.status === 'expiring_soon'
                          ? it.daysUntilExpiry === 0
                            ? 'Due today'
                            : 'Due in ' + it.daysUntilExpiry + ' days'
                          : 'Sorted'}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="outlook-chevron" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
