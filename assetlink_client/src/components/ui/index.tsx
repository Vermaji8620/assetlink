"use client";

import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AlertTriangle, Check, ChevronDown, Info, Loader2, X } from "@/components/icons";
import { cn, initials } from "@/utils/format";

// ---------------- Button ----------------
type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md" | "lg";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover active:bg-primary-active shadow-[0_1px_2px_rgba(47,94,240,0.35)] disabled:opacity-50",
  secondary: "bg-surface text-ink-900 border border-line-strong hover:bg-canvas hover:border-ink-300 disabled:text-ink-400",
  ghost: "text-ink-700 hover:bg-canvas hover:text-ink-900 disabled:text-ink-300",
  subtle: "bg-brand-50 text-brand-700 hover:bg-brand-100 disabled:opacity-60",
  danger: "bg-[#C9302C] text-white hover:bg-[#B02A26] dark:bg-[#D23B3F] dark:hover:bg-[#BE3236] disabled:opacity-60",
};
const sizes: Record<Size, string> = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-10 px-4 text-[14px] gap-2", lg: "h-11 px-5 text-[15px] gap-2" };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  href?: string;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon, className, children, href, disabled, ...rest },
  ref,
) {
  const cls = cn(
    "inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap transition-[background-color,border-color,color,transform,box-shadow] duration-150 active:scale-[0.97] disabled:active:scale-100 disabled:cursor-not-allowed select-none",
    variants[variant], sizes[size], className,
  );
  const content = (
    <>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </>
  );
  if (href && !disabled) return <Link href={href} className={cls}>{content}</Link>;
  return (
    <button ref={ref} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
});

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label} className={cn("inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-500 hover:bg-canvas hover:text-ink-900 transition-colors disabled:opacity-40", className)} {...rest}>
      {children}
    </button>
  );
}

// ---------------- Card ----------------
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...rest}>{children}</div>;
}
export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {description && <p className="text-[13px] text-ink-500 mt-0.5">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

// ---------------- Badge ----------------
type Tone = "neutral" | "blue" | "green" | "amber" | "red" | "sky";
const tones: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-700 border-line-strong",
  blue: "bg-brand-50 text-brand-700 border-brand-100",
  sky: "bg-sky-50 text-brand-800 border-sky-200",
  green: "bg-success-50 text-success-700 border-success-600/20",
  amber: "bg-warning-50 text-warning-700 border-warning-600/20",
  red: "bg-danger-50 text-danger-700 border-danger-600/20",
};
export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap", tones[tone], className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", { neutral: "bg-ink-400", blue: "bg-brand-500", sky: "bg-sky-400", green: "bg-success-600", amber: "bg-warning-600", red: "bg-danger-600" }[tone])} aria-hidden />}
      {children}
    </span>
  );
}

