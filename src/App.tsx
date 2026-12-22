import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  BellRing,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Cloud,
  LayoutDashboard,
  LogIn,
  Menu,
  Plus,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { ActiveAlertDrawer } from "./components/ActiveAlertDrawer";
import { AiExtractorView } from "./components/AiExtractorView";
import { CloudSyncPanel } from "./components/CloudSyncPanel";
import { CourseModal } from "./components/CourseModal";
import { CoursesView } from "./components/CoursesView";
import { OverviewView } from "./components/OverviewView";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import { ReminderCenterView } from "./components/ReminderCenterView";
import { TaskModal } from "./components/TaskModal";
import { TasksListView } from "./components/TasksListView";
import { auth, signInWithGoogle, signOutUser } from "./firebase";
import {
  batchCreateCoursesAndTasksCloud,
  batchDeleteTasksCloud,
  createCourseCloud,
  createTaskCloud,
  deleteCourseCloud,
  deleteTaskCloud,
  replaceCloudWithDemoData,
  saveSettingsCloud,
  subscribeUserCourses,
  subscribeUserSettings,
  subscribeUserTasks,
  toggleTaskCompleteCloud,
  updateCourseCloud,
  updateTaskCloud,
  updateTaskMicroTasksCloud,
  updateTaskReminderStateCloud,
  updateTaskSmartTipCloud,
} from "./services/cloudSync";
import type {
  AppView,
  CourseItem,
  ExtractedCourseDraft,
  ExtractedTaskDraft,
  MicroTask,
  ParsedIcalEvent,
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
  DEFAULT_CELOE_URL,
  DEFAULT_REMINDER_SETTINGS,
  evaluateRemindersTick,
  findTaskCourse,
  isBrowserNotificationSafeHost,
  playReminderChime,
  resolveTaskLmsUrl,
  sanitizeLmsUrl,
  sendBrowserNotification,
} from "./utils/reminderEngine";

const STORAGE_KEYS = {
  courses: "tenggatcerdas_courses_v2",
  tasks: "tenggatcerdas_tasks_v2",
  settings: "tenggatcerdas_settings_v2",
  browserNotif: "tenggatcerdas_browser_notif_v2",
  notifications: "tenggatcerdas_notifications_v2",
  audit: "tenggatcerdas_audit_v2",
  icalUrl: "tenggatcerdas_ical_url_v1",
  icalAutoSync: "tenggatcerdas_ical_autosync_v1",
  icalLastSync: "tenggatcerdas_ical_last_sync_v1",
};

function hashShortKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const DEMO_COURSE_IDS = new Set([
  "course-pkn",
  "course-kewirausahaan",
  "course-asd",
  "course-ai",
  "course-pk",
  "course-pswd",
  "course-skm",
  "course-mikro",
  "course-ptk3",
]);

