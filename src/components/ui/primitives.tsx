"use client";
import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Tooltip as RTooltip } from "radix-ui";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { motion, useReducedMotion } from "motion/react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "xs" | "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_1px_2px_rgb(0_0_0/0.2)] active:translate-y-px disabled:opacity-50",
  secondary: "bg-panel text-ink border border-line-2 hover:bg-panel-2 hover:border-line-3 shadow-[var(--shadow-card)] active:translate-y-px disabled:opacity-50",
  outline: "bg-transparent text-ink border border-line-2 hover:bg-hover disabled:opacity-50",
  ghost: "bg-transparent text-ink-2 hover:text-ink hover:bg-hover disabled:opacity-40",
  danger: "bg-bad/10 text-bad border border-bad/25 hover:bg-bad/15 disabled:opacity-50",
};
const SIZE: Record<Size, string> = {
  xs: "h-6 px-2 text-[11.5px] gap-1 rounded-md",
  sm: "h-7 px-2.5 text-[12.5px] gap-1.5 rounded-md",
  md: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: ReactNode }>(function Button(
  { variant = "secondary", size = "md", icon, className, children, ...rest },
  ref,
) {
  return (
    <button ref={ref} className={cn("focus-ring inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,transform] duration-150", VARIANT[variant], SIZE[size], className)} {...rest}>
      {icon}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ */
/* Badge / dot                                                         */
/* ------------------------------------------------------------------ */

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "accent";
const TONE: Record<Tone, string> = {
  neutral: "bg-hover text-ink-2 border-line-2",
  good: "bg-good/10 text-good border-good/25",
  warn: "bg-warn/10 text-warn border-warn/25",
  bad: "bg-bad/10 text-bad border-bad/25",
  info: "bg-info/10 text-info border-info/25",
  accent: "bg-accent-soft text-accent-ink border-accent/25",
};
const DOT: Record<Tone, string> = { neutral: "bg-ink-3", good: "bg-good", warn: "bg-warn", bad: "bg-bad", info: "bg-info", accent: "bg-accent" };

export function Badge({ tone = "neutral", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-[6px] border px-1.5 text-[11px] font-medium leading-none", TONE[tone], className)}>
      {dot && <span className={cn("size-1.5 rounded-full", DOT[tone])} />}
      {children}
    </span>
  );
}

export function Dot({ tone = "neutral", pulse, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-1.5 shrink-0", className)}>
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", DOT[tone])} />}
      <span className={cn("relative inline-block size-1.5 rounded-full", DOT[tone])} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...rest}>
      {children}
    </div>
  );
}

export function IconTile({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const t: Record<Tone, string> = {
    neutral: "border-line-2 bg-panel-2 text-ink-2",
    good: "border-good/25 bg-good/10 text-good",
    warn: "border-warn/25 bg-warn/10 text-warn",
    bad: "border-bad/25 bg-bad/10 text-bad",
    info: "border-info/25 bg-info/10 text-info",
    accent: "border-accent/25 bg-accent-soft text-accent-ink",
  };
  return <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-3.5", t[tone], className)}>{children}</span>;
}

export function CardHeader({ title, description, actions, className, icon, tone }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string; icon?: ReactNode; tone?: Tone }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-4 pt-4 pb-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <IconTile tone={tone}>{icon}</IconTile>}
        <div className="min-w-0">
          <div className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">{title}</div>
          {description && <div className="mt-0.5 text-[12px] leading-snug text-ink-3">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Animated numbers and money                                          */
/* ------------------------------------------------------------------ */

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * Counts from the value currently on screen to the new value. The ref tracks what is actually
 * displayed (not the target), so an effect that is cancelled before its first frame — React's
 * dev double-invoke, a fast re-render — restarts from the right place instead of freezing.
 */
export function useAnimatedNumber(value: number, duration = 900) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);
  const shown = useRef(reduce ? value : 0);
  useEffect(() => {
    const target = value;
    const from = shown.current;
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    if (reduce || hidden || from === target) {
      // Background tabs get no animation frames; jump straight to the value.
      shown.current = target;
      setDisplay(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const v = p >= 1 ? target : from + (target - from) * easeOut(p);
      shown.current = v;
      setDisplay(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduce]);
  return display;
}

/** Splits "₹" from the figure so the symbol can be set smaller and muted. */
export function Money({ text, className, symbolClass }: { text: string; className?: string; symbolClass?: string }) {
  const neg = text.startsWith("−");
  const body = text.replace("−", "").replace("₹", "");
  return (
    <span className={cn("num", className)}>
      {neg && "−"}
      {text.includes("₹") && <span className={cn("mr-[0.08em] align-[0.12em] text-[0.62em] font-medium text-ink-3", symbolClass)}>₹</span>}
      {body}
    </span>
  );
}

export function AnimatedValue({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const v = useAnimatedNumber(value);
  return <Money text={format(v)} className={className} />;
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */

export function Sparkline({ values, color = "var(--accent)", className, height = 34, width = 112 }: { values: number[]; color?: string; className?: string; height?: number; width?: number }) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const sx = (i: number) => (i / (values.length - 1)) * width;
  const sy = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6);
  const d = values.map((v, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
  const area = `${d} L${width},${height} L0,${height} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={cn("overflow-visible", className)} aria-hidden="true">
      <defs>
        <linearGradient id={`sg-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.22 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path d={area} style={{ fill: `url(#sg-${id})` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />
      <motion.path d={d} style={{ stroke: color }} fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }} />
      <motion.circle cx={sx(values.length - 1)} cy={sy(values[values.length - 1])} r={2.4} style={{ fill: color }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1, type: "spring", stiffness: 400, damping: 20 }} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Stat (KPI tile)                                                     */
/* ------------------------------------------------------------------ */

export function Stat({ label, value, format, sub, tone, hint, className, icon, spark, sparkColor, delta }: { label: string; value: number; format: (n: number) => string; sub?: ReactNode; tone?: Tone; hint?: string; className?: string; icon?: ReactNode; spark?: number[]; sparkColor?: string; delta?: { text: string; tone: Tone } }) {
  return (
    <div className={cn("card group relative overflow-hidden px-4 pb-3.5 pt-4 transition-[border-color,transform] duration-200 hover:border-line-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink-2">
          {icon && <IconTile tone={tone}>{icon}</IconTile>}
          <span>{label}</span>
          {hint && <InfoTip text={hint} />}
        </div>
        {delta && <Badge tone={delta.tone}>{delta.text}</Badge>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="text-[27px] font-semibold leading-none tracking-[-0.03em] text-ink">
          <AnimatedValue value={value} format={format} />
        </div>
        {spark && <Sparkline values={spark} color={sparkColor} className="mb-0.5 shrink-0" />}
      </div>
      {sub && <div className="mt-2.5 text-[12px] leading-snug text-ink-3">{sub}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Avatar                                                              */
/* ------------------------------------------------------------------ */

const AVATAR_TONES = [
  "bg-[#7c6cf6]/15 text-[#7c6cf6] ring-[#7c6cf6]/25",
  "bg-[#2a7de1]/15 text-[#2a7de1] ring-[#2a7de1]/25",
  "bg-[#11a06a]/15 text-[#11a06a] ring-[#11a06a]/25",
  "bg-[#d97706]/15 text-[#d97706] ring-[#d97706]/25",
  "bg-[#db2777]/15 text-[#db2777] ring-[#db2777]/25",
  "bg-[#0891b2]/15 text-[#0891b2] ring-[#0891b2]/25",
  "bg-[#64748b]/15 text-[#64748b] ring-[#64748b]/25",
];

export function Avatar({ name, size = "sm", className }: { name: string; size?: "xs" | "sm" | "md"; className?: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const tone = AVATAR_TONES[h % AVATAR_TONES.length];
  const s = { xs: "size-5 text-[9px]", sm: "size-6 text-[10px]", md: "size-8 text-[11.5px]" }[size];
  return (
    <span title={name} className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ring-1", s, tone, className)}>
      {initials}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Progress                                                            */
/* ------------------------------------------------------------------ */

export function Bar({ value, max, tone = "accent", className, markers }: { value: number; max: number; tone?: Tone; className?: string; markers?: { at: number; label?: string }[] }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const color = { neutral: "bg-ink-3", good: "bg-good", warn: "bg-warn", bad: "bg-bad", info: "bg-info", accent: "bg-accent" }[tone];
  return (
    <div className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-track", className)}>
      <motion.div className={cn("h-full rounded-full", color)} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, ease: [0.2, 0.8, 0.2, 1] }} />
      {markers?.map((m, i) => (
        <span key={i} className="absolute top-[-2px] h-[10px] w-px bg-ink-2/70" style={{ left: `${Math.min(100, (m.at / max) * 100)}%` }} title={m.label} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

const INPUT = "focus-ring h-8 w-full rounded-lg border border-line-2 bg-inset px-2.5 text-[13px] text-ink placeholder:text-ink-3 transition-colors hover:border-line-3 focus:border-accent/60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(INPUT, className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, style, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(INPUT, "appearance-none bg-[length:14px] bg-[right_8px_center] bg-no-repeat pr-7", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%23858590' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", ...style }} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(INPUT, "h-auto min-h-[72px] py-2 leading-relaxed", className)} {...rest} />;
});

export function Field({ label, children, hint, error, className }: { label: string; children: ReactNode; hint?: ReactNode; error?: string; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-[12px] font-medium text-ink-2">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[11.5px] text-bad">{error}</span> : hint ? <span className="mt-1 block text-[11.5px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented control (animated thumb)                                  */
/* ------------------------------------------------------------------ */

export function Segmented<T extends string>({ value, onChange, options, size = "sm", className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: "xs" | "sm"; className?: string }) {
  const id = useId();
  return (
    <div role="radiogroup" className={cn("inline-flex items-center rounded-lg border border-line bg-track/60 p-0.5", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn("focus-ring relative rounded-md font-medium transition-colors duration-150", size === "xs" ? "h-6 px-2 text-[11.5px]" : "h-7 px-2.5 text-[12.5px]", active ? "text-ink" : "text-ink-3 hover:text-ink-2")}
          >
            {active && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-panel shadow-seg" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip                                                             */
/* ------------------------------------------------------------------ */

export function Tip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <RTooltip.Root delayDuration={200}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content side={side} sideOffset={6} className="z-[80] max-w-[280px] rounded-lg border border-line-2 bg-tooltip px-2.5 py-1.5 text-[12px] leading-snug text-ink-2 shadow-[var(--shadow-pop)] data-[state=delayed-open]:animate-pop">
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

export function InfoTip({ text }: { text: string }) {
  return (
    <Tip content={text}>
      <button type="button" aria-label="More information" className="focus-ring inline-flex size-3.5 items-center justify-center rounded-full border border-line-2 text-[9px] font-semibold text-ink-3 transition-colors hover:border-line-3 hover:text-ink-2">
        i
      </button>
    </Tip>
  );
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} />;
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {icon && <div className="mb-3 text-ink-3">{icon}</div>}
      <div className="text-[13px] font-medium text-ink-2">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[12px] text-ink-3">{children}</div>}
    </div>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-line-2 bg-panel-2 px-1 font-sans text-[10.5px] font-medium text-ink-3", className)}>{children}</kbd>;
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3", className)}>{children}</div>;
}

export function Delta({ value, format, invert }: { value: number; format: (n: number) => string; invert?: boolean }) {
  if (!value) return <span className="text-ink-3">—</span>;
  const good = invert ? value < 0 : value > 0;
  return <span className={cn("num", good ? "text-good" : "text-bad")}>{value > 0 ? "+" : "−"}{format(Math.abs(value))}</span>;
}