// ---------------- Form fields ----------------
export function Field({ label, error, hint, children, required, htmlFor, className }: { label: string; error?: string; hint?: ReactNode; children: ReactNode; required?: boolean; htmlFor?: string; className?: string }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label} {required && <span className="text-danger-600" aria-hidden>*</span>}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="mt-1.5 text-[12.5px] text-danger-700 flex items-center gap-1">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[12.5px] text-ink-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; prefix?: string }>(function Input({ className, invalid, prefix, ...rest }, ref) {
  if (prefix)
    return (
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 text-[14px]">{prefix}</span>
        <input ref={ref} aria-invalid={invalid || undefined} aria-describedby={invalid && rest.id ? `${rest.id}-error` : undefined} className={cn("field pl-7 tabular", invalid && "field-error", className)} {...rest} />
      </div>
    );
  return <input ref={ref} aria-invalid={invalid || undefined} aria-describedby={invalid && rest.id ? `${rest.id}-error` : undefined} className={cn("field", invalid && "field-error", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select({ className, invalid, children, ...rest }, ref) {
  return (
    <div className="relative">
      <select ref={ref} aria-invalid={invalid || undefined} className={cn("field appearance-none pr-9 cursor-pointer", invalid && "field-error", className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" aria-hidden />
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea({ className, invalid, ...rest }, ref) {
  return <textarea ref={ref} aria-invalid={invalid || undefined} className={cn("field h-auto py-2 min-h-[84px] resize-y", invalid && "field-error", className)} {...rest} />;
});

export function Checkbox({ label, checked, onChange, id, description, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; id?: string; description?: ReactNode; disabled?: boolean }) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <label htmlFor={cid} className={cn("flex items-start gap-2.5 cursor-pointer select-none", disabled && "opacity-60 cursor-not-allowed")}>
      <input id={cid} type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/50", checked ? "bg-brand-500 border-brand-500" : "bg-surface border-line-strong")} aria-hidden>
        {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
      </span>
      <span className="text-[13.5px] text-ink-700">
        {label}
        {description && <span className="block text-[12.5px] text-ink-500 mt-0.5">{description}</span>}
      </span>
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <div className="text-[14px] font-medium text-ink-900">{label}</div>
        {description && <div className="text-[13px] text-ink-500 mt-0.5">{description}</div>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand-500" : "bg-line-strong")}>
        <span className={cn("absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", checked && "translate-x-5")} />
      </button>
    </div>
  );
}

// ---------------- Tabs ----------------
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" className={cn("flex flex-wrap gap-x-1 border-b border-line", className)}>
      {tabs.map((t, i) => {
        const active = t.value === value;
        return (
          <button key={t.value} ref={(el) => { refs.current[i] = el; }} role="tab" aria-selected={active} tabIndex={active ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const n = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
                onChange(tabs[n].value);
                refs.current[n]?.focus();
              }
            }}
            onClick={() => onChange(t.value)}
            className={cn("whitespace-nowrap px-3 py-2.5 text-[13.5px] font-medium transition-colors border-b-2",
              active ? "border-brand-500 text-brand-600" : "border-transparent text-ink-500 hover:text-ink-900")}>
            {t.label}
            {t.count !== undefined && (
              <span className={cn("ml-1.5 rounded-full px-1.5 py-px text-[12px] tabular", active ? "bg-brand-50 text-brand-700" : "bg-canvas text-ink-500")}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------- Overlays ----------------
function useLockScroll(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
}
function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
}
function useFocusTrap(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !ref.current) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el.querySelector<HTMLElement>("input,select,textarea,button:not([data-close]),[href]");
    (first ?? el).focus();
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const f = Array.from(el.querySelectorAll<HTMLElement>("input,select,textarea,button,[href],[tabindex]:not([tabindex='-1'])")).filter((x) => !x.hasAttribute("disabled"));
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    el.addEventListener("keydown", h);
    return () => { el.removeEventListener("keydown", h); prev?.focus?.(); };
  }, [open]);
  return ref;
}

export function Modal({ open, onClose, title, description, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  useLockScroll(open);
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  if (!open) return null;
  const w = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-6">
      <div className="absolute inset-0 bg-black/45 animate-fadeIn" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}
        className={cn("relative w-full min-w-0 bg-surface rounded-2xl shadow-pop animate-slideUp flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh]", w)}>
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-line sm:gap-4 sm:px-6 sm:pt-5 sm:pb-4">
          <div className="min-w-0 break-words">
            <h2 className="text-[17px] font-semibold">{title}</h2>
            {description && <p className="text-[13.5px] text-ink-500 mt-1">{description}</p>}
          </div>
          <IconButton label="Close dialog" onClick={onClose} data-close className="-mr-2 -mt-1"><X className="h-4 w-4" /></IconButton>
        </div>
        <div className="min-h-0 px-4 py-4 relative overflow-y-auto sm:px-6 sm:py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-4 py-3 border-t border-line bg-canvas/50 rounded-b-2xl sm:px-6 sm:py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, description, children, footer, width = "max-w-lg" }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useLockScroll(open);
  useEscape(open, onClose);
  const ref = useFocusTrap(open);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40 animate-fadeIn" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}
        className={cn("absolute right-0 top-0 h-[100dvh] w-full max-w-full bg-surface shadow-pop animate-slideIn flex flex-col", width)}>
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-line sm:gap-4 sm:px-6 sm:pt-5 sm:pb-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold">{title}</h2>
            {description && <div className="text-[13.5px] text-ink-500 mt-1">{description}</div>}
          </div>
          <IconButton label="Close panel" onClick={onClose} data-close className="-mr-2"><X className="h-4 w-4" /></IconButton>
        </div>
        <div className="min-h-0 flex-1 relative overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-4 py-3 border-t border-line sm:px-6 sm:py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel = "Confirm", tone = "primary", loading }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; body: ReactNode; confirmLabel?: string; tone?: "primary" | "danger"; loading?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={loading}>{confirmLabel}</Button></>}>
      <div className="text-[14px] text-ink-700 leading-6">{body}</div>
    </Modal>
  );
}

// ---------------- Dropdown ----------------
export function Dropdown({ trigger, children, align = "right", width = "w-56" }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; width?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div role="menu" className={cn("absolute z-40 mt-2 max-h-[min(70dvh,32rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-pop animate-slideUp", width, align === "right" ? "right-0" : "left-0")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
export function MenuItem({ children, onClick, icon, href, danger, disabled }: { children: ReactNode; onClick?: () => void; icon?: ReactNode; href?: string; danger?: boolean; disabled?: boolean }) {
  const cls = cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition-colors", danger ? "text-danger-700 hover:bg-danger-50" : "text-ink-700 hover:bg-canvas hover:text-ink-900", disabled && "opacity-40 pointer-events-none");
  if (href) return <Link role="menuitem" href={href} className={cls} onClick={onClick}>{icon}{children}</Link>;
  return <button role="menuitem" type="button" className={cls} onClick={onClick} disabled={disabled}>{icon}{children}</button>;
}

// ---------------- Feedback ----------------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-line/70", className)} aria-hidden />;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-14">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-500 mb-4">{icon ?? <Info className="h-5 w-5" />}</div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p className="text-[13.5px] text-ink-500 mt-1 max-w-sm">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "blue", title, children, icon }: { tone?: "blue" | "amber" | "red" | "green"; title?: ReactNode; children?: ReactNode; icon?: ReactNode }) {
  const t = { blue: "bg-brand-50 border-brand-200/60 text-brand-900", amber: "bg-warning-50 border-warning-600/25 text-warning-700", red: "bg-danger-50 border-danger-600/25 text-danger-700", green: "bg-success-50 border-success-600/25 text-success-700" }[tone];
  return (
    <div role={tone === "red" || tone === "amber" ? "alert" : "status"} className={cn("flex gap-3 rounded-xl border px-4 py-3 text-[13.5px]", t)}>
      <span className="mt-0.5 shrink-0">{icon ?? (tone === "amber" || tone === "red" ? <AlertTriangle className="h-4 w-4" /> : <Info className="h-4 w-4" />)}</span>
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className={cn(title && "mt-0.5", "opacity-90 leading-5")}>{children}</div>}
      </div>
    </div>
  );
}

export function Avatar({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const s = { sm: "h-7 w-7 text-[12px]", md: "h-9 w-9 text-[12.5px]", lg: "h-12 w-12 text-[15px]", xl: "h-20 w-20 text-[24px]" }[size];
  return <span className={cn("inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-100 to-sky-200 font-semibold text-brand-800", s, className)} aria-hidden>{initials(name)}</span>;
}

export function Progress({ value, max = 100, tone = "blue", label }: { value: number; max?: number; tone?: "blue" | "green" | "amber" | "red"; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const c = { blue: "bg-brand-500", green: "bg-success-600", amber: "bg-warning-600", red: "bg-danger-600" }[tone];
  return (
    <div className="h-2 w-full rounded-full bg-canvas border border-line overflow-hidden" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", c)} style={{ width: `${pct}%` }} />
    </div>
  );
}


export function KeyValue({ items, cols = 2 }: { items: { label: string; value: ReactNode }[]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-8 gap-y-4", cols === 1 ? "grid-cols-1" : cols === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-3")}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-[12.5px] text-ink-500">{i.label}</dt>
          <dd className="mt-0.5 text-[14px] text-ink-900 break-words">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
