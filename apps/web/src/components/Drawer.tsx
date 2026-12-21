'use client';

import { useEffect } from 'react';

/** A panel that slides in from the right. Escape or the backdrop closes it. */
export function Drawer({ open, title, onClose, children, footer }: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={title}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-xl">
        <header className="flex h-12 items-center justify-between border-b border-border px-4">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          <button onClick={onClose} className="h-8 w-8 rounded-md text-muted hover:bg-sunken" aria-label="Close">✕</button>
        </header>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-border px-4 py-3">{footer}</footer>}
      </aside>
    </div>
  );
}

/** Labelled form field with an inline error. */
export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[12px] font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12px] text-danger">{error}</span>
        : hint ? <span className="mt-1 block text-[12px] text-subtle">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  'h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:bg-sunken disabled:text-subtle';
