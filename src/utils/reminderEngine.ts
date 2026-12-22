import type {
  CourseItem,
  ReminderNotification,
  ReminderSettings,
  TaskItem,
  UrgencyStage,
} from "../types";

export const DEFAULT_CELOE_URL = "https://lms.telkomuniversity.ac.id/my/";

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  browserNotificationsEnabled: false,
  soundEnabled: true,
  quietHoursEnabled: true,
  quietStartHour: 23,
  quietEndHour: 6,
  periodicIntervalCriticalMin: 15,
  periodicIntervalApproachingMin: 120,
  milestonesHours: [24, 6, 3, 1, 0.5, 0.1667],
};

export function sanitizeLmsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const candidate =
    /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function resolveTaskLmsUrl(
  task: TaskItem,
  courses: CourseItem[]
): string | undefined {
  const directTaskUrl = sanitizeLmsUrl(task.lmsUrl);
  if (directTaskUrl) return directTaskUrl;

  if (task.courseId) {
    const matchedCourse = courses.find((c) => c.id === task.courseId);
    const courseUrl = sanitizeLmsUrl(matchedCourse?.lmsUrl);
    if (courseUrl) return courseUrl;
  }

  return undefined;
}

export function findTaskCourse(
  task: TaskItem,
  courses: CourseItem[]
): CourseItem | undefined {
  if (!task.courseId) return undefined;
  return courses.find((c) => c.id === task.courseId);
}

export function getTaskUrgencyStage(task: TaskItem, nowMs: number): UrgencyStage {
  if (task.completed) return "selesai";
  const remainingMs = new Date(task.deadlineIso).getTime() - nowMs;
  if (remainingMs <= 0) return "terlewat";
  const remainingMinutes = remainingMs / 60_000;
  if (remainingMinutes <= 180) return "kritis";
  if (remainingMinutes <= 1440) return "mendekat";
  return "aman";
}

export function getEffectiveIntervalMinutes(
  task: TaskItem,
  stage: UrgencyStage,
  settings: ReminderSettings,
  nowMs: number,
  course?: CourseItem
): number {
  // 1. Task-level custom interval
  if (task.customIntervalMinutes && task.customIntervalMinutes > 0) {
    return task.customIntervalMinutes;
  }

  // 2. Course-level custom interval
  if (course?.customIntervalMinutes && course.customIntervalMinutes > 0) {
    return course.customIntervalMinutes;
  }

  // 3. Global phase-based escalation
  const remainingMin = (new Date(task.deadlineIso).getTime() - nowMs) / 60_000;

  if (stage === "terlewat") {
    return task.cadence === "intensif" ? 15 : 30;
  }

  if (stage === "kritis") {
    const base = settings.periodicIntervalCriticalMin;
    if (remainingMin <= 60) {
      return Math.max(5, Math.round(base / 2));
    }
    if (task.cadence === "intensif") return Math.max(10, base);
    if (task.cadence === "berkala") return Math.max(15, base + 10);
    return Math.max(20, base + 15);
  }

  if (stage === "mendekat") {
    const base = settings.periodicIntervalApproachingMin;
    if (task.cadence === "intensif") return Math.max(30, Math.round(base / 2));
    if (task.cadence === "berkala") return base;
    return Math.min(360, base * 2);
  }

  return task.cadence === "intensif" ? 720 : 1440;
}

