import type { Tone } from "@/components/ui/primitives";
import type { DealStage, TargetCase } from "./types";
import type { Decision } from "./engine/bets";
import type { Severity } from "./engine/alerts";

export const STAGE: Record<DealStage, { label: string; tone: Tone }> = {
  proposal_sent: { label: "Proposal sent", tone: "info" },
  negotiating: { label: "Negotiating", tone: "accent" },
  signed: { label: "Signed", tone: "good" },
  on_hold: { label: "On hold", tone: "warn" },
  lost: { label: "Lost", tone: "neutral" },
};

export const DECISION: Record<Decision, { tone: Tone; label: string }> = {
  scale: { tone: "good", label: "Scale" },
  change: { tone: "warn", label: "Change" },
  stop: { tone: "bad", label: "Stop" },
  pending: { tone: "neutral", label: "Pending" },
};

export const SEVERITY: Record<Severity, { tone: Tone; label: string }> = {
  critical: { tone: "bad", label: "Critical" },
  high: { tone: "bad", label: "High" },
  medium: { tone: "warn", label: "Medium" },
  low: { tone: "neutral", label: "Low" },
};

export const CASE_SHORT: Record<TargetCase, string> = {
  fallback: "Fallback",
  operating: "Operating",
  intermediate: "Intermediate",
  stretch: "Stretch",
};

export const PAY_STATE: Record<string, { label: string; tone: Tone }> = {
  paid: { label: "Paid", tone: "good" },
  overpaid: { label: "Overpaid", tone: "info" },
  partial: { label: "Part-paid", tone: "warn" },
  unpaid: { label: "Unpaid", tone: "neutral" },
  void: { label: "Void", tone: "neutral" },
};

export const RISK: Record<string, { label: string; tone: Tone }> = {
  after_cutoff: { label: "After cutoff", tone: "bad" },
  overdue: { label: "Overdue", tone: "bad" },
  tight: { label: "Tight", tone: "warn" },
  not_accepted: { label: "Not accepted", tone: "warn" },
  ok: { label: "On schedule", tone: "info" },
  settled: { label: "Settled", tone: "good" },
};
