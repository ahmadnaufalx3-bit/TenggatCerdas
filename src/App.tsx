import { useCallback, useEffect, useRef, useState } from "react";
import {
  BellRing,
  BookOpen,
  CalendarClock,
  CheckSquare,
  LayoutDashboard,
  Menu,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { ActiveAlertDrawer } from "./components/ActiveAlertDrawer";
import { AiExtractorView } from "./components/AiExtractorView";
import { CourseModal } from "./components/CourseModal";
import { CoursesView } from "./components/CoursesView";
import { OverviewView } from "./components/OverviewView";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import { ReminderCenterView } from "./components/ReminderCenterView";
import { TaskModal } from "./components/TaskModal";
import { TasksListView } from "./components/TasksListView";
import type {
  AppView,
  CourseItem,
  ExtractedCourseDraft,
  ExtractedTaskDraft,
  MicroTask,
  ReminderCadence,
  ReminderNotification,
  ReminderSettings,
  ScheduleAuditResult,
  TaskCategory,
  TaskItem,
  TaskPriority,
} from "./types";
import {
  createCeloeDemoCourses,
  createInitialDemoNotifications,
  createStackedDemoTasks,
} from "./utils/demoData";
import {
  DEFAULT_REMINDER_SETTINGS,
  evaluateRemindersTick,
  findTaskCourse,
  playReminderChime,
  resolveTaskLmsUrl,
  sanitizeLmsUrl,
  sendBrowserNotification,
} from "./utils/reminderEngine";

const STORAGE_KEYS = {
  courses: "tenggatcerdas_courses_v2",
  tasks: "tenggatcerdas_tasks_v2",
  settings: "tenggatcerdas_settings_v2",
  notifications: "tenggatcerdas_notifications_v2",
  audit: "tenggatcerdas_audit_v2",
};

function loadInitialCourses(): CourseItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.courses);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return createCeloeDemoCourses();
}

function loadInitialTasks(): TaskItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.tasks);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return createStackedDemoTasks(Date.now());
}

function loadInitialSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (raw) {
      return { ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_REMINDER_SETTINGS;
}

function loadInitialNotifications(): ReminderNotification[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.notifications);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return createInitialDemoNotifications(Date.now());
}

function loadInitialAudit(): ScheduleAuditResult | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.audit);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage read errors
  }
  return null;
}

