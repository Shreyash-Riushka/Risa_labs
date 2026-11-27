"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { motion } from "motion/react";
import { Activity, CalendarClock, ChevronDown, Compass, Database, History, LayoutDashboard, ListChecks, Menu, MessageSquareText, PanelLeftClose, PanelLeftOpen, PlayCircle, Search, SquareKanban, Target, Wallet } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { useCopilotHealth, useModel } from "@/lib/hooks";
import { fmtCountdown, fmtDate, fmtLong, ist, istParts, parseLocalInput, toLocalInput, toMs } from "@/lib/time";
import { inrc } from "@/lib/format";
import { CASE_SHORT } from "@/lib/labels";
import { PLANNING_CASES } from "@/lib/plan";
import type { TargetCase } from "@/lib/types";
import { Button, Dot, Input, Kbd, Skeleton, Tip, cn } from "@/components/ui/primitives";
import { toggleSidebar, useSidebarCollapsed } from "@/lib/sidebar";
import { Tour } from "@/components/tour/Tour";
import { useTour } from "@/components/tour/tourStore";
import { LogoMark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { CommandPalette, openPalette } from "./CommandPalette";
import { CopilotPanel } from "@/components/copilot/CopilotPanel";
import { DealDrawer } from "@/components/deals/DealDrawer";
import { DemoGuide } from "./DemoGuide";

const NAV = [
  { group: "Start here", items: [{ href: "/start", label: "Overview", icon: Compass }] },
  {
    group: "Operate",
    items: [
      { href: "/", label: "Command center", icon: LayoutDashboard },
      { href: "/pipeline", label: "Pipeline", icon: SquareKanban },
      { href: "/collections", label: "Collections", icon: Wallet },
      { href: "/tasks", label: "Tasks", icon: ListChecks },
    ],
  },
  {
    group: "Analyse",
    items: [
      { href: "/bets", label: "Bets & plan", icon: Target },
      { href: "/insights", label: "Insights", icon: Activity },
      { href: "/benchmark", label: "2025 benchmark", icon: History },
    ],
  },
  { group: "Manage", items: [{ href: "/data", label: "Data & settings", icon: Database }] },
] as const;

const TITLES: Record<string, [string, string]> = {
  "/start": ["Start here", "What the product does and where to find it"],
  "/": ["Command center", "Cash before opening, pipeline health and the next decisions"],
  "/pipeline": ["Pipeline", "Deals, accounts, owners and next actions"],
  "/collections": ["Collections", "Invoices, bank credits and the 17 Apr 09:30 IST cutoff"],
  "/tasks": ["Tasks", "Owners, deadlines and follow-ups"],
  "/bets": ["Bets & plan", "Five ranked bets, decision rules and target gates"],
  "/insights": ["Insights", "Risks, bottlenecks, scenarios and what changed"],
  "/benchmark": ["2025 benchmark", "The supplied sponsor workbook, recomputed with snapshot rules"],
  "/data": ["Data & settings", "Simulation clock, model assumptions, imports and exports"],
};

export function AppShell({ children }: { children: ReactNode }) {
  const ready = useStore((s) => s.ready);
  const [mobileNav, setMobileNav] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    void useStore.getState().hydrate();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        const s = useStore.getState();
        if (s.copilotOpen) s.closeCopilot();
        else s.openCopilot();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        const t = e.target as HTMLElement | null;
        if (t && (t.isContentEditable || ["INPUT", "TEXTAREA"].includes(t.tagName))) return;
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [navPath, setNavPath] = useState(pathname);
  if (pathname !== navPath) {
    setNavPath(pathname);
    setMobileNav(false);
  }

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] flex-col border-r border-line bg-sidebar transition-[width] duration-200 ease-out lg:flex lg:collapsed:w-[68px]">
        <SidebarContent ready={ready} desktop />
      </aside>
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50 animate-overlay-in" onClick={() => setMobileNav(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[260px] flex-col border-r border-line bg-sidebar animate-enter">
            <SidebarContent ready={ready} />
          </aside>
        </div>
      )}
      <div className="flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-200 ease-out lg:pl-[240px] lg:collapsed:pl-[68px]">
        <Topbar onMenu={() => setMobileNav(true)} ready={ready} />
        <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          {ready ? (
            <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}>
              {children}
            </motion.div>
          ) : (
            <ShellSkeleton />
          )}
        </main>
      </div>
      {ready && (
        <>
          <CopilotPanel />
          <DealDrawer />
          <DemoGuide />
          <CommandPalette />
          <Tour />
        </>
      )}
    </div>
  );
}

