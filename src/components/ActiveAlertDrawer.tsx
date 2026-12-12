import { Check, ExternalLink, Sparkles, X } from "lucide-react";
import type { ReminderNotification } from "../types";
import { sanitizeLmsUrl } from "../utils/reminderEngine";
import { StatusText } from "./StatusText";

interface ActiveAlertDrawerProps {
  alerts: ReminderNotification[];
  nudgeLoadingId: string | null;
  onDismiss: (notifId: string) => void;
  onSnooze: (notifId: string, taskId: string, minutes: number) => void;
  onCompleteTask: (notifId: string, taskId: string) => void;
  onRequestAiNudge: (taskId: string) => void;
}

export function ActiveAlertDrawer({
  alerts,
  nudgeLoadingId,
  onDismiss,
  onSnooze,
  onCompleteTask,
  onRequestAiNudge,
}: ActiveAlertDrawerProps) {
  if (alerts.length === 0) return null;

  const visibleAlerts = alerts.slice(0, 2);

  return (
    <div
      className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-md space-y-3"
      aria-live="polite"
    >
      {visibleAlerts.map((alert) => {
        const safeLmsUrl = sanitizeLmsUrl(alert.lmsUrl);

        return (
          <div
            key={alert.id}
            className="bg-white border border-slate-300 rounded-xl shadow-lg p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <StatusText stage={alert.stage} compact />
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-slate-900">{alert.milestoneLabel}</span>
                {alert.courseName && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-600">{alert.courseName}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(alert.id)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
                aria-label="Tutup pengingat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                {alert.taskTitle}
              </h4>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{alert.message}</p>
              {alert.actionHint && (
                <p className="mt-1 text-xs font-medium text-indigo-700">{alert.actionHint}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {safeLmsUrl && (
                <a
                  href={safeLmsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Buka LMS</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              <button
                type="button"
                onClick={() => onSnooze(alert.id, alert.taskId, 15)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Tunda 15m
              </button>

              <button
                type="button"
                disabled={nudgeLoadingId === alert.taskId}
                onClick={() => onRequestAiNudge(alert.taskId)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3 h-3" />
                <span>{nudgeLoadingId === alert.taskId ? "Memuat..." : "Strategi AI"}</span>
              </button>

              <button
                type="button"
                onClick={() => onCompleteTask(alert.id, alert.taskId)}
                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Selesai</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
