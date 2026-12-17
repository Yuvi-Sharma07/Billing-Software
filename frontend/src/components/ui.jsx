import { useEffect, useId } from 'react';

export function PageHeader({ eyebrow, title, children }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-[13px] text-muted">{eyebrow}</p>}
        <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </header>
  );
}

// A section title. With `rule`, a dark line underneath marks the start of a list.
export function SectionHeader({ id, title, count, rule = false, children }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${rule ? 'min-h-14 border-b border-ink pb-3' : 'mb-2'}`}>
      <h2 id={id} className="text-[15px] font-semibold">
        {title}
        {count !== undefined && <span className="font-normal text-muted"> · {count}</span>}
      </h2>
      {children}
    </div>
  );
}

export function Field({ label, hint, className = '', children }) {
  return (
    <label className={`flex flex-col gap-1.5 text-[13px] text-muted ${className}`}>
      {label}
      {children}
      {hint && <span className="text-xs">{hint}</span>}
    </label>
  );
}

export function Checkbox({ label, checked, onChange }) {
  return (
    <label className="inline-flex min-h-11 items-center gap-2.5 text-sm text-ink">
      <input type="checkbox" className="size-4 accent-ink" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Status({ label, color }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px]" style={{ color }}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function EmptyRow({ colSpan, children }) {
  return (
    <tr>
      <td colSpan={colSpan} className="border-b border-line-soft py-12 text-center text-muted">{children}</td>
    </tr>
  );
}

export function Loading() {
  return <p className="py-16 text-center text-muted">Loading…</p>;
}

export function Modal({ title, onClose, wide = false, children }) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 sm:py-16"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-lg border border-line bg-white p-6 sm:p-8`}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-m-2 grid size-11 place-items-center rounded-md text-muted hover:bg-hover hover:text-ink"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