/**
 * Sidebar body. On desktop it can collapse to icons only; every `lg:collapsed:` class below is the
 * compact form (the mobile drawer is always full width because it only exists below `lg`).
 */
function SidebarContent({ ready, desktop = false }: { ready: boolean; desktop?: boolean }) {
  const pathname = usePathname();
  const collapsed = useSidebarCollapsed() && desktop;
  return (
    <>
      <Link href="/" className="focus-ring flex h-16 shrink-0 items-center gap-3 px-4 lg:collapsed:justify-center lg:collapsed:px-0" aria-label="CampusFest Growth Center home">
        <LogoMark className="size-8 shrink-0" />
        <div className="min-w-0 leading-tight lg:collapsed:hidden">
          <div className="text-[14px] font-semibold tracking-[-0.01em] text-ink">CampusFest</div>
          <div className="truncate text-[11.5px] text-ink-3">Growth Center · E-Summit 2027</div>
        </div>
      </Link>
      <div className="px-3 lg:collapsed:px-3.5">
        <SideTip show={collapsed} label="Search · Ctrl K">
          <button onClick={openPalette} aria-label="Search" className="focus-ring flex h-8 w-full items-center gap-2 rounded-lg border border-line-2 bg-panel px-2.5 text-[12.5px] text-ink-3 shadow-[var(--shadow-card)] transition-colors hover:border-line-3 hover:text-ink-2 lg:collapsed:justify-center lg:collapsed:px-0">
            <Search className="size-3.5 shrink-0" />
            <span className="flex-1 text-left lg:collapsed:hidden">Search…</span>
            <Kbd className="lg:collapsed:hidden">Ctrl K</Kbd>
          </button>
        </SideTip>
      </div>
      <nav className="mt-1 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 lg:collapsed:px-3.5" aria-label="Main">
        {NAV.map((g, gi) => (
          <div key={g.group} className="mt-4 lg:collapsed:mt-3">
            <div className="truncate px-2 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3 lg:collapsed:hidden">{g.group}</div>
            {gi > 0 && <div className="mx-1 mb-3 hidden h-px bg-line lg:collapsed:block" />}
            <div className="space-y-0.5">
              {g.items.map((it) => {
                const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
                const Icon = it.icon;
                return (
                  <SideTip key={it.href} show={collapsed} label={it.label}>
                    <Link href={it.href} aria-label={it.label} className={cn("focus-ring group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 lg:collapsed:justify-center lg:collapsed:px-0", active ? "text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}>
                      {active && <motion.span layoutId={desktop ? "nav-active" : "nav-active-mobile"} className="absolute inset-0 rounded-lg border border-line-2 bg-panel shadow-[var(--shadow-card)]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                      <Icon className={cn("relative size-4 shrink-0", active ? "text-accent" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={1.75} />
                      <span className="relative flex-1 truncate lg:collapsed:hidden">{it.label}</span>
                      {ready && <NavCount href={it.href} />}
                    </Link>
                  </SideTip>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      {ready ? <CutoffCard collapsed={collapsed} /> : <div className="m-3 h-[108px] rounded-xl border border-line lg:collapsed:hidden" />}
      <SidebarFooter collapsed={collapsed} desktop={desktop} />
    </>
  );
}

/** Tooltip for icon-only items; a no-op while the sidebar is expanded. */
function SideTip({ show, label, children }: { show: boolean; label: string; children: React.ReactElement }) {
  if (!show) return children;
  return (
    <Tip content={label} side="right">
      {children}
    </Tip>
  );
}

function CutoffCard({ collapsed }: { collapsed: boolean }) {
  const now = useStore((s) => s.db.settings.now);
  const cutoff = useStore((s) => s.db.settings.cutoff);
  const start = useStore((s) => s.db.settings.outreachStart);
  const passed = toMs(now) >= toMs(cutoff);
  const progress = Math.min(1, Math.max(0, (toMs(now) - toMs(start)) / (toMs(cutoff) - toMs(start))));
  const countdown = passed ? "Passed" : fmtCountdown(now, cutoff);
  return (
    <>
      <div className="mx-3 mb-3 rounded-xl border border-line bg-panel p-3 shadow-[var(--shadow-card)] lg:collapsed:hidden [@media(max-height:820px)]:hidden">
        <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">
          <span>Cash cutoff</span>
          <span className={cn("normal-case tracking-normal", passed ? "text-bad" : "text-ink-3")}>17 Apr · 09:30</span>
        </div>
        <div className={cn("num mt-1.5 text-[20px] font-semibold tracking-[-0.03em]", passed ? "text-bad" : "text-ink")}>{countdown}</div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-track">
          <motion.div className={cn("h-full rounded-full", passed ? "bg-bad" : "bg-accent")} initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }} />
        </div>
        <div className="mt-1.5 text-[11px] text-ink-3">{Math.round(progress * 100)}% of the campaign window elapsed</div>
      </div>
      <div className="mb-3 hidden justify-center lg:collapsed:flex">
        <SideTip show={collapsed} label={`Cash cutoff 17 Apr 09:30 · ${countdown} left · ${Math.round(progress * 100)}% of the window elapsed`}>
          <div className={cn("num flex w-11 flex-col items-center rounded-lg border border-line bg-panel py-1.5 text-[10.5px] font-semibold leading-tight shadow-[var(--shadow-card)]", passed ? "text-bad" : "text-ink")}>
            {passed ? "Past" : countdown.split(" ")[0]}
            <span className="mt-1 h-0.5 w-7 overflow-hidden rounded-full bg-track">
              <span className={cn("block h-full rounded-full", passed ? "bg-bad" : "bg-accent")} style={{ width: `${progress * 100}%` }} />
            </span>
          </div>
        </SideTip>
      </div>
    </>
  );
}

function SidebarFooter({ collapsed, desktop }: { collapsed: boolean; desktop: boolean }) {
  const health = useCopilotHealth();
  const status = health.loading ? "Connecting copilot…" : health.configured ? "Copilot online" : "Copilot not configured";
  return (
    <div className="border-t border-line px-4 py-3 text-[11.5px] leading-relaxed text-ink-3 lg:collapsed:px-0">
      <div className="flex items-center gap-2 lg:collapsed:justify-center">
        <SideTip show={collapsed} label={status}>
          <span className="inline-flex">
            <Dot tone={health.loading ? "neutral" : health.configured ? "good" : "warn"} pulse={health.configured} />
          </span>
        </SideTip>
        <span className="truncate lg:collapsed:hidden">{status}</span>
      </div>
      <div className="mt-1 lg:collapsed:hidden">2027 records are simulated. 2025 = supplied workbook.</div>
      {desktop && (
        <SideTip show={collapsed} label="Expand sidebar · Ctrl B">
          <button
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="focus-ring mt-2 flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-[12px] text-ink-3 transition-colors hover:bg-hover hover:text-ink lg:collapsed:justify-center"
          >
            <PanelLeftClose className="size-3.5 shrink-0 lg:collapsed:hidden" />
            <PanelLeftOpen className="hidden size-3.5 shrink-0 lg:collapsed:block" />
            <span className="lg:collapsed:hidden">Collapse sidebar</span>
            <Kbd className="ml-auto lg:collapsed:hidden">Ctrl B</Kbd>
          </button>
        </SideTip>
      )}
    </div>
  );
}

function NavCount({ href }: { href: string }) {
  const m = useModel();
  const db = useStore((s) => s.db);
  const value = useMemo(() => {
    if (href === "/pipeline") return { n: db.deals.filter((d) => d.stage === "proposal_sent" || d.stage === "negotiating").length, tone: "neutral" };
    if (href === "/collections") return { n: m.kpis.overdueCount, tone: m.kpis.overdueCount ? "bad" : "neutral" };
    if (href === "/tasks") {
      const od = db.tasks.filter((t) => (t.status === "open" || t.status === "in_progress") && toMs(t.dueAt) < toMs(db.settings.now)).length;
      return { n: od, tone: od ? "warn" : "neutral" };
    }
    if (href === "/insights") {
      const hi = m.alerts.filter((a) => a.severity === "high" || a.severity === "critical").length;
      return { n: hi, tone: hi ? "bad" : "neutral" };
    }
    return null;
  }, [href, m, db]);
  if (!value || !value.n) return null;
  return <span className={cn("num relative rounded-md px-1.5 text-[11px] leading-[18px] lg:collapsed:absolute lg:collapsed:-right-1 lg:collapsed:-top-1 lg:collapsed:rounded-full lg:collapsed:px-1 lg:collapsed:text-[9.5px] lg:collapsed:leading-[14px]", value.tone === "bad" ? "bg-bad/12 text-bad lg:collapsed:bg-bad lg:collapsed:text-white" : value.tone === "warn" ? "bg-warn/12 text-warn lg:collapsed:bg-warn lg:collapsed:text-white" : "bg-track text-ink-3")}>{value.n}</span>;
}

function Topbar({ onMenu, ready }: { onMenu: () => void; ready: boolean }) {
  const pathname = usePathname();
  const key = Object.keys(TITLES).find((k) => (k === "/" ? pathname === "/" : pathname.startsWith(k))) ?? "/";
  const [title, sub] = TITLES[key];
  const openCopilot = useStore((s) => s.openCopilot);
  const setDemoOpen = useStore((s) => s.setDemoOpen);
  const startTour = useTour((s) => s.start);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-[1520px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button onClick={onMenu} className="focus-ring -ml-1 rounded-md p-1.5 text-ink-2 hover:bg-hover lg:hidden" aria-label="Open navigation">
          <Menu className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{title}</h1>
          <p className="hidden truncate text-[12.5px] text-ink-3 sm:block">{sub}</p>
        </div>
        {ready && (
          <div className="flex items-center gap-2">
            <ClockControl />
            <TargetPicker />
            <ThemeToggle />
            <Button variant="ghost" size="md" icon={<Compass className="size-3.5" />} onClick={() => startTour(1)} className="hidden md:inline-flex" data-tour="tour-button">
              Tour
            </Button>
            <Button variant="ghost" size="md" icon={<PlayCircle className="size-3.5" />} onClick={() => setDemoOpen(true)} className="hidden xl:inline-flex" data-tour="demo-button">
              Guided demo
            </Button>
            <Button variant="primary" size="md" icon={<MessageSquareText className="size-3.5" />} onClick={() => openCopilot()} data-tour="copilot-button">
              <span className="hidden sm:inline">Copilot</span>
              <span className="ml-1 hidden items-center gap-0.5 opacity-80 2xl:inline-flex">
                <Kbd className="border-white/25 bg-white/15 text-white">Ctrl J</Kbd>
              </span>
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}

const PRESETS: { label: string; at: string }[] = [
  { label: "Outreach starts · 8 Feb", at: ist(2027, 2, 8, 9) },
  { label: "Access gate · 26 Feb", at: ist(2027, 2, 26, 18) },
  { label: "Price gate · 5 Mar", at: ist(2027, 3, 5, 18) },
  { label: "Demo default · 15 Mar", at: ist(2027, 3, 15, 18) },
  { label: "Invoice gate · 19 Mar", at: ist(2027, 3, 19, 18) },
  { label: "Internal deadline · 9 Apr", at: ist(2027, 4, 9, 17) },
  { label: "Just before cutoff · 17 Apr 09:29", at: ist(2027, 4, 17, 9, 29) },
  { label: "After cutoff · 17 Apr 12:00", at: ist(2027, 4, 17, 12) },
];

function ClockControl() {
  const now = useStore((s) => s.db.settings.now);
  const cutoff = useStore((s) => s.db.settings.cutoff);
  const setNow = useStore((s) => s.setNow);
  const [custom, setCustom] = useState(toLocalInput(now));
  const passed = toMs(now) >= toMs(cutoff);
  const p = istParts(now);
  return (
    <Popover.Root onOpenChange={(o) => o && setCustom(toLocalInput(now))}>
      <Popover.Trigger asChild>
        <button className="focus-ring hidden h-8 items-center gap-2 rounded-lg border border-line-2 bg-panel px-2.5 text-left shadow-[var(--shadow-card)] transition-colors hover:border-line-3 md:flex">
          <CalendarClock className="size-3.5 text-ink-3" />
          <span className="text-[12.5px]">
            <span className="font-medium text-ink">{fmtDate(now).replace(` ${p.y}`, "")}, {String(p.hh).padStart(2, "0")}:{String(p.mm).padStart(2, "0")}</span>
            <span className={cn("ml-1.5", passed ? "text-bad" : "text-ink-3")}>{passed ? "cutoff passed" : `· ${fmtCountdown(now, cutoff)} left`}</span>
          </span>
          <ChevronDown className="size-3.5 text-ink-3" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="card-raised z-[70] w-[330px] p-2 data-[state=open]:animate-pop">
          <div className="px-2 pb-1 pt-1.5">
            <div className="text-[13px] font-semibold text-ink">Simulation clock</div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">Receipts and funnel events count only once the clock passes them. New bank credits can&apos;t be dated after this time.</p>
          </div>
          <div className="mt-1 space-y-0.5">
            {PRESETS.map((pr) => {
              const active = pr.at === now;
              return (
                <button key={pr.at} onClick={() => setNow(pr.at)} className={cn("focus-ring flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors", active ? "bg-accent-soft font-medium text-ink" : "text-ink-2 hover:bg-hover")}>
                  <span>{pr.label}</span>
                  {active && <Dot tone="accent" />}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2 border-t border-line px-1 pt-2.5">
            <Input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-7 text-[12px]" aria-label="Custom simulated time" />
            <Button size="sm" variant="secondary" onClick={() => { const v = parseLocalInput(custom); if (v) setNow(v); }}>Set</Button>
          </div>
          <div className="mt-1.5 px-2 pb-1 text-[11px] text-ink-3">Now: {fmtLong(now)}</div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function TargetPicker() {
  const focus = useStore((s) => s.db.settings.focusTarget);
  const setFocus = useStore((s) => s.setFocusTarget);
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button className="focus-ring hidden h-8 items-center gap-1.5 rounded-lg border border-line-2 bg-panel px-2.5 text-[12.5px] shadow-[var(--shadow-card)] transition-colors hover:border-line-3 sm:flex">
          <Target className="size-3.5 text-ink-3" />
          <span className="text-ink-3">Target</span>
          <span className="font-medium text-ink">{CASE_SHORT[focus]}</span>
          <ChevronDown className="size-3.5 text-ink-3" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="card-raised z-[70] w-[310px] p-1.5 data-[state=open]:animate-pop">
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">Planning case</div>
          {PLANNING_CASES.map((c) => (
            <button key={c.id} onClick={() => setFocus(c.id as TargetCase)} className={cn("focus-ring flex w-full items-start justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors", c.id === focus ? "bg-accent-soft" : "hover:bg-hover")}>
              <span>
                <span className="block text-[12.5px] font-medium text-ink">{c.short}</span>
                <span className="block text-[11.5px] text-ink-3">{c.deals} deals · {c.cold} cold + {c.warm} warm</span>
              </span>
              <span className="num pt-0.5 text-[12.5px] font-medium text-ink">{inrc(c.preOpeningInr)}</span>
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ShellSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-4 h-7 w-36" />
            <Skeleton className="mt-3 h-3 w-44" />
          </div>
        ))}
      </div>
      <div className="card h-[150px] p-4">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-8 h-3 w-full" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card h-[330px] p-4 xl:col-span-2">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="mt-4 h-[250px] w-full" />
        </div>
        <div className="card h-[330px] p-4">
          <Skeleton className="h-3 w-32" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="mt-4 h-9 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