const VIEW_TITLES: Record<AppView, string> = {
  ringkasan: "Ringkasan & Jadwal",
  matkul: "Mata Kuliah LMS",
  pengingat: "Pusat Pengingat Pintar",
  "ai-ekstrak": "Ekstrak PDF & Tugas AI",
  tugas: "Semua Tugas",
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>("ringkasan");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [courses, setCourses] = useState<CourseItem[]>(loadInitialCourses);
  const [tasks, setTasks] = useState<TaskItem[]>(loadInitialTasks);
  const [settings, setSettings] = useState<ReminderSettings>(loadInitialSettings);
  const [notifications, setNotifications] = useState<ReminderNotification[]>(
    loadInitialNotifications
  );
  const [scheduleAudit, setScheduleAudit] = useState<ScheduleAuditResult | null>(
    loadInitialAudit
  );

  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("semua");
  const [activeToasts, setActiveToasts] = useState<ReminderNotification[]>([]);
  const [simSpeedMultiplier, setSimSpeedMultiplier] = useState<number>(1);
  const [timeOffsetMs, setTimeOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [nudgeLoadingId, setNudgeLoadingId] = useState<string | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<string | null>(null);

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    return Notification.permission;
  });

  const coursesRef = useRef(courses);
  coursesRef.current = courses;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const offsetRef = useRef(timeOffsetMs);
  offsetRef.current = timeOffsetMs;
  const speedRef = useRef(simSpeedMultiplier);
  speedRef.current = simSpeedMultiplier;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.courses, JSON.stringify(courses));
    } catch {
      // Ignore quota errors
    }
  }, [courses]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // Ignore quota errors
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.notifications,
        JSON.stringify(notifications.slice(0, 80))
      );
    } catch {
      // Ignore quota errors
    }
  }, [notifications]);

  useEffect(() => {
    try {
      if (scheduleAudit) {
        localStorage.setItem(STORAGE_KEYS.audit, JSON.stringify(scheduleAudit));
      } else {
        localStorage.removeItem(STORAGE_KEYS.audit);
      }
    } catch {
      // Ignore quota errors
    }
  }, [scheduleAudit]);

  const dispatchTriggeredNotifications = useCallback(
    (triggered: ReminderNotification[]) => {
      if (triggered.length === 0) return;

      setNotifications((prev) => [...triggered, ...prev].slice(0, 80));
      setActiveToasts((prev) => [...triggered, ...prev].slice(0, 4));

      if (settingsRef.current.soundEnabled) {
        playReminderChime(triggered[0].stage);
      }
      if (settingsRef.current.browserNotificationsEnabled) {
        triggered.forEach((n) => sendBrowserNotification(n));
      }
    },
    []
  );

  // 1-second reminder & countdown tick loop
  useEffect(() => {
    const timer = window.setInterval(() => {
      let nextOffset = offsetRef.current;
      if (speedRef.current > 1) {
        nextOffset += (speedRef.current - 1) * 1000;
        offsetRef.current = nextOffset;
        setTimeOffsetMs(nextOffset);
      }

      const virtualNow = Date.now() + nextOffset;
      setNowMs(virtualNow);

      const { updatedTasks, newNotifications } = evaluateRemindersTick(
        tasksRef.current,
        coursesRef.current,
        settingsRef.current,
        virtualNow
      );

      if (newNotifications.length > 0) {
        setTasks(updatedTasks);
        dispatchTriggeredNotifications(newNotifications);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [dispatchTriggeredNotifications]);

  const handleJumpTimeMinutes = (minutes: number) => {
    const addedMs = minutes * 60_000;
    const nextOffset = offsetRef.current + addedMs;
    offsetRef.current = nextOffset;
    setTimeOffsetMs(nextOffset);

    const virtualNow = Date.now() + nextOffset;
    setNowMs(virtualNow);

    const { updatedTasks, newNotifications } = evaluateRemindersTick(
      tasksRef.current,
      coursesRef.current,
      settingsRef.current,
      virtualNow
    );
    if (newNotifications.length > 0) {
      setTasks(updatedTasks);
      dispatchTriggeredNotifications(newNotifications);
    }
  };

  const handleResetSimTime = () => {
    setSimSpeedMultiplier(1);
    speedRef.current = 1;
    setTimeOffsetMs(0);
    offsetRef.current = 0;
    setNowMs(Date.now());
  };

  const handleTestReminder = (taskId: string) => {
    const virtualNow = Date.now() + offsetRef.current;
    const { updatedTasks, newNotifications } = evaluateRemindersTick(
      tasksRef.current,
      coursesRef.current,
      settingsRef.current,
      virtualNow,
      taskId
    );
    if (newNotifications.length > 0) {
      setTasks(updatedTasks);
      dispatchTriggeredNotifications(newNotifications);
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === "granted") {
        setSettings((prev) => ({ ...prev, browserNotificationsEnabled: true }));
      }
    } catch {
      setNotificationPermission("denied");
    }
  };

  const handleSaveCourse = (courseData: {
    id?: string;
    name: string;
    code: string;
    lecturer: string;
    lmsUrl: string;
    defaultPriority: TaskPriority;
    customIntervalMinutes?: number;
  }) => {
    if (courseData.id) {
      setCourses((prev) =>
        prev.map((c) =>
          c.id === courseData.id
            ? {
                ...c,
                name: courseData.name,
                code: courseData.code,
                lecturer: courseData.lecturer,
                lmsUrl: courseData.lmsUrl,
                defaultPriority: courseData.defaultPriority,
                customIntervalMinutes: courseData.customIntervalMinutes,
              }
            : c
        )
      );
      setBannerFeedback(`Mata kuliah "${courseData.name}" berhasil diperbarui.`);
    } else {
      const newCourse: CourseItem = {
        id: `course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: courseData.name,
        code: courseData.code,
        lecturer: courseData.lecturer,
        lmsUrl: courseData.lmsUrl,
        defaultPriority: courseData.defaultPriority,
        customIntervalMinutes: courseData.customIntervalMinutes,
      };
      setCourses((prev) => [newCourse, ...prev]);
      setBannerFeedback(`Mata kuliah "${courseData.name}" berhasil ditambahkan.`);
    }
  };

  const handleDeleteCourse = (courseId: string) => {
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
    setTasks((prev) =>
      prev.map((t) => (t.courseId === courseId ? { ...t, courseId: undefined } : t))
    );
    if (selectedCourseFilter === courseId) {
      setSelectedCourseFilter("semua");
    }
  };

  const handleToggleTaskComplete = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: !t.completed,
              completedAtIso: !t.completed ? new Date(nowMs).toISOString() : undefined,
            }
          : t
      )
    );
  };

  const handleToggleMicroTask = (taskId: string, microTaskId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              microTasks: t.microTasks.map((m) =>
                m.id === microTaskId ? { ...m, done: !m.done } : m
              ),
            }
          : t
      )
    );
  };

  const handleSaveTask = (taskData: {
    id?: string;
    title: string;
    notes: string;
    category: TaskCategory;
    courseId?: string;
    lmsUrl?: string;
    priority: TaskPriority;
    deadlineIso: string;
    estimatedMinutes: number;
    cadence: ReminderCadence;
    customIntervalMinutes?: number;
    microTasks: MicroTask[];
  }) => {
    if (taskData.id) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskData.id
            ? {
                ...t,
                title: taskData.title,
                notes: taskData.notes,
                category: taskData.category,
                courseId: taskData.courseId,
                lmsUrl: taskData.lmsUrl,
                priority: taskData.priority,
                deadlineIso: taskData.deadlineIso,
                estimatedMinutes: taskData.estimatedMinutes,
                cadence: taskData.cadence,
                customIntervalMinutes: taskData.customIntervalMinutes,
                microTasks: taskData.microTasks,
                firedMilestoneKeys: [],
              }
            : t
        )
      );
    } else {
      const newTask: TaskItem = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: taskData.title,
        notes: taskData.notes,
        category: taskData.category,
        courseId: taskData.courseId,
        lmsUrl: taskData.lmsUrl,
        priority: taskData.priority,
        deadlineIso: taskData.deadlineIso,
        estimatedMinutes: taskData.estimatedMinutes,
        cadence: taskData.cadence,
        customIntervalMinutes: taskData.customIntervalMinutes,
        microTasks: taskData.microTasks,
        completed: false,
        firedMilestoneKeys: [],
      };
      setTasks((prev) => [newTask, ...prev]);
    }
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleImportExtracted = (
    extractedCourses: ExtractedCourseDraft[],
    extractedTasks: ExtractedTaskDraft[]
  ) => {
    // 1. Merge courses without creating duplicates (match by code or normalized name)
    const mergedCourses = [...courses];
    let addedCoursesCount = 0;

    extractedCourses.forEach((draft, idx) => {
      const normName = draft.name.trim().toLowerCase();
      const normCode = draft.code.trim().toLowerCase();
      const existing = mergedCourses.find(
        (c) =>
          c.name.trim().toLowerCase() === normName ||
          (normCode && normCode !== "umum" && c.code.trim().toLowerCase() === normCode)
      );

      if (!existing) {
        const cleanUrl = sanitizeLmsUrl(draft.lmsUrl) || "";
        const validPriority: TaskPriority = ["Kritis", "Tinggi", "Sedang", "Rendah"].includes(
          draft.defaultPriority
        )
          ? draft.defaultPriority
          : "Tinggi";

        mergedCourses.unshift({
          id: `ai-course-${Date.now()}-${idx}`,
          name: draft.name.trim(),
          code: draft.code.trim() || "UMUM",
          lecturer: draft.lecturer.trim() || "Belum diisi",
          lmsUrl: cleanUrl,
          defaultPriority: validPriority,
        });
        addedCoursesCount += 1;
      }
    });

    if (addedCoursesCount > 0) {
      setCourses(mergedCourses);
    }

    // 2. Link extracted tasks to matching courses
    const importedTasks: TaskItem[] = extractedTasks.map((d, idx) => {
      const targetName = (d.courseName || "").trim().toLowerCase();
      const targetCode = (d.courseCode || "").trim().toLowerCase();
      const matchedCourse = mergedCourses.find(
        (c) =>
          (targetCode && c.code.trim().toLowerCase() === targetCode) ||
          (targetName &&
            (c.name.trim().toLowerCase() === targetName ||
              c.name.trim().toLowerCase().includes(targetName) ||
              targetName.includes(c.name.trim().toLowerCase())))
      );

      return {
        id: `ai-${Date.now()}-${idx}`,
        title: d.title,
        notes: d.notes,
        category: matchedCourse
          ? "Kuliah"
          : ((["Kuliah", "Kerja", "Proyek", "Pribadi"].includes(d.category)
              ? d.category
              : "Proyek") as TaskCategory),
        courseId: matchedCourse?.id,
        lmsUrl: sanitizeLmsUrl(d.lmsUrl),
        priority: (["Kritis", "Tinggi", "Sedang", "Rendah"].includes(d.priority)
          ? d.priority
          : "Tinggi") as TaskPriority,
        deadlineIso: d.deadlineIso,
        estimatedMinutes: Math.max(10, Number(d.estimatedMinutes) || 45),
        cadence: (["intensif", "berkala", "standar"].includes(d.cadence)
          ? d.cadence
          : "berkala") as ReminderCadence,
        microTasks: (d.microTasks || []).map((step, sIdx) => ({
          id: `ai-step-${Date.now()}-${idx}-${sIdx}`,
          title: step,
          done: false,
        })),
        completed: false,
        firedMilestoneKeys: [],
      };
    });

    if (importedTasks.length > 0) {
      setTasks((prev) => [...importedTasks, ...prev]);
    }

    const parts: string[] = [];
    if (addedCoursesCount > 0) parts.push(`${addedCoursesCount} mata kuliah baru`);
    if (importedTasks.length > 0) parts.push(`${importedTasks.length} tugas`);

    setBannerFeedback(
      parts.length > 0
        ? `Berhasil menambahkan ${parts.join(" dan ")} ke jadwal pribadi Anda.`
        : "Data mata kuliah sudah ada sebelumnya, tidak ada duplikat yang ditambahkan."
    );
    setActiveView(importedTasks.length > 0 ? "ringkasan" : "matkul");
  };

  const handleOptimizeSchedule = async () => {
    const active = tasks.filter((t) => !t.completed);
    if (active.length === 0) return;

    setOptimizeError(null);
    setIsOptimizing(true);
    try {
      const res = await fetch("/api/ai/optimize-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: active.map((t) => {
            const course = findTaskCourse(t, courses);
            return {
              id: t.id,
              title: course ? `[${course.name}] ${t.title}` : t.title,
              category: t.category,
              priority: t.priority,
              deadlineIso: t.deadlineIso,
              estimatedMinutes: t.estimatedMinutes,
              pendingMicroTasksCount: t.microTasks.filter((m) => !m.done).length,
            };
          }),
          referenceIso: new Date(nowMs).toISOString(),
          workStartHour: 8,
          workEndHour: 22,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyusun jadwal AI.");
      }
      setScheduleAudit(data);
    } catch (err) {
      setOptimizeError(err instanceof Error ? err.message : "Gagal menghubungi server AI.");
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleRequestSmartNudge = async (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    setNudgeLoadingId(taskId);
    try {
      const course = findTaskCourse(target, courses);
      const lmsUrl = resolveTaskLmsUrl(target, courses);
      const remainingMinutes = Math.round(
        (new Date(target.deadlineIso).getTime() - nowMs) / 60_000
      );
      const res = await fetch("/api/ai/smart-nudge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskTitle: course ? `${target.title} (${course.name})` : target.title,
          category: target.category,
          remainingMinutes,
          estimatedMinutes: target.estimatedMinutes,
          pendingMicroTasks: target.microTasks.filter((m) => !m.done).map((m) => m.title),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal membuat strategi cepat AI.");
      }

      const tipText = `${data.nudgeBody} Langkah pertama: ${data.immediateStep}`;
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, smartTip: tipText } : t))
      );

      const nudgeNotif: ReminderNotification = {
        id: `nudge-${Date.now()}`,
        taskId: target.id,
        taskTitle: target.title,
        category: target.category,
        courseId: course?.id,
        courseName: course?.name,
        lmsUrl,
        stage: remainingMinutes <= 180 ? "kritis" : "mendekat",
        milestoneLabel: data.nudgeTitle || "Strategi Fokus AI",
        message: data.nudgeBody,
        actionHint: data.immediateStep,
        triggeredAtMs: nowMs,
        deadlineIso: target.deadlineIso,
        read: false,
        acknowledged: false,
      };
      setNotifications((prev) => [nudgeNotif, ...prev].slice(0, 80));
      setActiveToasts((prev) => [nudgeNotif, ...prev].slice(0, 4));
    } catch (err) {
      setBannerFeedback(
        err instanceof Error ? err.message : "Gagal meminta strategi cepat AI."
      );
    } finally {
      setNudgeLoadingId(null);
    }
  };

  const handleSnoozeNotification = (notifId: string, taskId: string, minutes: number) => {
    const snoozeUntilIso = new Date(nowMs + minutes * 60_000).toISOString();
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, snoozedUntilIso: snoozeUntilIso } : t))
    );
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true, acknowledged: true } : n))
    );
    setActiveToasts((prev) => prev.filter((a) => a.id !== notifId));
  };

  const handleLoadDemoData = () => {
    handleResetSimTime();
    const freshBase = Date.now();
    setCourses(createCeloeDemoCourses());
    setTasks(createStackedDemoTasks(freshBase));
    setNotifications(createInitialDemoNotifications(freshBase));
    setScheduleAudit(null);
    setActiveToasts([]);
    setSelectedCourseFilter("semua");
    setBannerFeedback("Contoh 9 mata kuliah CeLOE dan 6 deadline aktif berhasil dimuat ulang.");
  };

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const navItems: Array<{
    id: AppView;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: "ringkasan", label: "Ringkasan & Jadwal", icon: LayoutDashboard },
    {
      id: "matkul",
      label: "Mata Kuliah",
      icon: BookOpen,
      count: courses.length,
    },
    {
      id: "pengingat",
      label: "Pengingat Pintar",
      icon: BellRing,
      count: unreadNotifications > 0 ? unreadNotifications : undefined,
    },
    { id: "ai-ekstrak", label: "Ekstrak PDF / AI", icon: Sparkles },
    {
      id: "tugas",
      label: "Semua Tugas",
      icon: CheckSquare,
      count: tasks.filter((t) => !t.completed).length,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("ringkasan");
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            TenggatCerdas
          </a>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Menu utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs text-slate-500">
            <p className="font-medium text-slate-700">Jam Referensi Pribadi</p>
            <p className="mt-0.5 font-mono tabular-nums text-slate-900">
              {new Date(nowMs).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </p>
            {simSpeedMultiplier > 1 && (
              <p className="mt-0.5 text-[11px] font-medium text-indigo-700">
                Simulasi {simSpeedMultiplier}x berjalan
              </p>
            )}
          </div>
          <PWAInstallButton />
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">TenggatCerdas</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active
                        ? "bg-indigo-50 text-indigo-700"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <PWAInstallButton />
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left — Primary action right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeView === "matkul") {
                  setEditingCourse(null);
                  setCourseModalOpen(true);
                } else {
                  setEditingTask(null);
                  setTaskModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{activeView === "matkul" ? "Tambah Matkul" : "Tambah Tugas"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          {bannerFeedback && (
            <div className="flex items-center justify-between gap-4 px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-700">
              <span className="inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>{bannerFeedback}</span>
              </span>
              <button
                type="button"
                onClick={() => setBannerFeedback(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                aria-label="Tutup pesan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeView === "ringkasan" && (
            <OverviewView
              tasks={tasks}
              courses={courses}
              settings={settings}
              nowMs={nowMs}
              notificationsSentCount={notifications.length}
              scheduleAudit={scheduleAudit}
              isOptimizing={isOptimizing}
              optimizeError={optimizeError}
              nudgeLoadingId={nudgeLoadingId}
              onOptimizeSchedule={handleOptimizeSchedule}
              onToggleTaskComplete={handleToggleTaskComplete}
              onToggleMicroTask={handleToggleMicroTask}
              onTestReminder={handleTestReminder}
              onRequestSmartNudge={handleRequestSmartNudge}
              onOpenAiExtractor={() => setActiveView("ai-ekstrak")}
              onLoadDemoData={handleLoadDemoData}
            />
          )}

          {activeView === "matkul" && (
            <CoursesView
              courses={courses}
              tasks={tasks}
              nowMs={nowMs}
              onAddCourse={() => {
                setEditingCourse(null);
                setCourseModalOpen(true);
              }}
              onEditCourse={(course) => {
                setEditingCourse(course);
                setCourseModalOpen(true);
              }}
              onDeleteCourse={handleDeleteCourse}
              onSelectCourseTasks={(courseId) => {
                setSelectedCourseFilter(courseId);
                setActiveView("tugas");
              }}
              onOpenAiExtractor={() => setActiveView("ai-ekstrak")}
              onLoadCeloeDemo={handleLoadDemoData}
            />
          )}

          {activeView === "pengingat" && (
            <ReminderCenterView
              tasks={tasks}
              courses={courses}
              settings={settings}
              notifications={notifications}
              nowMs={nowMs}
              simSpeedMultiplier={simSpeedMultiplier}
              timeOffsetMs={timeOffsetMs}
              notificationPermission={notificationPermission}
              onChangeSimSpeed={(speed) => {
                speedRef.current = speed;
                setSimSpeedMultiplier(speed);
              }}
              onJumpTimeMinutes={handleJumpTimeMinutes}
              onResetSimTime={handleResetSimTime}
              onUpdateSettings={(partial) =>
                setSettings((prev) => ({ ...prev, ...partial }))
              }
              onRequestBrowserPermission={handleRequestBrowserPermission}
              onTestSound={() => playReminderChime("kritis")}
              onTestTaskReminder={handleTestReminder}
              onSnoozeNotification={handleSnoozeNotification}
              onAcknowledgeNotification={(id) =>
                setNotifications((prev) =>
                  prev.map((n) =>
                    n.id === id ? { ...n, read: true, acknowledged: true } : n
                  )
                )
              }
              onMarkAllRead={() =>
                setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
              }
              onClearNotifications={() => setNotifications([])}
              onCompleteTask={handleToggleTaskComplete}
            />
          )}

          {activeView === "ai-ekstrak" && (
            <AiExtractorView
              referenceNowMs={nowMs}
              onImportExtracted={handleImportExtracted}
            />
          )}

          {activeView === "tugas" && (
            <TasksListView
              tasks={tasks}
              courses={courses}
              selectedCourseFilter={selectedCourseFilter}
              settings={settings}
              nowMs={nowMs}
              onChangeCourseFilter={setSelectedCourseFilter}
              onToggleComplete={handleToggleTaskComplete}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
              onDeleteTask={handleDeleteTask}
              onTestReminder={handleTestReminder}
              onAddTask={() => {
                setEditingTask(null);
                setTaskModalOpen(true);
              }}
              onLoadDemo={handleLoadDemoData}
            />
          )}
        </main>
      </div>

      <TaskModal
        isOpen={taskModalOpen}
        editingTask={editingTask}
        courses={courses}
        referenceNowMs={nowMs}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />

      <CourseModal
        isOpen={courseModalOpen}
        editingCourse={editingCourse}
        onClose={() => {
          setCourseModalOpen(false);
          setEditingCourse(null);
        }}
        onSave={handleSaveCourse}
      />

      <ActiveAlertDrawer
        alerts={activeToasts}
        nudgeLoadingId={nudgeLoadingId}
        onDismiss={(notifId) => {
          setActiveToasts((prev) => prev.filter((a) => a.id !== notifId));
          setNotifications((prev) =>
            prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
          );
        }}
        onSnooze={handleSnoozeNotification}
        onCompleteTask={(notifId, taskId) => {
          handleToggleTaskComplete(taskId);
          setActiveToasts((prev) => prev.filter((a) => a.id !== notifId));
        }}
        onRequestAiNudge={handleRequestSmartNudge}
      />

      <OfflineIndicator />
    </div>
  );
}
