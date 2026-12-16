// Shared class names, so every screen uses the same controls and tables.

const fieldBase =
  'w-full rounded-md border border-field bg-white px-3 text-sm text-ink placeholder:text-muted ' +
  'focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink disabled:bg-hover disabled:text-muted';

export const input = `h-11 ${fieldBase}`;
export const textarea = `py-2.5 ${fieldBase}`;

export const mono = 'font-mono text-[13px]';

const buttonBase =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md px-5 text-sm font-medium ' +
  'transition-colors disabled:opacity-40';

export const button = {
  primary: `${buttonBase} bg-ink text-white hover:bg-black`,
  secondary: `${buttonBase} border border-field bg-transparent text-ink hover:border-ink`,
  quiet: `${buttonBase} px-3 text-muted hover:bg-hover hover:text-ink`
};

// Small text buttons used in table rows ("Edit", "Delete")
export const rowAction =
  'inline-flex h-11 items-center rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-ink';
export const rowActionDanger =
  'inline-flex h-11 items-center rounded-md px-2 text-[13px] text-muted hover:bg-hover hover:text-owe';

export const table = 'w-full border-collapse text-left';
export const th =
  'border-b border-line px-3 py-2 text-xs font-medium text-muted first:pl-0 last:pr-0';
export const td = 'border-b border-line-soft px-3 py-3 align-top first:pl-0 last:pr-0';
export const row = 'hover:bg-hover';
// The last cell of a row, holding its Edit / Delete buttons
export const tdActions = 'border-b border-line-soft py-0.5 pl-3 text-right align-middle whitespace-nowrap';
