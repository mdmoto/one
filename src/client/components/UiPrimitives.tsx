import { Check, Copy, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

export function CopyButton({
  text,
  label = '复制',
  className = '',
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300 ${className}`}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? '已复制' : label}</span>
    </button>
  );
}

export function StatCard({
  title,
  value,
  sub,
  icon,
  accent = 'cyan',
}: {
  title: string;
  value: string;
  sub?: string;
  icon: ReactNode;
  accent?: 'cyan' | 'emerald' | 'violet' | 'amber';
}) {
  const accentMap = {
    cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    violet: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
    amber: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  }[accent];

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5 backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-white tabular-nums">{value}</p>
          {sub && <p className="mt-1 text-xs text-slate-400 tabular-nums">{sub}</p>}
        </div>
        <div className={`rounded-xl border p-2.5 ${accentMap}`}>{icon}</div>
      </div>
    </div>
  );
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: 'green' | 'red' | 'amber' | 'slate' | 'cyan';
  children: ReactNode;
}) {
  const styles = {
    green: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    red: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    amber: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    slate: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
    cyan: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/25',
  }[tone];

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}>
      {children}
    </span>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d1320] p-6 shadow-2xl`}
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-lg font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
