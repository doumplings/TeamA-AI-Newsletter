// written by: Kim Seng Srun, Derek Oum
// tested by: Paulen Chhun
// debugged by: Likheng Yeo
import { Fragment, type ReactNode } from 'react';
import type { ChannelType, DeliveryStatus, ImportanceLevel, ReasonView } from '../types';

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Three stories as bars; the one over the line is highlighted. The product in one glyph. */
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#1A1F36" />
      <rect x="7" y="16" width="4" height="9" rx="1" fill="#fff" />
      <rect x="14" y="8" width="4" height="17" rx="1" fill="#FFE14D" />
      <rect x="21" y="19" width="4" height="6" rx="1" fill="#fff" />
      <rect x="5" y="13" width="22" height="1.6" fill="#FFE14D" />
    </svg>
  );
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[1.05rem] font-extrabold tracking-tight text-ink ${className}`}>
      <LogoMark />
      AI Newsletter
    </span>
  );
}

export function Field({ label, error, hint, children, htmlFor }: { label: string; error?: string; hint?: ReactNode; children: ReactNode; htmlFor: string }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="mt-1.5 text-sm text-rose-700">{error}</p> : hint ? <p className="mt-1.5 text-xs text-ink-mute">{hint}</p> : null}
    </div>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'info' | 'success'; children: ReactNode }) {
  const cls = {
    error: 'border-rose-300 bg-rose-50 text-rose-800',
    info: 'border-rule bg-white text-ink',
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  }[tone];
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border-l-4 px-3 py-2.5 text-sm ${cls}`}>{children}</div>;
}

const LEVEL_NAME: Record<ImportanceLevel, string> = { high: 'High', medium: 'Medium', low: 'Low' };
// Importance as ink density: solid, outlined, faint. Yellow is kept for "reaches you".
const LEVEL_STYLE: Record<ImportanceLevel, string> = {
  high: 'bg-ink text-white border-ink',
  medium: 'bg-white text-ink border-ink',
  low: 'bg-transparent text-ink-mute border-rule',
};

export function LevelBadge({ level, prefix }: { level: ImportanceLevel; prefix?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-[1px] text-xs font-semibold ${LEVEL_STYLE[level]}`}>
      {prefix}{LEVEL_NAME[level]}
    </span>
  );
}

const STATUS_STYLE: Record<DeliveryStatus, [string, string]> = {
  sent: ['Sent', 'text-emerald-800'],
  queued: ['Queued', 'text-ink-mute'],
  failed: ['Retrying', 'text-amber-800'],
  permanent_failure: ['Failed', 'text-rose-700'],
};

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  const [label, cls] = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </span>
  );
}

/**
 * A story's importance score on a 0-100 track, with tick marks at the Medium (40)
 * and High (70) cutoffs. When your priorities change the score, the difference is
 * drawn in highlighter yellow (raised) or as a faded stretch (lowered).
 */
export function ScoreBar({ base, personal, className = '' }: { base: number; personal?: number | null; className?: string }) {
  const mine = personal ?? base;
  const low = Math.min(base, mine);
  const high = Math.max(base, mine);
  const label = mine === base ? `Score ${base} of 100` : `Score ${base} for everyone, ${mine} for you`;
  return (
    <div className={`flex items-center gap-2.5 ${className}`} title={label}>
      <div className="relative h-2 flex-1 rounded-full bg-ink/[0.07]" role="img" aria-label={label}>
        <div className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${low}%` }} />
        {mine > base && <div className="absolute inset-y-0 rounded-r-full bg-mark ring-1 ring-inset ring-mark-deep/60" style={{ left: `${base}%`, width: `${high - low}%` }} />}
        {mine < base && (
          <div
            className="absolute inset-y-0 rounded-r-full"
            style={{ left: `${mine}%`, width: `${high - low}%`, background: 'repeating-linear-gradient(135deg, rgba(26,31,54,.28) 0 2px, transparent 2px 5px)' }}
          />
        )}
        <span className="absolute -top-1 h-4 w-px bg-ink/40" style={{ left: '40%' }} aria-hidden />
        <span className="absolute -top-1 h-4 w-px bg-ink/40" style={{ left: '70%' }} aria-hidden />
      </div>
      <span className="tabular w-[4.5rem] shrink-0 text-right text-sm font-bold text-ink">
        {mine}
        {mine !== base && <span className="ml-1 text-xs font-medium text-ink-mute line-through decoration-ink/40">{base}</span>}
      </span>
    </div>
  );
}

