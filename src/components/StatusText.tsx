import { AlertOctagon, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import type { UrgencyStage } from "../types";

interface StatusTextProps {
  stage: UrgencyStage;
  compact?: boolean;
}

export function StatusText({ stage, compact = false }: StatusTextProps) {
  if (stage === "terlewat") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 whitespace-nowrap shrink-0">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? "Terlewat" : "Tenggat Terlewat"}</span>
      </span>
    );
  }
  if (stage === "kritis") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Kritis</span>
      </span>
    );
  }
  if (stage === "mendekat") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Mendekat</span>
      </span>
    );
  }
  if (stage === "selesai") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Selesai</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 whitespace-nowrap shrink-0">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Aman</span>
    </span>
  );
}

export function cadenceLabel(cadence: "intensif" | "berkala" | "standar"): string {
  if (cadence === "intensif") return "Intensif";
  if (cadence === "berkala") return "Berkala";
  return "Standar";
}