const DEMO_TASK_IDS = new Set([
  "demo-1",
  "demo-2",
  "demo-3",
  "demo-4",
  "demo-5",
  "demo-6",
]);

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
    const rawNotif = localStorage.getItem(STORAGE_KEYS.browserNotif);
    const base = raw ? { ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(raw) } : DEFAULT_REMINDER_SETTINGS;
    if (rawNotif === "true" || rawNotif === "false") {
      base.browserNotificationsEnabled = rawNotif === "true";
    }
    if (!isBrowserNotificationSafeHost()) {
      base.browserNotificationsEnabled = false;
    }
    return base;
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
  "ai-ekstrak": "Sinkron LMS & Ekstrak AI",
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

  const [authState, setAuthState] = useState<{ ready: boolean; user: User | null }>({
    ready: false,
    user: null,
  });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [cloudCoursesLoaded, setCloudCoursesLoaded] = useState(false);
  const [cloudTasksLoaded, setCloudTasksLoaded] = useState(false);
  const [isUploadingLocal, setIsUploadingLocal] = useState(false);
  const [dismissedLocalPrompt, setDismissedLocalPrompt] = useState(false);
  const [dismissedGuestHint, setDismissedGuestHint] = useState(false);
  const [fatalCloudError, setFatalCloudError] = useState<Error | null>(null);

  const [icalUrl, setIcalUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.icalUrl) || "";
    } catch {
      return "";
    }
  });
  const [icalAutoSync, setIcalAutoSync] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.icalAutoSync);
      return raw === null ? true : raw === "true";
    } catch {
      return true;
    }
  });
  const [lastIcalSyncIso, setLastIcalSyncIso] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.icalLastSync);
    } catch {
      return null;
    }
  });
  const [isSyncingIcal, setIsSyncingIcal] = useState(false);
  const [icalStatusMessage, setIcalStatusMessage] = useState<string | null>(null);
  const [icalError, setIcalError] = useState<string | null>(null);
  const [icalBlockedByFirewall, setIcalBlockedByFirewall] = useState(false);

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported" | "restricted"
  >(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    if (!isBrowserNotificationSafeHost()) {
      return "restricted";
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
  const prevUidRef = useRef<string | null>(null);
  const preLoginSnapshotRef = useRef<{
    courses: CourseItem[];
    tasks: TaskItem[];
    settings: ReminderSettings;
  } | null>(null);
  const lastAutoSyncScopeRef = useRef<string | null>(null);

  if (fatalCloudError) {
    throw fatalCloudError;
  }

  const activeUid =
    authState.ready && authState.user && authState.user.emailVerified
      ? authState.user.uid
      : null;

  const handleCloudMutationError = useCallback((err: unknown) => {
    setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      const nextUid = nextUser?.uid ?? null;
      if (nextUser && !prevUidRef.current) {
        preLoginSnapshotRef.current = {
          courses: coursesRef.current,
          tasks: tasksRef.current,
          settings: settingsRef.current,
        };
        setCloudCoursesLoaded(false);
        setCloudTasksLoaded(false);
        setDismissedLocalPrompt(false);
      } else if (!nextUser && prevUidRef.current) {
        preLoginSnapshotRef.current = null;
        setCloudCoursesLoaded(false);
        setCloudTasksLoaded(false);
        setCourses(loadInitialCourses());
        setTasks(loadInitialTasks());
        setSettings(loadInitialSettings());
      }
      prevUidRef.current = nextUid;
      setAuthState({ ready: true, user: nextUser });
    });
    return unsub;
  }, []);

  // Live Firestore subscriptions when signed in with verified email
  useEffect(() => {
    if (!authState.ready || !activeUid) return;

    const unsubCourses = subscribeUserCourses(activeUid, (cloudCourses) => {
      setCourses(cloudCourses);
      setCloudCoursesLoaded(true);
    });
    const unsubTasks = subscribeUserTasks(activeUid, (cloudTasks) => {
      setTasks(cloudTasks);
      setCloudTasksLoaded(true);
    });
    const unsubSettings = subscribeUserSettings(activeUid, (cloudSettings) => {
      if (cloudSettings) {
        setSettings((prev) => ({ ...prev, ...cloudSettings }));
      }
    });

    return () => {
      unsubCourses();
      unsubTasks();
      unsubSettings();
    };
  }, [authState.ready, activeUid]);

  // Persist to localStorage only in local/guest mode (plus device-local browser notif pref)
  useEffect(() => {
    if (!authState.ready || authState.user) return;
    try {
      localStorage.setItem(STORAGE_KEYS.courses, JSON.stringify(courses));
    } catch {
      // Ignore quota errors
    }
  }, [courses, authState.ready, authState.user]);

  useEffect(() => {
    if (!authState.ready || authState.user) return;
    try {
      localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // Ignore quota errors
    }
  }, [tasks, authState.ready, authState.user]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.browserNotif,
        String(settings.browserNotificationsEnabled)
      );
      if (authState.ready && !authState.user) {
        localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
      }
    } catch {
      // Ignore quota errors
    }
  }, [settings, authState.ready, authState.user]);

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
      if (
        settingsRef.current.browserNotificationsEnabled &&
        speedRef.current === 1 &&
        offsetRef.current === 0 &&
        isBrowserNotificationSafeHost()
      ) {
        sendBrowserNotification(triggered[0]);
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
        const previousMap = new Map(tasksRef.current.map((t) => [t.id, t]));
        tasksRef.current = updatedTasks;
        setTasks(updatedTasks);
        dispatchTriggeredNotifications(newNotifications);

        // Sync reminder timestamps to Firestore only in real-time mode (never during accelerated sim)
        if (activeUid && speedRef.current === 1 && offsetRef.current === 0) {
          for (const updated of updatedTasks) {
            const prev = previousMap.get(updated.id);
            if (
              prev &&
              (prev.lastRemindedAtMs !== updated.lastRemindedAtMs ||
                prev.firedMilestoneKeys.length !== updated.firedMilestoneKeys.length)
            ) {
              void updateTaskReminderStateCloud(activeUid, updated.id, {
                lastRemindedAtMs: updated.lastRemindedAtMs,
                firedMilestoneKeys: updated.firedMilestoneKeys,
              }).catch(handleCloudMutationError);
            }
          }
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [dispatchTriggeredNotifications, activeUid, handleCloudMutationError]);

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
      if (activeUid && speedRef.current === 1 && offsetRef.current === 0) {
        const updated = updatedTasks.find((t) => t.id === taskId);
        if (updated) {
          void updateTaskReminderStateCloud(activeUid, updated.id, {
            lastRemindedAtMs: updated.lastRemindedAtMs,
            firedMilestoneKeys: updated.firedMilestoneKeys,
          }).catch(handleCloudMutationError);
        }
      }
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    if (!isBrowserNotificationSafeHost()) {
      setNotificationPermission("restricted");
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
      const updatedCourse: CourseItem = {
        id: courseData.id,
        name: courseData.name,
        code: courseData.code,
        lecturer: courseData.lecturer,
        lmsUrl: courseData.lmsUrl,
        defaultPriority: courseData.defaultPriority,
        customIntervalMinutes: courseData.customIntervalMinutes,
      };
      setCourses((prev) =>
        prev.map((c) => (c.id === courseData.id ? updatedCourse : c))
      );
      if (activeUid) {
        void updateCourseCloud(activeUid, updatedCourse).catch(handleCloudMutationError);
      }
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
      if (activeUid) {
        void createCourseCloud(activeUid, newCourse).catch(handleCloudMutationError);
      }
      setBannerFeedback(`Mata kuliah "${courseData.name}" berhasil ditambahkan.`);
    }
  };

  const handleDeleteCourse = (courseId: string) => {
    const linkedTaskIds = tasks.filter((t) => t.courseId === courseId).map((t) => t.id);
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
    setTasks((prev) =>
      prev.map((t) => (t.courseId === courseId ? { ...t, courseId: undefined } : t))
    );
    if (selectedCourseFilter === courseId) {
      setSelectedCourseFilter("semua");
    }
    if (activeUid) {
      void deleteCourseCloud(activeUid, courseId, linkedTaskIds).catch(
        handleCloudMutationError
      );
    }
  };

  const handleToggleTaskComplete = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCompleted = !target.completed;
    const completedAtIso = nextCompleted ? new Date(nowMs).toISOString() : undefined;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: nextCompleted,
              completedAtIso,
            }
          : t
      )
    );
    if (activeUid) {
      void toggleTaskCompleteCloud(
        activeUid,
        taskId,
        nextCompleted,
        completedAtIso
      ).catch(handleCloudMutationError);
    }
  };

  const handleToggleMicroTask = (taskId: string, microTaskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextMicroTasks = target.microTasks.map((m) =>
      m.id === microTaskId ? { ...m, done: !m.done } : m
    );

    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, microTasks: nextMicroTasks } : t))
    );
    if (activeUid) {
      void updateTaskMicroTasksCloud(activeUid, taskId, nextMicroTasks).catch(
        handleCloudMutationError
      );
    }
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
      const existingTask = tasks.find((t) => t.id === taskData.id);
      const updatedTask: TaskItem = {
        id: taskData.id,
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
        completed: existingTask?.completed ?? false,
        completedAtIso: existingTask?.completedAtIso,
        snoozedUntilIso: existingTask?.snoozedUntilIso,
        lastRemindedAtMs: existingTask?.lastRemindedAtMs,
        firedMilestoneKeys: [],
        smartTip: existingTask?.smartTip,
      };
      setTasks((prev) =>
        prev.map((t) => (t.id === taskData.id ? updatedTask : t))
      );
      if (activeUid) {
        void updateTaskCloud(activeUid, updatedTask).catch(handleCloudMutationError);
      }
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
      if (activeUid) {
        void createTaskCloud(activeUid, newTask).catch(handleCloudMutationError);
      }
    }
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (activeUid) {
      void deleteTaskCloud(activeUid, taskId).catch(handleCloudMutationError);
    }
  };

  const handleImportExtracted = (
    extractedCourses: ExtractedCourseDraft[],
    extractedTasks: ExtractedTaskDraft[]
  ) => {
    // 1. Merge courses without creating duplicates (match by code or normalized name)
    const mergedCourses = [...courses];
    const newlyAddedCourses: CourseItem[] = [];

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

        const createdCourse: CourseItem = {
          id: `ai-course-${Date.now()}-${idx}`,
          name: draft.name.trim(),
          code: draft.code.trim() || "UMUM",
          lecturer: draft.lecturer.trim() || "Belum diisi",
          lmsUrl: cleanUrl,
          defaultPriority: validPriority,
        };
        mergedCourses.unshift(createdCourse);
        newlyAddedCourses.push(createdCourse);
      }
    });

    if (newlyAddedCourses.length > 0) {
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

    if (activeUid && (newlyAddedCourses.length > 0 || importedTasks.length > 0)) {
      void batchCreateCoursesAndTasksCloud(
        activeUid,
        newlyAddedCourses,
        importedTasks
      ).catch(handleCloudMutationError);
    }

    const parts: string[] = [];
    if (newlyAddedCourses.length > 0) parts.push(`${newlyAddedCourses.length} mata kuliah baru`);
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
      if (activeUid) {
        void updateTaskSmartTipCloud(activeUid, taskId, tipText).catch(
          handleCloudMutationError
        );
      }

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
    if (activeUid) {
      void updateTaskReminderStateCloud(activeUid, taskId, {
        snoozedUntilIso: snoozeUntilIso,
      }).catch(handleCloudMutationError);
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true, acknowledged: true } : n))
    );
    setActiveToasts((prev) => prev.filter((a) => a.id !== notifId));
  };

  const handleLoadDemoData = () => {
    handleResetSimTime();
    const freshBase = Date.now();
    const demoCourses = createCeloeDemoCourses();
    const demoTasks = createStackedDemoTasks(freshBase);
    if (activeUid) {
      const prevCourseIds = courses.map((c) => c.id);
      const prevTaskIds = tasks.map((t) => t.id);
      void replaceCloudWithDemoData(
        activeUid,
        prevCourseIds,
        prevTaskIds,
        demoCourses,
        demoTasks
      ).catch(handleCloudMutationError);
    } else {
      setCourses(demoCourses);
      setTasks(demoTasks);
    }
    setNotifications(createInitialDemoNotifications(freshBase));
    setScheduleAudit(null);
    setActiveToasts([]);
    setSelectedCourseFilter("semua");
    setBannerFeedback("Contoh 9 mata kuliah CeLOE dan 6 deadline aktif berhasil dimuat ulang.");
  };

  const handleClearDemoTasks = () => {
    const demoTaskIdsToRemove = tasks
      .filter((t) => DEMO_TASK_IDS.has(t.id))
      .map((t) => t.id);
    if (demoTaskIdsToRemove.length === 0) return;

    const removeSet = new Set(demoTaskIdsToRemove);
    setTasks((prev) => prev.filter((t) => !removeSet.has(t.id)));
    setNotifications((prev) => prev.filter((n) => !removeSet.has(n.taskId)));
    setActiveToasts((prev) => prev.filter((a) => !removeSet.has(a.taskId)));

    if (activeUid) {
      void batchDeleteTasksCloud(activeUid, demoTaskIdsToRemove).catch(
        handleCloudMutationError
      );
    }
    setBannerFeedback("Data contoh berhasil dihapus.");
  };

  const handleSignInGoogle = async () => {
    setIsSigningIn(true);
    try {
      const signedUser = await signInWithGoogle();
      setBannerFeedback(
        `Masuk sebagai ${signedUser.displayName || signedUser.email || "Akun Google"}. Sinkronisasi cloud aktif.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("popup-closed-by-user") && !msg.includes("cancelled-popup-request")) {
        setBannerFeedback("Gagal masuk dengan akun Google. Silakan coba lagi.");
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOutCloud = async () => {
    try {
      await signOutUser();
      setBannerFeedback("Keluar dari sinkronisasi cloud. Beralih ke penyimpanan lokal perangkat.");
    } catch {
      setBannerFeedback("Gagal keluar dari sesi cloud.");
    }
  };

  const localPendingCandidates = useMemo(() => {
    if (
      !activeUid ||
      !cloudCoursesLoaded ||
      !cloudTasksLoaded ||
      dismissedLocalPrompt ||
      !preLoginSnapshotRef.current
    ) {
      return null;
    }

    const snap = preLoginSnapshotRef.current;
    const cloudIsEmpty = courses.length === 0 && tasks.length === 0;
    const cloudCourseIds = new Set(courses.map((c) => c.id));
    const cloudTaskIds = new Set(tasks.map((t) => t.id));

    const candidateCourses = cloudIsEmpty
      ? snap.courses
      : snap.courses.filter(
          (c) => !DEMO_COURSE_IDS.has(c.id) && !cloudCourseIds.has(c.id)
        );
    const candidateTasks = cloudIsEmpty
      ? snap.tasks
      : snap.tasks.filter(
          (t) => !DEMO_TASK_IDS.has(t.id) && !cloudTaskIds.has(t.id)
        );

    if (candidateCourses.length === 0 && candidateTasks.length === 0) {
      return null;
    }

    return {
      courses: candidateCourses,
      tasks: candidateTasks,
      settings: cloudIsEmpty ? snap.settings : undefined,
      cloudIsEmpty,
    };
  }, [activeUid, cloudCoursesLoaded, cloudTasksLoaded, dismissedLocalPrompt, courses, tasks]);

  const handleUploadLocalToCloud = async () => {
    if (!activeUid || !localPendingCandidates) return;
    setIsUploadingLocal(true);
    try {
      await batchCreateCoursesAndTasksCloud(
        activeUid,
        localPendingCandidates.courses,
        localPendingCandidates.tasks,
        localPendingCandidates.settings
      );
      preLoginSnapshotRef.current = null;
      setDismissedLocalPrompt(true);
      setBannerFeedback(
        `${localPendingCandidates.courses.length} mata kuliah dan ${localPendingCandidates.tasks.length} tugas berhasil disinkronkan ke cloud.`
      );
    } catch (err) {
      handleCloudMutationError(err);
    } finally {
      setIsUploadingLocal(false);
    }
  };

  const applySyncedIcalEvents = useCallback(
    async (events: ParsedIcalEvent[]) => {
      const currentCourses = [...coursesRef.current];
      const allCurrentTasks = [...tasksRef.current];
      const demoIdsToRemove =
        events.length > 0
          ? allCurrentTasks.filter((t) => DEMO_TASK_IDS.has(t.id)).map((t) => t.id)
          : [];
      const demoRemoveSet = new Set(demoIdsToRemove);
      const currentTasks = allCurrentTasks.filter((t) => !demoRemoveSet.has(t.id));

      const newCourses: CourseItem[] = [];
      const newTasks: TaskItem[] = [];
      const updatedTasks: TaskItem[] = [];
      const referenceMs = Date.now() + offsetRef.current;

      const normalizeTitleKey = (raw: string): string =>
        raw
          .toLowerCase()
          .replace(/\s*:\s*/g, ": ")
          .replace(/\s+/g, " ")
          .trim();

      const findOrCreateCourse = (rawCourseCode: string): CourseItem | undefined => {
        const cleanCode = rawCourseCode.trim();
        if (!cleanCode) return undefined;

        const normCode = cleanCode.toLowerCase().replace(/\s+/g, " ").trim();
        const baseCode = normCode.replace(/\s*\[[^\]]*\]\s*/g, "").trim();

        const exactMatch = currentCourses.find((c) => {
          const cCode = c.code.trim().toLowerCase();
          const cName = c.name.trim().toLowerCase();
          return cCode === normCode || cName === normCode;
        });
        if (exactMatch) return exactMatch;

        const nameMatch = currentCourses.find((c) => {
          const cName = c.name.trim().toLowerCase();
          return cName.length >= 4 && normCode.includes(cName);
        });
        if (nameMatch) return nameMatch;

        const codeMatch = currentCourses.find((c) => {
          const cBase = c.code.trim().toLowerCase().replace(/\s*\[[^\]]*\]\s*/g, "").trim();
          return (
            cBase.length >= 4 &&
            baseCode.length >= 4 &&
            (cBase === baseCode || baseCode.includes(cBase) || cBase.includes(baseCode))
          );
        });
        if (codeMatch) return codeMatch;

        const created: CourseItem = {
          id: `ical-c-${hashShortKey(normCode)}`,
          name: cleanCode.slice(0, 160),
          code: cleanCode.slice(0, 80),
          lecturer: "LMS CeLOE",
          lmsUrl: DEFAULT_CELOE_URL,
          defaultPriority: "Tinggi",
        };
        currentCourses.unshift(created);
        newCourses.push(created);
        return created;
      };

      for (const ev of events) {
        const matchedCourse = findOrCreateCourse(ev.courseCode);
        const deterministicId = `ical-${ev.eventKey}`;
        const normTitle = normalizeTitleKey(ev.title);

        const existingTask = currentTasks.find(
          (t) =>
            t.id === deterministicId ||
            (normalizeTitleKey(t.title) === normTitle &&
              (t.courseId || "") === (matchedCourse?.id || ""))
        );

        const cleanEventUrl = sanitizeLmsUrl(ev.lmsUrl);

        if (existingTask) {
          const deadlineChanged = existingTask.deadlineIso !== ev.deadlineIso;
          const urlAdded = Boolean(cleanEventUrl && !existingTask.lmsUrl);
          const courseChanged = Boolean(matchedCourse?.id && !existingTask.courseId);
          if (deadlineChanged || urlAdded || courseChanged) {
            const nextTask: TaskItem = {
              ...existingTask,
              courseId: existingTask.courseId || matchedCourse?.id,
              notes: existingTask.notes || ev.notes.slice(0, 2000),
              deadlineIso: ev.deadlineIso,
              lmsUrl: cleanEventUrl || existingTask.lmsUrl,
              firedMilestoneKeys: deadlineChanged ? [] : existingTask.firedMilestoneKeys,
            };
            const idx = currentTasks.findIndex((t) => t.id === existingTask.id);
            if (idx >= 0) currentTasks[idx] = nextTask;
            updatedTasks.push(nextTask);
          }
          continue;
        }

        const remainingHours =
          (new Date(ev.deadlineIso).getTime() - referenceMs) / 3_600_000;
        const priority: TaskPriority =
          remainingHours <= 24
            ? "Kritis"
            : matchedCourse?.defaultPriority || "Tinggi";
        const cadence: ReminderCadence =
          remainingHours <= 24
            ? "intensif"
            : remainingHours <= 168
            ? "berkala"
            : "standar";

        const createdTask: TaskItem = {
          id: deterministicId,
          title: ev.title.slice(0, 240),
          notes: ev.notes.slice(0, 2000),
          category: "Kuliah",
          courseId: matchedCourse?.id,
          lmsUrl: cleanEventUrl || matchedCourse?.lmsUrl || DEFAULT_CELOE_URL,
          priority,
          deadlineIso: ev.deadlineIso,
          estimatedMinutes: 45,
          cadence,
          microTasks: [
            {
              id: `${deterministicId}-s1`,
              title: "Buka detail instruksi tugas di CeLOE",
              done: false,
            },
            {
              id: `${deterministicId}-s2`,
              title: "Kerjakan dan periksa format berkas",
              done: false,
            },
            {
              id: `${deterministicId}-s3`,
              title: "Unggah tugas sebelum tenggat",
              done: false,
            },
          ],
          completed: false,
          firedMilestoneKeys: [],
        };
        currentTasks.unshift(createdTask);
        newTasks.push(createdTask);
      }

      if (newCourses.length > 0) {
        setCourses(currentCourses);
      }
      if (newTasks.length > 0 || updatedTasks.length > 0 || demoIdsToRemove.length > 0) {
        setTasks(currentTasks);
      }
      if (demoIdsToRemove.length > 0) {
        setNotifications((prev) => prev.filter((n) => !demoRemoveSet.has(n.taskId)));
        setActiveToasts((prev) => prev.filter((a) => !demoRemoveSet.has(a.taskId)));
      }

      if (activeUid) {
        if (demoIdsToRemove.length > 0) {
          await batchDeleteTasksCloud(activeUid, demoIdsToRemove);
        }
        if (newCourses.length > 0 || newTasks.length > 0) {
          await batchCreateCoursesAndTasksCloud(activeUid, newCourses, newTasks);
        }
        for (const t of updatedTasks) {
          await updateTaskCloud(activeUid, t);
        }
      }

      return {
        addedCount: newTasks.length,
        updatedCount: updatedTasks.length,
        clearedDemoCount: demoIdsToRemove.length,
        totalCount: events.length,
      };
    },
    [activeUid]
  );

  const runIcalSync = useCallback(
    async (options: {
      calendarUrl?: string;
      icsContent?: string;
      silent?: boolean;
    }) => {
      setIsSyncingIcal(true);
      setIcalError(null);
      setIcalBlockedByFirewall(false);
      if (!options.silent) {
        setIcalStatusMessage(null);
      }

      try {
        const res = await fetch("/api/lms/sync-ical", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            calendarUrl: options.calendarUrl,
            icsContent: options.icsContent,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setIcalBlockedByFirewall(data.code === "CLOUDFLARE_BLOCKED");
          throw new Error(data.error || "Gagal menyinkronkan kalender LMS.");
        }

        const events: ParsedIcalEvent[] = Array.isArray(data.events) ? data.events : [];
        const result = await applySyncedIcalEvents(events);
        const syncedIso = data.fetchedAtIso || new Date().toISOString();
        setLastIcalSyncIso(syncedIso);
        try {
          localStorage.setItem(STORAGE_KEYS.icalLastSync, syncedIso);
        } catch {
          // Ignore storage error
        }

        if (result.addedCount > 0 || result.updatedCount > 0 || result.clearedDemoCount > 0) {
          const msg = `Sinkron LMS berhasil: ${result.addedCount} tugas baru, ${result.updatedCount} jadwal diperbarui.`;
          setIcalStatusMessage(msg);
          setBannerFeedback(msg);
        } else {
          const msg = `Kalender CeLOE sudah terbaru (${result.totalCount} jadwal dipantau).`;
          setIcalStatusMessage(msg);
          if (!options.silent) {
            setBannerFeedback(msg);
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Gagal menyinkronkan kalender LMS.";
        setIcalError(msg);
        if (!options.silent) {
          setBannerFeedback(msg);
        }
      } finally {
        setIsSyncingIcal(false);
      }
    },
    [applySyncedIcalEvents]
  );

  const handleSyncIcalUrl = async (url: string, autoSync: boolean) => {
    const clean = url.trim();
    setIcalUrl(clean);
    setIcalAutoSync(autoSync);
    try {
      localStorage.setItem(STORAGE_KEYS.icalUrl, clean);
      localStorage.setItem(STORAGE_KEYS.icalAutoSync, String(autoSync));
    } catch {
      // Ignore storage error
    }
    await runIcalSync({ calendarUrl: clean, silent: false });
  };

  const handleSyncIcalFile = async (icsContent: string) => {
    await runIcalSync({ icsContent, silent: false });
  };

  const handleToggleIcalAutoSync = (enabled: boolean) => {
    setIcalAutoSync(enabled);
    try {
      localStorage.setItem(STORAGE_KEYS.icalAutoSync, String(enabled));
    } catch {
      // Ignore storage error
    }
  };

  const handleClearIcalUrl = () => {
    setIcalUrl("");
    setIcalStatusMessage(null);
    setIcalError(null);
    setIcalBlockedByFirewall(false);
    try {
      localStorage.removeItem(STORAGE_KEYS.icalUrl);
      localStorage.removeItem(STORAGE_KEYS.icalLastSync);
    } catch {
      // Ignore storage error
    }
    setLastIcalSyncIso(null);
    setBannerFeedback("Tautan kalender CeLOE dihapus dari perangkat ini.");
  };

  // Automatic LMS iCalendar sync on initial ready & every 30 minutes
  useEffect(() => {
    if (!authState.ready || !icalUrl || !icalAutoSync) return;
    if (activeUid && (!cloudCoursesLoaded || !cloudTasksLoaded)) return;

    const scopeKey = `${activeUid || "local"}:${icalUrl}`;
    if (lastAutoSyncScopeRef.current !== scopeKey) {
      lastAutoSyncScopeRef.current = scopeKey;
      void runIcalSync({ calendarUrl: icalUrl, silent: true });
    }

    const intervalId = window.setInterval(() => {
      void runIcalSync({ calendarUrl: icalUrl, silent: true });
    }, 30 * 60_000);

    return () => window.clearInterval(intervalId);
  }, [
    authState.ready,
    activeUid,
    cloudCoursesLoaded,
    cloudTasksLoaded,
    icalUrl,
    icalAutoSync,
    runIcalSync,
  ]);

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
    { id: "ai-ekstrak", label: "Sinkron & Ekstrak", icon: Sparkles },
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
          <CloudSyncPanel
            authReady={authState.ready}
            user={authState.user}
            isSigningIn={isSigningIn}
            isSyncing={Boolean(activeUid && (!cloudCoursesLoaded || !cloudTasksLoaded))}
            isUploadingLocal={isUploadingLocal}
            pendingLocalSummary={
              localPendingCandidates
                ? {
                    coursesCount: localPendingCandidates.courses.length,
                    tasksCount: localPendingCandidates.tasks.length,
                    cloudIsEmpty: localPendingCandidates.cloudIsEmpty,
                  }
                : null
            }
            onSignIn={handleSignInGoogle}
            onSignOut={handleSignOutCloud}
            onUploadLocal={handleUploadLocalToCloud}
            onDismissLocalPrompt={() => setDismissedLocalPrompt(true)}
          />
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
            <div className="p-3 border-t border-slate-200 space-y-2.5">
              <CloudSyncPanel
                authReady={authState.ready}
                user={authState.user}
                isSigningIn={isSigningIn}
                isSyncing={Boolean(activeUid && (!cloudCoursesLoaded || !cloudTasksLoaded))}
                isUploadingLocal={isUploadingLocal}
                pendingLocalSummary={
                  localPendingCandidates
                    ? {
                        coursesCount: localPendingCandidates.courses.length,
                        tasksCount: localPendingCandidates.tasks.length,
                        cloudIsEmpty: localPendingCandidates.cloudIsEmpty,
                      }
                    : null
                }
                onSignIn={handleSignInGoogle}
                onSignOut={handleSignOutCloud}
                onUploadLocal={handleUploadLocalToCloud}
                onDismissLocalPrompt={() => setDismissedLocalPrompt(true)}
              />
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
          {authState.ready && !authState.user && !dismissedGuestHint && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-700">
              <div className="flex items-start sm:items-center gap-2.5">
                <Cloud className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  Ingin mata kuliah dan tugas terhubung otomatis antara HP dan laptop? Masuk dengan
                  akun Google yang sama di kedua perangkat.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSignInGoogle}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isSigningIn ? "Menghubungkan..." : "Masuk Google"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedGuestHint(true)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                  aria-label="Tutup info sinkronisasi"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {localPendingCandidates && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs text-slate-800">
              <div className="flex items-start sm:items-center gap-2.5">
                <Cloud className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  {localPendingCandidates.cloudIsEmpty
                    ? `Akun cloud Anda masih kosong. Unggah ${localPendingCandidates.courses.length} mata kuliah dan ${localPendingCandidates.tasks.length} tugas dari perangkat ini agar langsung muncul di HP & laptop?`
                    : `Ditemukan ${localPendingCandidates.courses.length} mata kuliah dan ${localPendingCandidates.tasks.length} tugas lokal yang belum ada di akun cloud Anda.`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleUploadLocalToCloud}
                  disabled={isUploadingLocal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{isUploadingLocal ? "Mengunggah..." : "Unggah ke Cloud"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedLocalPrompt(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg transition-colors"
                >
                  Nanti
                </button>
              </div>
            </div>
          )}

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
              isCloudSynced={Boolean(activeUid)}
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
              onUpdateSettings={(partial) => {
                const nextSettings = { ...settings, ...partial };
                setSettings(nextSettings);
                if (activeUid) {
                  const cloudKeysChanged =
                    "soundEnabled" in partial ||
                    "quietHoursEnabled" in partial ||
                    "quietStartHour" in partial ||
                    "quietEndHour" in partial ||
                    "periodicIntervalCriticalMin" in partial ||
                    "periodicIntervalApproachingMin" in partial ||
                    "milestonesHours" in partial;
                  if (cloudKeysChanged) {
                    void saveSettingsCloud(activeUid, nextSettings).catch(
                      handleCloudMutationError
                    );
                  }
                }
              }}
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
              icalUrl={icalUrl}
              icalAutoSync={icalAutoSync}
              isSyncingIcal={isSyncingIcal}
              lastIcalSyncIso={lastIcalSyncIso}
              icalStatusMessage={icalStatusMessage}
              icalError={icalError}
              icalBlockedByFirewall={icalBlockedByFirewall}
              onSyncIcalUrl={handleSyncIcalUrl}
              onSyncIcalFile={handleSyncIcalFile}
              onToggleIcalAutoSync={handleToggleIcalAutoSync}
              onClearIcalUrl={handleClearIcalUrl}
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
              hasDemoTasks={tasks.some((t) => DEMO_TASK_IDS.has(t.id))}
              onClearDemoTasks={handleClearDemoTasks}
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
