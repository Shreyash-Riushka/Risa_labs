"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog as RD } from "radix-ui";
import { Activity, Banknote, Building2, CalendarClock, Compass, Database, History, LayoutDashboard, ListChecks, ListPlus, MessageSquareText, Moon, PanelLeft, PlayCircle, Search, SquareKanban, Sun, Target, Wallet } from "lucide-react";
import { useTour } from "@/components/tour/tourStore";
import { toggleSidebar } from "@/lib/sidebar";
import { useStore } from "@/lib/store/store";
import { switchTheme, useTheme } from "@/lib/theme";
import { ist } from "@/lib/time";
import { inrc } from "@/lib/format";
import { STAGE } from "@/lib/labels";
import { Kbd } from "@/components/ui/primitives";
import { TaskDialog } from "@/components/domain/TaskDialog";
import { ReceiptDialog } from "@/components/domain/ReceiptDialog";

const PAGES = [
  { href: "/start", label: "Start here · Overview", icon: Compass },
  { href: "/", label: "Command center", icon: LayoutDashboard },
  { href: "/pipeline", label: "Pipeline", icon: SquareKanban },
  { href: "/collections", label: "Collections", icon: Wallet },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/bets", label: "Bets & plan", icon: Target },
  { href: "/insights", label: "Insights", icon: Activity },
  { href: "/benchmark", label: "2025 benchmark", icon: History },
  { href: "/data", label: "Data & settings", icon: Database },
];

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("gc:open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gc:open-palette", onOpen);
    };
  }, []);
  return { open, setOpen };
}

export function openPalette() {
  window.dispatchEvent(new Event("gc:open-palette"));
}

