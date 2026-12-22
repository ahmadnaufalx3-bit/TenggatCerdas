import { useState } from "react";
import {
  BookOpen,
  Clock,
  Edit2,
  ExternalLink,
  ListFilter,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { CourseItem, TaskItem, TaskPriority } from "../types";
import {
  formatCountdown,
  getTaskUrgencyStage,
  sanitizeLmsUrl,
} from "../utils/reminderEngine";
import { StatusText } from "./StatusText";

interface CoursesViewProps {
  courses: CourseItem[];
  tasks: TaskItem[];
  nowMs: number;
  onAddCourse: () => void;
  onEditCourse: (course: CourseItem) => void;
  onDeleteCourse: (courseId: string) => void;
  onSelectCourseTasks: (courseId: string) => void;
  onOpenAiExtractor: () => void;
  onLoadCeloeDemo: () => void;
  isCloudSynced?: boolean;
}

type PriorityFilter = "Semua" | TaskPriority;

export function CoursesView({
  courses,
  tasks,
  nowMs,
  onAddCourse,
  onEditCourse,
  onDeleteCourse,
  onSelectCourseTasks,
  onOpenAiExtractor,
  onLoadCeloeDemo,
  isCloudSynced = false,
}: CoursesViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("Semua");

  const filteredCourses = courses.filter((course) => {
    if (priorityFilter !== "Semua" && course.defaultPriority !== priorityFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        course.name.toLowerCase().includes(q) ||
        course.code.toLowerCase().includes(q) ||
        course.lecturer.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCourseTasksCount = tasks.filter(
    (t) => !t.completed && t.courseId
  ).length;
  const customIntervalCount = courses.filter(
    (c) => c.customIntervalMinutes && c.customIntervalMinutes > 0
  ).length;

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Mata Kuliah</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {courses.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isCloudSynced
              ? "Tersinkronisasi real-time antar perangkat"
              : "Tersimpan pribadi di perangkat ini"}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Tugas Tertaut Matkul</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {activeCourseTasksCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Aktif dalam antrean pengingat</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pengingat Khusus Matkul</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {customIntervalCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Menggunakan interval berkala khusus</p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari matkul, kode, atau dosen..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(["Semua", "Kritis", "Tinggi", "Sedang", "Rendah"] as PriorityFilter[]).map(
              (prio) => (
                <button
                  key={prio}
                  type="button"
                  onClick={() => setPriorityFilter(prio)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    priorityFilter === prio
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {prio}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAiExtractor}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Impor PDF / Screenshot LMS</span>
          </button>
          <button
            type="button"
            onClick={onAddCourse}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Matkul</span>
          </button>
        </div>
      </div>

      {/* Course Cards Grid */}
      {filteredCourses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-800">
            {courses.length === 0
              ? "Belum ada mata kuliah yang tersimpan"
              : "Tidak ada mata kuliah yang cocok dengan filter"}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Unggah file PDF atau screenshot halaman dashboard CeLOE untuk mengekstrak semua mata
            kuliah secara otomatis, atau muat contoh 9 mata kuliah.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAiExtractor}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors"
            >
              Impor PDF / Screenshot LMS
            </button>
            <button
              type="button"
              onClick={onLoadCeloeDemo}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Muat 9 Matkul Contoh CeLOE
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredCourses.map((course) => {
            const courseTasks = tasks
              .filter((t) => t.courseId === course.id && !t.completed)
              .sort(
                (a, b) =>
                  new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime()
              );
            const nearestTask = courseTasks[0];
            const nearestStage = nearestTask
              ? getTaskUrgencyStage(nearestTask, nowMs)
              : null;
            const safeUrl = sanitizeLmsUrl(course.lmsUrl);

            return (
              <article
                key={course.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-slate-700">{course.code}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          course.defaultPriority === "Kritis"
                            ? "text-red-600 font-medium"
                            : course.defaultPriority === "Tinggi"
                            ? "text-amber-700 font-medium"
                            : "text-slate-600"
                        }
                      >
                        Prioritas {course.defaultPriority}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditCourse(course)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                        aria-label={`Edit ${course.name}`}
                        title="Edit mata kuliah & URL LMS"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(course.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        aria-label={`Hapus ${course.name}`}
                        title="Hapus mata kuliah"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                      {course.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">Dosen: {course.lecturer}</p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Pengingat</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {course.customIntervalMinutes
                          ? `Khusus tiap ${course.customIntervalMinutes}m`
                          : "Otomatis global"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-600">
                      <span>Tugas aktif</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {courseTasks.length} tugas
                      </span>
                    </div>

                    {nearestTask && nearestStage ? (
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <StatusText stage={nearestStage} compact />
                        <span className="font-mono tabular-nums text-slate-800 truncate">
                          {formatCountdown(nearestTask.deadlineIso, nowMs)}
                        </span>
                      </div>
                    ) : (
                      <p className="pt-1 text-slate-400">Belum ada deadline aktif</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectCourseTasks(course.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ListFilter className="w-3.5 h-3.5" />
                    <span>Lihat Tugas</span>
                  </button>

                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Buka LMS</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onEditCourse(course)}
                      className="text-xs font-medium text-slate-500 hover:text-indigo-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      + Atur Tautan LMS
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
