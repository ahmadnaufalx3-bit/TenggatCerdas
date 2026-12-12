import { useState } from "react";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type {
  CourseItem,
  ReminderSettings,
  ScheduleAuditResult,
  TaskItem,
} from "../types";
import {
  findTaskCourse,
  formatCountdown,
  formatShortDateTime,
  formatTimeOnly,
  getEffectiveIntervalMinutes,
  getNextReminderTimeMs,
  getTaskUrgencyStage,
  resolveTaskLmsUrl,
} from "../utils/reminderEngine";
import { StatusText } from "./StatusText";

interface OverviewViewProps {
  tasks: TaskItem[];
  courses: CourseItem[];
  settings: ReminderSettings;
  nowMs: number;
  notificationsSentCount: number;
  scheduleAudit: ScheduleAuditResult | null;
  isOptimizing: boolean;
  optimizeError: string | null;
  nudgeLoadingId: string | null;
  onOptimizeSchedule: () => void;
  onToggleTaskComplete: (taskId: string) => void;
  onToggleMicroTask: (taskId: string, microTaskId: string) => void;
  onTestReminder: (taskId: string) => void;
  onRequestSmartNudge: (taskId: string) => void;
  onOpenAiExtractor: () => void;
  onLoadDemoData: () => void;
}

export function OverviewView({
  tasks,
  courses,
  settings,
  nowMs,
  notificationsSentCount,
  scheduleAudit,
  isOptimizing,
  optimizeError,
  nudgeLoadingId,
  onOptimizeSchedule,
  onToggleTaskComplete,
  onToggleMicroTask,
  onTestReminder,
  onRequestSmartNudge,
  onOpenAiExtractor,
  onLoadDemoData,
}: OverviewViewProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  const activeTasks = tasks
    .filter((t) => !t.completed)
    .sort(
      (a, b) => new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime()
    );

  const criticalCount = activeTasks.filter((t) => {
    const stage = getTaskUrgencyStage(t, nowMs);
    return stage === "kritis" || stage === "terlewat";
  }).length;

  const totalEstimatedMinutes = activeTasks.reduce((acc, t) => acc + t.estimatedMinutes, 0);
  const totalHoursText = `${Math.floor(totalEstimatedMinutes / 60)}j ${
    totalEstimatedMinutes % 60
  }m`;

  return (
    <div className="space-y-6">
      {/* 4-column flat KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Tugas Aktif</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {activeTasks.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {courses.length} mata kuliah · {tasks.filter((t) => t.completed).length} selesai
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Deadline Kritis (&lt; 3 Jam)</p>
          <p
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              criticalCount > 0 ? "text-red-600" : "text-slate-900"
            }`}
          >
            {criticalCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {criticalCount > 0 ? "Eskalasi pengingat aktif" : "Tidak ada yang kritis"}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Notifikasi Terpicu</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {notificationsSentCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {settings.soundEnabled ? "Audio aktif" : "Mode senyap"} ·{" "}
            {settings.browserNotificationsEnabled ? "Desktop aktif" : "In-app aktif"}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Beban Kerja</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalHoursText}
          </p>
          <p className="mt-1 text-xs text-slate-500">Estimasi seluruh tugas aktif</p>
        </div>
      </div>

      {/* Main split: Urgent Queue (left 7 cols) + AI Time-Blocking Plan (right 5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Urgent Queue & Live Periodic Countdown */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Antrean Deadline &amp; Jadwal Pengingat
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Frekuensi notifikasi meningkat otomatis saat batas waktu semakin dekat.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAiExtractor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Impor PDF / Catatan AI</span>
            </button>
          </div>

          {activeTasks.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                Belum ada deadline aktif saat ini
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Tambahkan tugas manual, unggah PDF halaman LMS CeLOE lewat AI, atau muat contoh
                simulasi jadwal kuliah.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onLoadDemoData}
                  className="px-4 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Muat Contoh Jadwal CeLOE
                </button>
                <button
                  type="button"
                  onClick={onOpenAiExtractor}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Impor PDF LMS
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeTasks.map((task) => {
                const course = findTaskCourse(task, courses);
                const lmsUrl = resolveTaskLmsUrl(task, courses);
                const stage = getTaskUrgencyStage(task, nowMs);
                const countdown = formatCountdown(task.deadlineIso, nowMs);
                const intervalMin = getEffectiveIntervalMinutes(
                  task,
                  stage,
                  settings,
                  nowMs,
                  course
                );
                const nextRemindMs = getNextReminderTimeMs(task, settings, nowMs, course);
                const isExpanded = expandedTaskId === task.id;
                const doneSteps = task.microTasks.filter((m) => m.done).length;

                return (
                  <div key={task.id} className="px-6 py-4 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <StatusText stage={stage} compact />
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-600 font-medium">
                            {course ? course.name : task.category}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-500">
                            Est. {task.estimatedMinutes} mnt
                          </span>
                          {task.microTasks.length > 0 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs text-slate-500 tabular-nums">
                                {doneSteps}/{task.microTasks.length} langkah
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="mt-1 text-sm font-medium text-slate-900 truncate">
                          {task.title}
                        </h3>

                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span>Tenggat: {formatShortDateTime(task.deadlineIso)}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            Berkala tiap{" "}
                            <span className="font-mono tabular-nums text-slate-700">
                              {intervalMin}m
                            </span>
                          </span>
                          {nextRemindMs && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span>
                                Berikutnya:{" "}
                                <span className="font-mono tabular-nums text-slate-700">
                                  {formatTimeOnly(nextRemindMs)}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="text-right">
                          <div
                            className={`text-sm font-mono font-semibold tabular-nums ${
                              stage === "terlewat" || stage === "kritis"
                                ? "text-red-600"
                                : stage === "mendekat"
                                ? "text-amber-600"
                                : "text-slate-700"
                            }`}
                          >
                            {countdown}
                          </div>
                          <div className="text-[11px] text-slate-400">sisa waktu</div>
                        </div>

                        <div className="flex items-center gap-1">
                          {lmsUrl && (
                            <a
                              href={lmsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka halaman LMS mata kuliah / tugas"
                              className="p-2 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                              aria-label={`Buka LMS untuk ${task.title}`}
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => onTestReminder(task.id)}
                            title="Picu notifikasi pengingat sekarang"
                            className="p-2 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                            aria-label={`Tes pengingat untuk ${task.title}`}
                          >
                            <BellRing className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTaskId((prev) => (prev === task.id ? null : task.id))
                            }
                            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                            aria-label="Lihat detail dan langkah"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleTaskComplete(task.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Selesai</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
                        {task.notes && (
                          <p className="text-xs text-slate-600 leading-relaxed">{task.notes}</p>
                        )}

                        {task.smartTip && (
                          <div className="px-3.5 py-2.5 bg-indigo-50/70 rounded-lg text-xs text-indigo-950">
                            <span className="font-medium">Saran AI: </span>
                            {task.smartTip}
                          </div>
                        )}

                        {task.microTasks.length > 0 && (
                          <ul className="space-y-1.5">
                            {task.microTasks.map((step) => (
                              <li key={step.id}>
                                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer py-1">
                                  <input
                                    type="checkbox"
                                    checked={step.done}
                                    onChange={() => onToggleMicroTask(task.id, step.id)}
                                    className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                                  />
                                  <span className={step.done ? "line-through text-slate-400" : ""}>
                                    {step.title}
                                  </span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {lmsUrl && (
                            <a
                              href={lmsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                            >
                              <span>Buka Halaman LMS</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}

                          <button
                            type="button"
                            disabled={nudgeLoadingId === task.id}
                            onClick={() => onRequestSmartNudge(task.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-indigo-200 hover:bg-indigo-50 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {nudgeLoadingId === task.id
                                ? "Menyusun strategi..."
                                : "Minta Strategi Cepat AI"}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* AI Time-Blocking Plan */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Rencana Blok Waktu AI
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Urutan eksekusi bebas bentrok untuk deadline menumpuk.
              </p>
            </div>
            <button
              type="button"
              disabled={isOptimizing || activeTasks.length === 0}
              onClick={onOptimizeSchedule}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isOptimizing ? "animate-spin" : ""}`} />
              <span>{isOptimizing ? "Menyusun..." : "Susun Jadwal"}</span>
            </button>
          </div>

          <div className="p-6">
            {optimizeError && (
              <div className="mb-4 px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {optimizeError}
              </div>
            )}

            {isOptimizing ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : !scheduleAudit ? (
              <div className="py-8 text-center">
                <CalendarClock className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-slate-800">
                  Jadwal blok waktu belum disusun
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                  Klik &ldquo;Susun Jadwal&rdquo; agar AI mendeteksi potensi bentrok dan mengatur
                  urutan pengerjaan paling efektif.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-700 leading-relaxed">{scheduleAudit.summary}</p>

                {scheduleAudit.overloadWarnings.length > 0 && (
                  <div className="px-3.5 py-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Deteksi Potensi Menumpuk</span>
                    </div>
                    <ul className="space-y-1 text-xs text-amber-800/90 pl-5 list-disc">
                      {scheduleAudit.overloadWarnings.map((warn, idx) => (
                        <li key={idx}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="divide-y divide-slate-100 border-t border-slate-100">
                  {scheduleAudit.timeBlocks.map((block, index) => (
                    <div key={`${block.taskId}-${index}`} className="py-3.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-indigo-700 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          {formatTimeOnly(block.startIso)} – {formatTimeOnly(block.endIso)}
                        </span>
                        <span className="tabular-nums">
                          {block.category} · {block.durationMinutes} mnt
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-medium text-slate-900">
                        {index + 1}. {block.taskTitle}
                      </h4>
                      <p className="mt-1 text-xs text-slate-600">{block.focusAdvice}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
