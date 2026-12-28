import type { ComponentType } from 'react';

export interface RingMetric {
  id: string;
  label: string;
  percent: number;
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  tone: 'sage' | 'amber' | 'coral' | 'mist';
  active: boolean;
  onClick: () => void;
}

const RADIUS = 39;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ProgressRing({ label, percent, icon: Icon, tone, active, onClick }: RingMetric) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const offset = CIRCUMFERENCE * (1 - clamped / 100);

  return (
    <button
      type="button"
      className={'ring-tile tone-' + tone + (active ? ' active' : '')}
      onClick={onClick}
      aria-pressed={active}
      aria-label={label + ': ' + clamped + '% ready'}
    >
      <div className="ring-wrap" aria-hidden="true">
        <svg className="ring-svg" viewBox="0 0 90 90" width="90" height="90">
          <circle className="ring-track" cx="45" cy="45" r={RADIUS} strokeWidth="6" fill="none" />
          <circle
            className="ring-arc"
            cx="45"
            cy="45"
            r={RADIUS}
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            transform="rotate(-90 45 45)"
          />
        </svg>
        <div className="ring-center">
          <Icon size={20} strokeWidth={1.9} className="ring-icon" />
          <span className="ring-label">{label}</span>
        </div>
      </div>
      <span className="ring-pct">{clamped}%</span>
    </button>
  );
}
