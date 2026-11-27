"use client";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight, BookOpenText, Compass, Crosshair, Gauge, ListChecks, MessageSquareText, PlayCircle, Scale, Sparkles, Stethoscope } from "lucide-react";
import { useStore } from "@/lib/store/store";
import { Button, Card } from "@/components/ui/primitives";
import { SECTIONS, SECTION_SUMMARY, STEPS, type TourSection } from "@/components/tour/steps";
import { useTour } from "@/components/tour/tourStore";

const PAGE_NAME: Record<string, string> = {
  "/": "Command center",
  "/pipeline": "Pipeline",
  "/collections": "Collections",
  "/tasks": "Tasks",
  "/bets": "Bets & plan",
  "/insights": "Insights",
  "/benchmark": "2025 benchmark",
  "/data": "Data & settings",
};

const SECTION_ICON: Record<string, typeof Gauge> = {
  "1 · Measure": Gauge,
  "2 · Diagnose": Stethoscope,
  "3 · Decide": Scale,
  "4 · Execute": ListChecks,
  "5 · AI copilot": MessageSquareText,
};

const README_URL = "https://github.com/RoyaleAce/Risa_labs#readme";

const ALSO: { title: string; body: string; href: string }[] = [
  { title: "Changes are saved", body: "Every edit is saved in this browser and recalculates every number. Reload any page to check; Data & settings can export, import or reset the data.", href: "/data" },
  { title: "The original data stays available", body: "The 2025 benchmark page shows the original historical dataset; Data & settings downloads it, accepts a changed copy and restores the original.", href: "/benchmark" },
  { title: "Facts and assumptions are labelled", body: "The assumptions register marks every number as a fact, an assumption, simulated or still open, and the AI labels them the same way.", href: "/data" },
];

export default function StartHerePage() {
  const start = useTour((s) => s.start);
  const setDemoOpen = useStore((s) => s.setDemoOpen);

  return (
    <div className="space-y-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        <Card className="overflow-hidden">
          <div className="grid gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-accent">CampusFest E-Summit 2027 · Sponsorship</div>
              <h2 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink">What this product does, and where to find it</h2>
              <p className="mt-2.5 max-w-[62ch] text-[13.5px] leading-relaxed text-ink-2">
                A command center for one goal: collect as much sponsorship cash as possible before the festival opens (cutoff 17 Apr 2027, 09:30 IST). It works in five areas, listed below with the screens for each. <b className="font-medium text-ink">Show me</b> highlights the exact panel; the tour walks through all of them in order.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" icon={<Compass className="size-3.5" />} onClick={() => start(1)}>
                  Start the tour
                </Button>
                <Button variant="secondary" icon={<PlayCircle className="size-3.5" />} onClick={() => setDemoOpen(true)}>
                  Run the guided demo
                </Button>
                <a href={README_URL} target="_blank" rel="noreferrer">
                  <Button variant="ghost" icon={<BookOpenText className="size-3.5" />}>
                    README
                    <ArrowUpRight className="ml-0.5 size-3.5 text-ink-3" />
                  </Button>
                </a>
              </div>
            </div>
            <ol className="grid gap-2 text-[12.5px]">
              {SECTIONS.map((s) => {
                const Icon = SECTION_ICON[s];
                return (
                  <li key={s}>
                    <a href={`#${slug(s)}`} className="focus-ring flex items-center gap-3 rounded-xl border border-line bg-panel-2/60 px-3 py-2.5 transition-colors hover:border-line-2 hover:bg-hover">
                      <span className="grid size-7 place-items-center rounded-lg bg-accent-soft text-accent">
                        <Icon className="size-3.5" />
                      </span>
                      <span className="font-medium text-ink">{s}</span>
                      <span className="num ml-auto text-[11.5px] text-ink-3">{STEPS.filter((x) => x.section === s).length} screens</span>
                    </a>
                  </li>
                );
              })}
            </ol>
          </div>
        </Card>
      </motion.div>

      {SECTIONS.map((s, si) => (
        <SectionCard key={s} section={s} delay={0.05 * (si + 1)} onShow={start} />
      ))}

      <Card className="px-5 py-5">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
          <Sparkles className="size-4 text-accent" />
          Also built in
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {ALSO.map((a) => (
            <Link key={a.title} href={a.href} className="focus-ring group rounded-xl border border-line bg-panel-2/50 px-3.5 py-3 transition-colors hover:border-line-2 hover:bg-hover">
              <div className="text-[13px] font-medium text-ink">{a.title}</div>
              <div className="mt-1 text-[12.5px] leading-snug text-ink-2">{a.body}</div>
              <div className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-accent">
                Open {PAGE_NAME[a.href]}
                <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </div>
            </Link>
          ))}
        </div>
        <p className="mt-4 text-[12px] leading-relaxed text-ink-3">The README explains the research, assumptions, calculations, data sources, setup, tools and testing behind the numbers.</p>
      </Card>
    </div>
  );
}

function slug(s: string) {
  return s.replace(/[^a-z]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
}

function SectionCard({ section, delay, onShow }: { section: TourSection; delay: number; onShow: (i: number) => void }) {
  const Icon = SECTION_ICON[section];
  const steps = STEPS.map((st, i) => ({ st, i })).filter(({ st }) => st.section === section);
  return (
    <motion.div id={slug(section)} className="scroll-mt-24" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay }}>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start gap-3 px-5 pt-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{section}</div>
            <div className="mt-1 max-w-[90ch] text-[13px] leading-snug text-ink-2">{SECTION_SUMMARY[section]}</div>
          </div>
          <Button size="sm" variant="secondary" icon={<Compass className="size-3.5" />} onClick={() => onShow(steps[0].i)}>
            Tour this area
          </Button>
        </div>
        <div className="mt-4 divide-y divide-line border-t border-line">
          {steps.map(({ st, i }) => (
            <div key={st.id} className="grid items-center gap-3 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-medium text-ink">{st.title}</span>
                  <span className="text-[11.5px] text-ink-3">{PAGE_NAME[st.route ?? "/"]}</span>
                </div>
                <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-2">{st.body}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="ghost" icon={<Crosshair className="size-3.5" />} onClick={() => onShow(i)}>
                  Show me
                </Button>
                <Link href={st.route ?? "/"}>
                  <Button size="sm" variant="ghost">
                    Open
                    <ArrowUpRight className="ml-0.5 size-3.5 text-ink-3" />
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </motion.div>
  );
}
