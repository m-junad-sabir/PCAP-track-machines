import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { BrandLockup, NespakLogo, OnlineStatus, PcapLogo } from './art';

export const inputCls = 'field-control min-h-12 w-full rounded-xl border border-line bg-white px-3 text-sm text-slate-800 shadow-sm outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15 disabled:bg-slate-100 disabled:text-slate-500';

export function Shell({
  title,
  right,
  children,
  variant = 'app',
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  variant?: 'public' | 'app';
}) {
  return (
    <div className={variant === 'public'
      ? 'mx-1.5 flex h-[100svh] max-w-[35rem] flex-col border border-line bg-white shadow-[0_8px_40px_rgba(21,62,43,0.08)] sm:mx-auto'
      : 'mx-auto min-h-[100svh] max-w-md bg-page shadow-[0_8px_40px_rgba(21,62,43,0.08)]'}>
      {variant === 'public' ? (
        <header className="flex items-center justify-between gap-2 border-b border-line bg-white px-4 pb-1 pt-5">
          <BrandLockup />
          <NespakLogo />
        </header>
      ) : (
        <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-2 border-b-4 border-brand-blue bg-brand px-4 py-2.5 text-white shadow-[0_6px_18px_rgba(0,128,69,0.16)]">
          <div className="flex min-w-0 items-center gap-2.5">
            <PcapLogo className="rounded-lg p-1.5" />
            <h1 className="truncate text-sm font-bold tracking-tight">{title}</h1>
            <OnlineStatus compact />
          </div>
          {right}
        </header>
      )}
      <main className={variant === 'public'
        ? 'flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-0 pt-3'
        : 'space-y-4 p-4 pb-[calc(2rem+env(safe-area-inset-bottom))]'}>
        {children}
      </main>
    </div>
  );
}

export const Label = ({ children }: { children: ReactNode }) => (
  <label className="mb-1.5 block text-xs font-semibold text-slate-600">{children}</label>
);

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 text-sm transition-colors ${checked ? 'border-brand/30 bg-brand-light' : 'border-line bg-white'}`}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Banner({ tone, children }: { tone: 'warn' | 'danger' | 'ok'; children: ReactNode }) {
  const cls = {
    warn: 'border-amber-500 bg-warn text-amber-900',
    danger: 'border-red-600 bg-danger text-red-800',
    ok: 'border-brand bg-brand-light text-brand',
  }[tone];
  return <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-xl border-l-4 px-3 py-3 text-sm shadow-sm ${cls}`}>{children}</div>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-white p-4 text-sm shadow-[0_3px_12px_rgba(21,62,43,0.06)] ${className}`}>{children}</div>;
}

export function Chip({ tone, children }: { tone: 'ok' | 'warn' | 'danger'; children: ReactNode }) {
  const cls = { ok: 'bg-brand-light text-brand', warn: 'bg-warn text-amber-900', danger: 'bg-danger text-red-800' }[tone];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
}

export function PrimaryBtn(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`min-h-12 w-full rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white shadow-[0_4px_10px_rgba(0,128,69,0.2)] transition hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none ${props.className ?? ''}`} />;
}

export function SoftBtn(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`min-h-11 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold text-brand shadow-sm transition hover:border-brand/40 hover:bg-brand-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue disabled:opacity-50 ${props.className ?? ''}`} />;
}

export function Actions({ onBack, onNext, canNext, backLabel = 'Back', nextLabel = 'Continue' }:
  { onBack: () => void; onNext: () => void; canNext: boolean; backLabel?: string; nextLabel?: string }) {
  return (
    <div className="flex gap-2 pt-1">
      <SoftBtn onClick={onBack} className="px-5">{backLabel}</SoftBtn>
      <PrimaryBtn type="button" disabled={!canNext} onClick={onNext} className="flex-1">{nextLabel}</PrimaryBtn>
    </div>
  );
}

export function StepHeader({ step, total, title, action }: { step: number; total: number; title: string; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-[0_3px_12px_rgba(21,62,43,0.06)]" aria-label={`Step ${step + 1} of ${total}: ${title}`}>
      <div className="flex items-center gap-3">
        <span className="text-4xl font-extrabold leading-none tracking-tight text-brand-blue">{String(step + 1).padStart(2, '0')}</span>
        <span className="h-10 w-px bg-line" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Step {step + 1} of {total}</div>
          <h2 className="mt-0.5 text-base font-extrabold leading-tight">{title}</h2>
        </div>
        {action}
      </div>
      <div className="mt-4 flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className={`h-1 flex-1 rounded-full ${index < step ? 'bg-brand' : index === step ? 'bg-brand-blue' : 'bg-slate-200'}`} />
        ))}
      </div>
    </section>
  );
}