/** Why your score differs: "Price change +20", "Orion (watch word) +25". */
export function Reasons({ reasons }: { reasons?: ReasonView[] }) {
  if (!reasons?.length) return null;
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-mute">
      {reasons.map((r) => (
        <li key={`${r.kind}-${r.label}`} className="tabular">
          {r.kind === 'word' ? <>watching <span className="font-semibold text-ink">{r.label}</span></> : <span className="font-semibold text-ink">{r.label}</span>}{' '}
          <span className={r.points > 0 ? 'font-bold text-ink' : 'font-bold text-rose-700'}>{r.points > 0 ? '+' : '−'}{Math.abs(r.points)}</span>
        </li>
      ))}
    </ul>
  );
}

/** A headline with the given words highlighted, matched as whole words in any case. */
export function Highlighted({ text, words }: { text: string; words: string[] }) {
  const usable = words.map((w) => w.trim()).filter((w) => w.length >= 2);
  if (!usable.length) return <>{text}</>;
  const escaped = usable.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'));
  const pattern = new RegExp(`(?<!\\w)(${escaped.join('|')})(?!\\w)`, 'gi');
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

export function ChannelIcon({ type, className = 'h-10 w-10' }: { type: ChannelType; className?: string }) {
  const box = `grid shrink-0 place-items-center rounded-md border border-rule bg-white text-ink ${className}`;
  if (type === 'telegram') {
    return (
      <span className={box}>
        <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="currentColor" aria-hidden>
          <path d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.2-8.3c.4-.4-.1-.6-.6-.2L6.2 13.2l-4.9-1.5c-1-.3-1.1-1 .2-1.6l19.1-7.4c.9-.3 1.6.2 1.3 1.6Z" />
        </svg>
      </span>
    );
  }
  if (type === 'discord') {
    return (
      <span className={box}>
        <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="currentColor" aria-hidden>
          <path d="M19.6 5.3A17 17 0 0 0 15.4 4l-.5 1a15.6 15.6 0 0 0-5.8 0l-.5-1a17 17 0 0 0-4.2 1.3C1.7 9.3 1 13.2 1.3 17a17 17 0 0 0 5.2 2.6l1.1-1.8c-.6-.2-1.2-.5-1.7-.9l.4-.3a12.2 12.2 0 0 0 11.4 0l.4.3c-.5.4-1.1.7-1.7.9l1.1 1.8a17 17 0 0 0 5.2-2.6c.4-4.4-.7-8.3-3.1-11.7ZM8.5 14.7c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1Zm7 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1Z" />
        </svg>
      </span>
    );
  }
  return (
    <span className={box}>
      <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </svg>
    </span>
  );
}

export function DemoBanner({ mode }: { mode: 'mock' | 'live' }) {
  if (mode === 'live') return null;
  return (
    <div className="bg-mark px-4 py-1.5 text-center text-xs font-semibold text-ink">
      Sample data: nothing here is sent. Set VITE_API_MODE=live to use the server.
    </div>
  );
}

export function PageSpinner() {
  return (
    <div className="grid place-items-center py-24 text-ink-mute">
      <Spinner className="h-6 w-6" />
    </div>
  );
}

/** Page title and one line of explanation. */
export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-title text-ink">{title}</h1>
        {children && <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-mute">{children}</p>}
      </div>
      {actions}
    </div>
  );
}
