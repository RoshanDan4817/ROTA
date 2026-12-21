import Link from 'next/link';

// Small, hand-made UI primitives. Deliberately plain: hierarchy comes from
// type size, weight and spacing, not from colour or shadows.

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' };

const variants = {
  primary: 'bg-accent text-white hover:bg-accent-hover border-transparent',
  secondary: 'bg-surface text-text hover:bg-sunken border-border-strong',
  danger: 'bg-surface text-danger hover:bg-danger-soft border-border-strong',
  ghost: 'bg-transparent text-muted hover:bg-sunken hover:text-text border-transparent',
};

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}

export function ButtonLink({ href, variant = 'secondary', className = '', children }: { href: string; variant?: keyof typeof variants; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors ${variants[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Card({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-md border border-border bg-surface ${className}`}>{children}</section>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'warning' | 'danger'; children: React.ReactNode }) {
  const tones = {
    neutral: 'bg-sunken text-muted',
    accent: 'bg-accent-soft text-accent',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
  };
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

/** A member's colour as a small dot. */
export function ColorDot({ color, size = 10 }: { color?: string | null; size?: number }) {
  return (
    <span aria-hidden className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: color ?? 'var(--color-border-strong)' }} />
  );
}