export function isWithinQuietHours(nowMs: number, settings: ReminderSettings): boolean {
  if (!settings.quietHoursEnabled) return false;
  const hour = new Date(nowMs).getHours();
  const start = settings.quietStartHour;
  const end = settings.quietEndHour;
  if (start === end) return false;
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

export function formatCountdown(deadlineIso: string, nowMs: number): string {
  const diffMs = new Date(deadlineIso).getTime() - nowMs;
  const absMs = Math.abs(diffMs);
  const totalSeconds = Math.floor(absMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const prefix = diffMs < 0 ? "Lewat " : "";

  if (days > 0) {
    return `${prefix}${days}h ${String(hours).padStart(2, "0")}j ${String(minutes).padStart(2, "0")}m`;
  }
  if (hours > 0) {
    return `${prefix}${String(hours).padStart(2, "0")}j ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}d`;
  }
  return `${prefix}${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}d`;
}

export function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeOnly(msOrIso: number | string): string {
  const date = new Date(msOrIso);
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getNextReminderTimeMs(
  task: TaskItem,
  settings: ReminderSettings,
  nowMs: number,
  course?: CourseItem
): number | null {
  if (task.completed) return null;

  if (task.snoozedUntilIso) {
    const snoozeMs = new Date(task.snoozedUntilIso).getTime();
    if (snoozeMs > nowMs) return snoozeMs;
  }

  const stage = getTaskUrgencyStage(task, nowMs);
  const intervalMs =
    getEffectiveIntervalMinutes(task, stage, settings, nowMs, course) * 60_000;
  const deadlineMs = new Date(task.deadlineIso).getTime();

  const lastMs = task.lastRemindedAtMs ?? 0;
  const nextPeriodicMs = lastMs > 0 ? lastMs + intervalMs : nowMs + intervalMs;

  const sortedMilestonesMin = [...settings.milestonesHours]
    .map((h) => Math.round(h * 60))
    .sort((a, b) => b - a);

  let nearestMilestoneMs: number | null = null;
  for (const mMin of sortedMilestonesMin) {
    const key = formatMilestoneKey(mMin);
    if (task.firedMilestoneKeys.includes(key)) continue;
    const triggerAt = deadlineMs - mMin * 60_000;
    if (triggerAt > nowMs) {
      if (nearestMilestoneMs === null || triggerAt < nearestMilestoneMs) {
        nearestMilestoneMs = triggerAt;
      }
    }
  }

  if (nearestMilestoneMs !== null && nearestMilestoneMs < nextPeriodicMs) {
    return nearestMilestoneMs;
  }
  return nextPeriodicMs;
}

function formatMilestoneKey(minutesBefore: number): string {
  if (minutesBefore >= 60) {
    return `H-${Math.round(minutesBefore / 60)}j`;
  }
  return `H-${minutesBefore}m`;
}

function buildReminderMessage(
  task: TaskItem,
  stage: UrgencyStage,
  remainingMin: number
): { message: string; actionHint: string } {
  const pendingSteps = task.microTasks.filter((m) => !m.done).map((m) => m.title);
  const nextStep = pendingSteps[0] || "Finalisasi & kumpulkan di LMS";

  if (stage === "terlewat") {
    const lateMin = Math.max(1, Math.abs(Math.round(remainingMin)));
    return {
      message: `Tenggat telah lewat ${lateMin} menit. Segera selesaikan atau cek status pengumpulan.`,
      actionHint: `Fokus sekarang: ${nextStep}`,
    };
  }
  if (stage === "kritis") {
    const left = Math.max(1, Math.round(remainingMin));
    return {
      message: `Sisa waktu ${left} menit menuju deadline (estimasi kerja ${task.estimatedMinutes} menit).`,
      actionHint: `Langkah berikutnya: ${nextStep}`,
    };
  }
  if (stage === "mendekat") {
    const hours = (remainingMin / 60).toFixed(1).replace(".0", "");
    return {
      message: `Tenggat tinggal ${hours} jam lagi. Cicil langkah pertama sekarang agar tidak menumpuk.`,
      actionHint: `Mulai dari: ${nextStep}`,
    };
  }
  const hours = Math.round(remainingMin / 60);
  return {
    message: `Pengingat terjadwal: deadline dalam ${hours} jam. Beban estimasi ${task.estimatedMinutes} menit.`,
    actionHint: `Persiapan awal: ${nextStep}`,
  };
}

export interface TickEvaluationResult {
  updatedTasks: TaskItem[];
  newNotifications: ReminderNotification[];
}

export function evaluateRemindersTick(
  tasks: TaskItem[],
  courses: CourseItem[],
  settings: ReminderSettings,
  nowMs: number,
  forceTriggerTaskId?: string
): TickEvaluationResult {
  const newNotifications: ReminderNotification[] = [];
  const quietNow = isWithinQuietHours(nowMs, settings);

  const updatedTasks = tasks.map((task) => {
    if (task.completed) return task;

    const course = findTaskCourse(task, courses);
    const resolvedLmsUrl = resolveTaskLmsUrl(task, courses);
    const stage = getTaskUrgencyStage(task, nowMs);
    const deadlineMs = new Date(task.deadlineIso).getTime();
    const remainingMin = (deadlineMs - nowMs) / 60_000;

    const createNotification = (
      id: string,
      notifStage: UrgencyStage,
      milestoneLabel: string
    ): ReminderNotification => {
      const { message, actionHint } = buildReminderMessage(task, notifStage, remainingMin);
      return {
        id,
        taskId: task.id,
        taskTitle: task.title,
        category: task.category,
        courseId: course?.id,
        courseName: course?.name,
        lmsUrl: resolvedLmsUrl,
        stage: notifStage,
        milestoneLabel,
        message,
        actionHint,
        triggeredAtMs: nowMs,
        deadlineIso: task.deadlineIso,
        read: false,
        acknowledged: false,
      };
    };

    if (forceTriggerTaskId && task.id === forceTriggerTaskId) {
      newNotifications.push(
        createNotification(
          `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          stage,
          "Uji Pengingat Langsung"
        )
      );
      return {
        ...task,
        lastRemindedAtMs: nowMs,
      };
    }

    if (task.snoozedUntilIso) {
      const snoozeMs = new Date(task.snoozedUntilIso).getTime();
      if (nowMs < snoozeMs) {
        return task;
      }
    }

    if (quietNow && remainingMin > 60) {
      return task;
    }

    if (remainingMin <= 0 && !task.firedMilestoneKeys.includes("overdue")) {
      newNotifications.push(
        createNotification(`notif-${nowMs}-${task.id}-overdue`, "terlewat", "Tenggat Terlewati")
      );
      return {
        ...task,
        snoozedUntilIso: undefined,
        lastRemindedAtMs: nowMs,
        firedMilestoneKeys: [...task.firedMilestoneKeys, "overdue"],
      };
    }

    const milestonesMin = [...settings.milestonesHours]
      .map((h) => Math.max(1, Math.round(h * 60)))
      .sort((a, b) => a - b);

    let triggeredMilestoneKey: string | null = null;
    let triggeredMilestoneLabel = "";
    const skippedEarlierKeys: string[] = [];

    for (const mMin of milestonesMin) {
      const key = formatMilestoneKey(mMin);
      if (remainingMin > 0 && remainingMin <= mMin) {
        if (!task.firedMilestoneKeys.includes(key)) {
          if (!triggeredMilestoneKey) {
            triggeredMilestoneKey = key;
            triggeredMilestoneLabel = `Pengingat ${key}`;
          } else {
            skippedEarlierKeys.push(key);
          }
        }
      }
    }

    if (triggeredMilestoneKey) {
      newNotifications.push(
        createNotification(
          `notif-${nowMs}-${task.id}-${triggeredMilestoneKey}`,
          stage,
          triggeredMilestoneLabel
        )
      );

      return {
        ...task,
        snoozedUntilIso: undefined,
        lastRemindedAtMs: nowMs,
        firedMilestoneKeys: Array.from(
          new Set([...task.firedMilestoneKeys, triggeredMilestoneKey, ...skippedEarlierKeys])
        ),
      };
    }

    const intervalMin = getEffectiveIntervalMinutes(task, stage, settings, nowMs, course);
    const intervalMs = intervalMin * 60_000;
    const lastMs = task.lastRemindedAtMs ?? 0;

    const shouldFirePeriodic =
      lastMs > 0
        ? nowMs - lastMs >= intervalMs
        : stage === "kritis" || stage === "terlewat";

    if (shouldFirePeriodic) {
      newNotifications.push(
        createNotification(
          `notif-${nowMs}-${task.id}-periodic`,
          stage,
          `Pengingat Berkala (${intervalMin}m)`
        )
      );

      return {
        ...task,
        snoozedUntilIso: undefined,
        lastRemindedAtMs: nowMs,
      };
    }

    return task;
  });

  return { updatedTasks, newNotifications };
}

export function playReminderChime(stage: UrgencyStage) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      stage === "kritis" || stage === "terlewat"
        ? [659.25, 880, 1046.5]
        : [523.25, 659.25];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.32);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.35);
    });
  } catch {
    // Audio playback may be blocked prior to user interaction
  }
}

export function isBrowserNotificationSafeHost(): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith(".run.app")) return false;
  return true;
}

export function sendBrowserNotification(notif: ReminderNotification) {
  if (!isBrowserNotificationSafeHost()) return;
  if (Notification.permission !== "granted") return;

  try {
    const coursePrefix = notif.courseName ? `[${notif.courseName}] ` : "";
    const instance = new Notification(`${notif.milestoneLabel}: ${coursePrefix}${notif.taskTitle}`, {
      body: `${notif.message}${notif.actionHint ? `\n${notif.actionHint}` : ""}`,
      tag: notif.taskId,
    });
    instance.onclick = () => {
      window.focus();
      instance.close();
    };
  } catch {
    // Ignore restricted iframe notification errors gracefully
  }
}