export function CommandPalette() {
  const { open, setOpen } = useCommandPalette();
  const router = useRouter();
  const db = useStore((s) => s.db);
  const openDeal = useStore((s) => s.openDeal);
  const openCopilot = useStore((s) => s.openCopilot);
  const setDemoOpen = useStore((s) => s.setDemoOpen);
  const setNow = useStore((s) => s.setNow);
  const theme = useTheme();
  const [taskOpen, setTaskOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [search, setSearch] = useState("");

  const run = (fn: () => void) => {
    setOpen(false);
    setSearch("");
    setTimeout(fn, 60);
  };
  const accName = new Map(db.accounts.map((a) => [a.id, a.name]));

  return (
    <>
      <RD.Root open={open} onOpenChange={setOpen}>
        <RD.Portal>
          <RD.Overlay className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in" />
          <RD.Content className="card-raised fixed left-1/2 top-[14vh] z-[71] w-[calc(100vw-32px)] max-w-[620px] -translate-x-1/2 overflow-hidden data-[state=open]:animate-pop" aria-describedby={undefined}>
            <RD.Title className="sr-only">Command palette</RD.Title>
            <Command loop className="flex max-h-[min(70vh,520px)] flex-col" filter={(value, s, keywords) => (`${value} ${keywords?.join(" ") ?? ""}`.toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
              <div className="flex items-center gap-2.5 border-b border-line px-4">
                <Search className="size-4 shrink-0 text-ink-3" />
                <Command.Input value={search} onValueChange={setSearch} autoFocus placeholder="Search deals, accounts, pages or actions…" className="h-12 w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3" />
                <Kbd>Esc</Kbd>
              </div>
              <Command.List className="min-h-0 flex-1 overflow-y-auto p-1.5 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-ink-3">
                <Command.Empty className="px-3 py-8 text-center text-[13px] text-ink-3">No matches.</Command.Empty>
                <Command.Group heading="Actions">
                  <Item icon={MessageSquareText} label="Ask Copilot" hint="Ctrl J" onSelect={() => run(() => openCopilot(search.trim().length > 3 ? search : undefined))} keywords={["ai", "chat", "analyst", "question"]} />
                  <Item icon={ListPlus} label="New task" onSelect={() => run(() => setTaskOpen(true))} keywords={["create", "todo", "follow up"]} />
                  <Item icon={Banknote} label="Record bank credit" onSelect={() => run(() => setReceiptOpen(true))} keywords={["receipt", "payment", "cash", "collect"]} />
                  <Item icon={Compass} label="Take the product tour" onSelect={() => run(() => useTour.getState().start(1))} keywords={["tour", "help", "overview", "guide", "start"]} />
                  <Item icon={PlayCircle} label="Open guided demo" onSelect={() => run(() => setDemoOpen(true))} keywords={["walkthrough", "workflow"]} />
                  <Item icon={PanelLeft} label="Collapse or expand the sidebar" hint="Ctrl B" onSelect={() => run(() => toggleSidebar())} keywords={["sidebar", "navigation", "compact"]} />
                  <Item icon={theme === "dark" ? Sun : Moon} label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} onSelect={() => run(() => switchTheme(theme === "dark" ? "light" : "dark"))} keywords={["theme", "appearance"]} />
                  <Item icon={CalendarClock} label="Clock: demo default (15 Mar, 18:00)" onSelect={() => run(() => setNow(ist(2027, 3, 15, 18)))} keywords={["time", "simulation", "reset"]} />
                  <Item icon={CalendarClock} label="Clock: just after the cutoff (17 Apr, 12:00)" onSelect={() => run(() => setNow(ist(2027, 4, 17, 12)))} keywords={["time", "simulation", "late"]} />
                </Command.Group>
                <Command.Group heading="Pages">
                  {PAGES.map((p) => (
                    <Item key={p.href} icon={p.icon} label={p.label} onSelect={() => run(() => router.push(p.href))} keywords={["go", "page"]} />
                  ))}
                </Command.Group>
                <Command.Group heading="Deals">
                  {db.deals.map((d) => (
                    <Item key={d.id} icon={Building2} label={`${accName.get(d.accountId)}`} sub={`${d.id} · ${STAGE[d.stage].label} · ${inrc(d.valueInr)}`} onSelect={() => run(() => openDeal(d.id))} keywords={[d.id, d.stage, d.packageCode]} />
                  ))}
                </Command.Group>
                {search.length >= 2 && (
                  <Command.Group heading="Accounts">
                    {db.accounts
                      .filter((a) => !db.deals.some((d) => d.accountId === a.id))
                      .map((a) => (
                        <Item key={a.id} icon={Building2} label={a.name} sub={`${a.id} · ${a.campaignId} · ${a.route}`} onSelect={() => run(() => router.push(`/pipeline?tab=accounts&focus=${a.id}`))} keywords={[a.id, a.campaignId]} />
                      ))}
                  </Command.Group>
                )}
              </Command.List>
              <div className="flex items-center gap-3 border-t border-line bg-panel-2 px-4 py-2 text-[11px] text-ink-3">
                <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> navigate</span>
                <span className="flex items-center gap-1"><Kbd>Enter</Kbd> open</span>
                <span className="ml-auto flex items-center gap-1"><Kbd>Ctrl</Kbd><Kbd>K</Kbd> toggle</span>
              </div>
            </Command>
          </RD.Content>
        </RD.Portal>
      </RD.Root>
      <TaskDialog open={taskOpen} onOpenChange={setTaskOpen} />
      <ReceiptDialog open={receiptOpen} onOpenChange={setReceiptOpen} />
    </>
  );
}

function Item({ icon: Icon, label, sub, hint, onSelect, keywords }: { icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; label: string; sub?: string; hint?: string; onSelect: () => void; keywords?: string[] }) {
  return (
    <Command.Item value={`${label} ${sub ?? ""}`} keywords={keywords} onSelect={onSelect} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-ink-2 outline-none transition-colors data-[selected=true]:bg-hover data-[selected=true]:text-ink">
      <Icon className="size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate">
        {label}
        {sub && <span className="ml-2 text-[11.5px] text-ink-3">{sub}</span>}
      </span>
      {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
    </Command.Item>
  );
}
