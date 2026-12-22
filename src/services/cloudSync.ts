import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
  type Unsubscribe,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import type {
  CourseItem,
  MicroTask,
  ReminderCadence,
  ReminderSettings,
  TaskCategory,
  TaskItem,
  TaskPriority,
} from "../types";

const VALID_PRIORITIES: TaskPriority[] = ["Kritis", "Tinggi", "Sedang", "Rendah"];
const VALID_CATEGORIES: TaskCategory[] = ["Kuliah", "Kerja", "Proyek", "Pribadi"];
const VALID_CADENCES: ReminderCadence[] = ["intensif", "berkala", "standar"];

export function sanitizeDocId(rawId: string, prefix = "doc"): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 128);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}-${Date.now()}`;
}

function clampString(val: string | undefined, maxLen: number): string {
  return (val ?? "").trim().slice(0, maxLen);
}

function normalizePriority(p: TaskPriority): TaskPriority {
  return VALID_PRIORITIES.includes(p) ? p : "Tinggi";
}

function normalizeCategory(c: TaskCategory): TaskCategory {
  return VALID_CATEGORIES.includes(c) ? c : "Kuliah";
}

function normalizeCadence(c: ReminderCadence): ReminderCadence {
  return VALID_CADENCES.includes(c) ? c : "berkala";
}

function normalizeCourseInterval(val?: number): number | undefined {
  if (val === undefined || Number.isNaN(val)) return undefined;
  return Math.min(1440, Math.max(5, Math.round(val)));
}

function normalizeTaskInterval(val?: number): number | undefined {
  if (val === undefined || Number.isNaN(val)) return undefined;
  return Math.min(1440, Math.max(1, Math.round(val)));
}

function normalizeEstimatedMinutes(val: number): number {
  if (Number.isNaN(val)) return 30;
  return Math.min(1440, Math.max(1, Math.round(val)));
}

function normalizeMicroTasks(items: MicroTask[]): MicroTask[] {
  return (items || []).slice(0, 30).map((m, idx) => ({
    id: sanitizeDocId(m.id || `step-${idx}`, "step").slice(0, 64),
    title: clampString(m.title, 200) || "Langkah tugas",
    done: Boolean(m.done),
  }));
}

function normalizeFiredMilestones(keys: string[]): string[] {
  return (keys || [])
    .map((k) => clampString(k, 40))
    .filter(Boolean)
    .slice(-20);
}

function normalizeDeadlineIso(iso: string): string {
  const clean = clampString(iso, 64);
  if (clean.length >= 10) return clean;
  return new Date().toISOString();
}

function buildCourseCreatePayload(uid: string, course: CourseItem): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clampString(course.name, 160) || "Mata Kuliah",
    code: clampString(course.code, 80) || "UMUM",
    lecturer: clampString(course.lecturer, 160) || "Belum diisi",
    lmsUrl: clampString(course.lmsUrl, 500),
    defaultPriority: normalizePriority(course.defaultPriority),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const interval = normalizeCourseInterval(course.customIntervalMinutes);
  if (interval !== undefined) {
    payload.customIntervalMinutes = interval;
  }
  return payload;
}

function buildTaskCreatePayload(uid: string, task: TaskItem): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampString(task.title, 240) || "Tugas Kuliah",
    category: normalizeCategory(task.category),
    priority: normalizePriority(task.priority),
    deadlineIso: normalizeDeadlineIso(task.deadlineIso),
    estimatedMinutes: normalizeEstimatedMinutes(task.estimatedMinutes),
    cadence: normalizeCadence(task.cadence),
    microTasks: normalizeMicroTasks(task.microTasks),
    completed: Boolean(task.completed),
    firedMilestoneKeys: normalizeFiredMilestones(task.firedMilestoneKeys),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const notes = clampString(task.notes, 2000);
  if (notes) payload.notes = notes;

  const courseId = task.courseId ? sanitizeDocId(task.courseId, "course") : "";
  if (courseId) payload.courseId = courseId;

  const lmsUrl = clampString(task.lmsUrl, 500);
  if (lmsUrl) payload.lmsUrl = lmsUrl;

  const customInterval = normalizeTaskInterval(task.customIntervalMinutes);
  if (customInterval !== undefined) payload.customIntervalMinutes = customInterval;

  if (task.completed && task.completedAtIso) {
    payload.completedAtIso = clampString(task.completedAtIso, 64);
  }
  if (task.snoozedUntilIso) {
    payload.snoozedUntilIso = clampString(task.snoozedUntilIso, 64);
  }
  if (typeof task.lastRemindedAtMs === "number" && task.lastRemindedAtMs >= 0) {
    payload.lastRemindedAtMs = task.lastRemindedAtMs;
  }
  const smartTip = clampString(task.smartTip, 1000);
  if (smartTip) payload.smartTip = smartTip;

  return payload;
}

function buildSettingsPayload(
  uid: string,
  settings: ReminderSettings
): Record<string, unknown> {
  return {
    ownerId: uid,
    soundEnabled: Boolean(settings.soundEnabled),
    quietHoursEnabled: Boolean(settings.quietHoursEnabled),
    quietStartHour: Math.min(23, Math.max(0, Math.round(settings.quietStartHour))),
    quietEndHour: Math.min(23, Math.max(0, Math.round(settings.quietEndHour))),
    periodicIntervalCriticalMin: Math.min(
      1440,
      Math.max(1, Math.round(settings.periodicIntervalCriticalMin))
    ),
    periodicIntervalApproachingMin: Math.min(
      1440,
      Math.max(5, Math.round(settings.periodicIntervalApproachingMin))
    ),
    milestonesHours: (settings.milestonesHours || [])
      .map((n) => Number(n))
      .filter((n) => !Number.isNaN(n) && n >= 0)
      .slice(0, 12),
    updatedAt: serverTimestamp(),
  };
}

export function subscribeUserCourses(
  uid: string,
  onData: (courses: CourseItem[]) => void
): Unsubscribe {
  const path = `users/${uid}/courses`;
  const q = query(collection(db, path), where("ownerId", "==", uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CourseItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name ?? ""),
          code: String(d.code ?? ""),
          lecturer: String(d.lecturer ?? ""),
          lmsUrl: String(d.lmsUrl ?? ""),
          defaultPriority: normalizePriority(d.defaultPriority as TaskPriority),
          customIntervalMinutes:
            typeof d.customIntervalMinutes === "number" ? d.customIntervalMinutes : undefined,
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name, "id"));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserTasks(
  uid: string,
  onData: (tasks: TaskItem[]) => void
): Unsubscribe {
  const path = `users/${uid}/tasks`;
  const q = query(collection(db, path), where("ownerId", "==", uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: TaskItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ""),
          notes: typeof d.notes === "string" ? d.notes : undefined,
          category: normalizeCategory(d.category as TaskCategory),
          courseId: typeof d.courseId === "string" ? d.courseId : undefined,
          lmsUrl: typeof d.lmsUrl === "string" ? d.lmsUrl : undefined,
          priority: normalizePriority(d.priority as TaskPriority),
          deadlineIso: String(d.deadlineIso ?? new Date().toISOString()),
          estimatedMinutes:
            typeof d.estimatedMinutes === "number" ? d.estimatedMinutes : 30,
          cadence: normalizeCadence(d.cadence as ReminderCadence),
          customIntervalMinutes:
            typeof d.customIntervalMinutes === "number" ? d.customIntervalMinutes : undefined,
          microTasks: Array.isArray(d.microTasks) ? (d.microTasks as MicroTask[]) : [],
          completed: Boolean(d.completed),
          completedAtIso:
            typeof d.completedAtIso === "string" ? d.completedAtIso : undefined,
          snoozedUntilIso:
            typeof d.snoozedUntilIso === "string" ? d.snoozedUntilIso : undefined,
          lastRemindedAtMs:
            typeof d.lastRemindedAtMs === "number" ? d.lastRemindedAtMs : undefined,
          firedMilestoneKeys: Array.isArray(d.firedMilestoneKeys)
            ? (d.firedMilestoneKeys as string[])
            : [],
          smartTip: typeof d.smartTip === "string" ? d.smartTip : undefined,
        };
      });
      items.sort(
        (a, b) => new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime()
      );
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserSettings(
  uid: string,
  onData: (cloudSettings: Partial<ReminderSettings> | null) => void
): Unsubscribe {
  const path = `users/${uid}/preferences/reminderSettings`;
  const ref = doc(db, "users", uid, "preferences", "reminderSettings");
  return onSnapshot(
    ref,
    (docSnap) => {
      if (!docSnap.exists()) {
        onData(null);
        return;
      }
      const d = docSnap.data();
      onData({
        soundEnabled: typeof d.soundEnabled === "boolean" ? d.soundEnabled : undefined,
        quietHoursEnabled:
          typeof d.quietHoursEnabled === "boolean" ? d.quietHoursEnabled : undefined,
        quietStartHour:
          typeof d.quietStartHour === "number" ? d.quietStartHour : undefined,
        quietEndHour: typeof d.quietEndHour === "number" ? d.quietEndHour : undefined,
        periodicIntervalCriticalMin:
          typeof d.periodicIntervalCriticalMin === "number"
            ? d.periodicIntervalCriticalMin
            : undefined,
        periodicIntervalApproachingMin:
          typeof d.periodicIntervalApproachingMin === "number"
            ? d.periodicIntervalApproachingMin
            : undefined,
        milestonesHours: Array.isArray(d.milestonesHours)
          ? (d.milestonesHours as number[])
          : undefined,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function createCourseCloud(uid: string, course: CourseItem): Promise<void> {
  const courseId = sanitizeDocId(course.id, "course");
  const path = `users/${uid}/courses/${courseId}`;
  try {
    await setDoc(doc(db, "users", uid, "courses", courseId), buildCourseCreatePayload(uid, course));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCourseCloud(uid: string, course: CourseItem): Promise<void> {
  const courseId = sanitizeDocId(course.id, "course");
  const path = `users/${uid}/courses/${courseId}`;
  const interval = normalizeCourseInterval(course.customIntervalMinutes);
  const updates: Record<string, unknown | FieldValue> = {
    name: clampString(course.name, 160) || "Mata Kuliah",
    code: clampString(course.code, 80) || "UMUM",
    lecturer: clampString(course.lecturer, 160) || "Belum diisi",
    lmsUrl: clampString(course.lmsUrl, 500),
    defaultPriority: normalizePriority(course.defaultPriority),
    customIntervalMinutes: interval !== undefined ? interval : deleteField(),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, "users", uid, "courses", courseId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCourseCloud(
  uid: string,
  courseId: string,
  linkedTaskIds: string[]
): Promise<void> {
  const safeCourseId = sanitizeDocId(courseId, "course");
  const path = `users/${uid}/courses/${safeCourseId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, "users", uid, "courses", safeCourseId));
    for (const taskId of linkedTaskIds.slice(0, 400)) {
      const safeTaskId = sanitizeDocId(taskId, "task");
      batch.update(doc(db, "users", uid, "tasks", safeTaskId), {
        courseId: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTaskCloud(uid: string, task: TaskItem): Promise<void> {
  const taskId = sanitizeDocId(task.id, "task");
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await setDoc(doc(db, "users", uid, "tasks", taskId), buildTaskCreatePayload(uid, task));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskCloud(uid: string, task: TaskItem): Promise<void> {
  const taskId = sanitizeDocId(task.id, "task");
  const path = `users/${uid}/tasks/${taskId}`;
  const notes = clampString(task.notes, 2000);
  const courseId = task.courseId ? sanitizeDocId(task.courseId, "course") : "";
  const lmsUrl = clampString(task.lmsUrl, 500);
  const customInterval = normalizeTaskInterval(task.customIntervalMinutes);

  const updates: Record<string, unknown | FieldValue> = {
    title: clampString(task.title, 240) || "Tugas Kuliah",
    notes: notes ? notes : deleteField(),
    category: normalizeCategory(task.category),
    courseId: courseId ? courseId : deleteField(),
    lmsUrl: lmsUrl ? lmsUrl : deleteField(),
    priority: normalizePriority(task.priority),
    deadlineIso: normalizeDeadlineIso(task.deadlineIso),
    estimatedMinutes: normalizeEstimatedMinutes(task.estimatedMinutes),
    cadence: normalizeCadence(task.cadence),
    customIntervalMinutes: customInterval !== undefined ? customInterval : deleteField(),
    microTasks: normalizeMicroTasks(task.microTasks),
    firedMilestoneKeys: normalizeFiredMilestones(task.firedMilestoneKeys),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, "users", uid, "tasks", taskId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTaskCompleteCloud(
  uid: string,
  taskId: string,
  completed: boolean,
  completedAtIso?: string
): Promise<void> {
  const safeId = sanitizeDocId(taskId, "task");
  const path = `users/${uid}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "tasks", safeId), {
      completed,
      completedAtIso: completed && completedAtIso ? clampString(completedAtIso, 64) : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskMicroTasksCloud(
  uid: string,
  taskId: string,
  microTasks: MicroTask[]
): Promise<void> {
  const safeId = sanitizeDocId(taskId, "task");
  const path = `users/${uid}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "tasks", safeId), {
      microTasks: normalizeMicroTasks(microTasks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskReminderStateCloud(
  uid: string,
  taskId: string,
  state: {
    snoozedUntilIso?: string;
    lastRemindedAtMs?: number;
    firedMilestoneKeys?: string[];
  }
): Promise<void> {
  const safeId = sanitizeDocId(taskId, "task");
  const path = `users/${uid}/tasks/${safeId}`;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (state.snoozedUntilIso !== undefined) {
    updates.snoozedUntilIso = clampString(state.snoozedUntilIso, 64);
  }
  if (state.lastRemindedAtMs !== undefined && state.lastRemindedAtMs >= 0) {
    updates.lastRemindedAtMs = state.lastRemindedAtMs;
  }
  if (state.firedMilestoneKeys !== undefined) {
    updates.firedMilestoneKeys = normalizeFiredMilestones(state.firedMilestoneKeys);
  }
  try {
    await updateDoc(doc(db, "users", uid, "tasks", safeId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskSmartTipCloud(
  uid: string,
  taskId: string,
  smartTip: string
): Promise<void> {
  const safeId = sanitizeDocId(taskId, "task");
  const path = `users/${uid}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "tasks", safeId), {
      smartTip: clampString(smartTip, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskCloud(uid: string, taskId: string): Promise<void> {
  const safeId = sanitizeDocId(taskId, "task");
  const path = `users/${uid}/tasks/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "tasks", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchDeleteTasksCloud(uid: string, taskIds: string[]): Promise<void> {
  if (taskIds.length === 0) return;
  for (let i = 0; i < taskIds.length; i += 400) {
    const chunk = taskIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const id of chunk) {
      const safeId = sanitizeDocId(id, "task");
      batch.delete(doc(db, "users", uid, "tasks", safeId));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/tasks`);
    }
  }
}

export async function saveSettingsCloud(
  uid: string,
  settings: ReminderSettings
): Promise<void> {
  const path = `users/${uid}/preferences/reminderSettings`;
  try {
    await setDoc(
      doc(db, "users", uid, "preferences", "reminderSettings"),
      buildSettingsPayload(uid, settings)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchCreateCoursesAndTasksCloud(
  uid: string,
  courses: CourseItem[],
  tasks: TaskItem[],
  settings?: ReminderSettings
): Promise<void> {
  const ops: Array<{
    type: "course" | "task" | "settings";
    id: string;
    payload: Record<string, unknown>;
  }> = [];

  for (const c of courses) {
    const safeId = sanitizeDocId(c.id, "course");
    ops.push({
      type: "course",
      id: safeId,
      payload: buildCourseCreatePayload(uid, { ...c, id: safeId }),
    });
  }
  for (const t of tasks) {
    const safeId = sanitizeDocId(t.id, "task");
    ops.push({
      type: "task",
      id: safeId,
      payload: buildTaskCreatePayload(uid, {
        ...t,
        id: safeId,
        courseId: t.courseId ? sanitizeDocId(t.courseId, "course") : undefined,
      }),
    });
  }
  if (settings) {
    ops.push({
      type: "settings",
      id: "reminderSettings",
      payload: buildSettingsPayload(uid, settings),
    });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const chunk = ops.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === "course") {
        batch.set(doc(db, "users", uid, "courses", op.id), op.payload);
      } else if (op.type === "task") {
        batch.set(doc(db, "users", uid, "tasks", op.id), op.payload);
      } else {
        batch.set(doc(db, "users", uid, "preferences", "reminderSettings"), op.payload);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }
}

export async function replaceCloudWithDemoData(
  uid: string,
  existingCourseIds: string[],
  existingTaskIds: string[],
  demoCourses: CourseItem[],
  demoTasks: TaskItem[]
): Promise<void> {
  // Delete existing docs first in chunks, then write demo docs
  const deleteIds: Array<{ col: "courses" | "tasks"; id: string }> = [
    ...existingCourseIds.map((id) => ({ col: "courses" as const, id: sanitizeDocId(id, "course") })),
    ...existingTaskIds.map((id) => ({ col: "tasks" as const, id: sanitizeDocId(id, "task") })),
  ];

  for (let i = 0; i < deleteIds.length; i += 400) {
    const chunk = deleteIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.delete(doc(db, "users", uid, item.col, item.id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    }
  }

  await batchCreateCoursesAndTasksCloud(uid, demoCourses, demoTasks);
}
