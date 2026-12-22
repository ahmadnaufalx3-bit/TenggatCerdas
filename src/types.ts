export type TaskCategory = "Kuliah" | "Kerja" | "Proyek" | "Pribadi";

export type TaskPriority = "Kritis" | "Tinggi" | "Sedang" | "Rendah";

export type ReminderCadence = "intensif" | "berkala" | "standar";

export type UrgencyStage = "terlewat" | "kritis" | "mendekat" | "aman" | "selesai";

export interface CourseItem {
  id: string;
  name: string;
  code: string;
  lecturer: string;
  lmsUrl: string;
  defaultPriority: TaskPriority;
  customIntervalMinutes?: number;
}

export interface MicroTask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  category: TaskCategory;
  courseId?: string;
  lmsUrl?: string;
  priority: TaskPriority;
  deadlineIso: string;
  estimatedMinutes: number;
  cadence: ReminderCadence;
  customIntervalMinutes?: number;
  microTasks: MicroTask[];
  completed: boolean;
  completedAtIso?: string;
  snoozedUntilIso?: string;
  lastRemindedAtMs?: number;
  firedMilestoneKeys: string[];
  smartTip?: string;
}

export interface ReminderSettings {
  browserNotificationsEnabled: boolean;
  soundEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStartHour: number; // 0-23
  quietEndHour: number; // 0-23
  periodicIntervalCriticalMin: number; // e.g., 15 or 30
  periodicIntervalApproachingMin: number; // e.g., 120
  milestonesHours: number[]; // e.g., [24, 6, 3, 1, 0.5, 0.1667]
}

export interface ReminderNotification {
  id: string;
  taskId: string;
  taskTitle: string;
  category: TaskCategory;
  courseId?: string;
  courseName?: string;
  lmsUrl?: string;
  stage: UrgencyStage;
  milestoneLabel: string;
  message: string;
  actionHint?: string;
  triggeredAtMs: number;
  deadlineIso: string;
  read: boolean;
  acknowledged: boolean;
  snoozedUntilMs?: number;
}

export interface TimeBlockPlan {
  id: string;
  taskId: string;
  taskTitle: string;
  category: TaskCategory;
  startIso: string;
  endIso: string;
  durationMinutes: number;
  focusAdvice: string;
}

export interface ScheduleAuditResult {
  summary: string;
  overloadWarnings: string[];
  timeBlocks: TimeBlockPlan[];
  generatedAtIso: string;
}

export interface ExtractedCourseDraft {
  name: string;
  code: string;
  lecturer: string;
  lmsUrl: string;
  defaultPriority: TaskPriority;
  selected: boolean;
}

export interface ExtractedTaskDraft {
  title: string;
  notes: string;
  category: TaskCategory;
  courseName?: string;
  courseCode?: string;
  lmsUrl?: string;
  priority: TaskPriority;
  deadlineIso: string;
  estimatedMinutes: number;
  cadence: ReminderCadence;
  microTasks: string[];
  selected: boolean;
}

export interface ParsedIcalEvent {
  eventKey: string;
  title: string;
  notes: string;
  courseCode: string;
  deadlineIso: string;
  lmsUrl: string;
}

export type AppView = "ringkasan" | "matkul" | "pengingat" | "ai-ekstrak" | "tugas";
