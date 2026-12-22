import { useState } from "react";
import {
  BellRing,
  Check,
  Edit2,
  ExternalLink,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import type { CourseItem, ReminderSettings, TaskItem, UrgencyStage } from "../types";
import {
  findTaskCourse,
  formatCountdown,
  formatShortDateTime,
  getEffectiveIntervalMinutes,
  getTaskUrgencyStage,
  resolveTaskLmsUrl,
} from "../utils/reminderEngine";
import { cadenceLabel, StatusText } from "./StatusText";

interface TasksListViewProps {
  tasks: TaskItem[];
  courses: CourseItem[];
  selectedCourseFilter: string;
  settings: ReminderSettings;
  nowMs: number;
  onChangeCourseFilter: (courseId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
  onTestReminder: (taskId: string) => void;
  onAddTask: () => void;
  onLoadDemo: () => void;
  hasDemoTasks?: boolean;
  onClearDemoTasks?: () => void;
}

type FilterTab = "semua" | UrgencyStage;

export function TasksListView({
  tasks,
  courses,
  selectedCourseFilter,
  settings,
  nowMs,
  onChangeCourseFilter,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onTestReminder,
  onAddTask,
  onLoadDemo,
  hasDemoTasks = false,
  onClearDemoTasks,
}: TasksListViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("semua");

  const filteredTasks = tasks
    .filter((task) => {
      const stage = getTaskUrgencyStage(task, nowMs);
      if (filterTab !== "semua" && stage !== filterTab) return false;
      if (selectedCourseFilter !== "semua") {
        if (selectedCourseFilter === "tanpa-matkul") {
          if (task.courseId) return false;
        } else if (task.courseId !== selectedCourseFilter) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const course = findTaskCourse(task, courses);
        return (
          task.title.toLowerCase().includes(q) ||
          task.category.toLowerCase().includes(q) ||
          (course?.name.toLowerCase().includes(q) ?? false) ||
          (course?.code.toLowerCase().includes(q) ?? false) ||
          (task.notes ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime();
    });

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-6 border-b border-slate-200 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: "semua", label: "Semua" },
                { id: "kritis", label: "Kritis" },
                { id: "mendekat", label: "Mendekat" },
                { id: "aman", label: "Aman" },
                { id: "terlewat", label: "Terlewat" },
                { id: "selesai", label: "Selesai" },
              ] as Array<{ id: FilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterTab === tab.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter tugas berdasarkan mata kuliah"
              value={selectedCourseFilter}
              onChange={(e) => onChangeCourseFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700 max-w-[220px]"
            >
              <option value="semua">Semua Mata Kuliah</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="tanpa-matkul">Tanpa Mata Kuliah</option>
            </select>

            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari tugas atau matkul..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>

            {hasDemoTasks && onClearDemoTasks && (
              <button
                type="button"
                onClick={onClearDemoTasks}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Contoh</span>
              </button>
            )}

            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Contoh CeLOE</span>
            </button>
          </div>
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-slate-800">
            Tidak ada tugas yang cocok dengan filter ini
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ubah pilihan mata kuliah, kata kunci pencarian, atau tambah tugas baru.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {selectedCourseFilter !== "semua" && (
              <button
                type="button"
                onClick={() => onChangeCourseFilter("semua")}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Tampilkan Semua Matkul
              </button>
            )}
            <button
              type="button"
              onClick={onAddTask}
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors"
            >
              Tambah Tugas Baru
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 px-6">Tugas &amp; Mata Kuliah</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Tenggat</th>
                <th className="py-3 px-4 text-right">Hitung Mundur</th>
                <th className="py-3 px-4 text-right">Pengingat</th>
                <th className="py-3 px-6 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTasks.map((task) => {
                const course = findTaskCourse(task, courses);
                const lmsUrl = resolveTaskLmsUrl(task, courses);
                const stage = getTaskUrgencyStage(task, nowMs);
                const intervalMin = getEffectiveIntervalMinutes(
                  task,
                  stage,
                  settings,
                  nowMs,
                  course
                );

                return (
                  <tr key={task.id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-6 max-w-sm">
                      <p
                        className={`font-medium truncate ${
                          task.completed ? "line-through text-slate-400" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {course ? `${course.name} · ` : `${task.category} · `}
                        Prioritas {task.priority} · Est. {task.estimatedMinutes} mnt
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText stage={stage} compact />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDateTime(task.deadlineIso)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                      {task.completed ? "—" : formatCountdown(task.deadlineIso, nowMs)}
                    </td>
                    <td className="py-3.5 px-4 text-right text-xs text-slate-600 whitespace-nowrap">
                      {task.completed ? (
                        "—"
                      ) : (
                        <span>
                          {cadenceLabel(task.cadence)} ·{" "}
                          <span className="font-mono tabular-nums">{intervalMin}m</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center gap-1">
                        {lmsUrl && (
                          <a
                            href={lmsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka halaman LMS terkait"
                            className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                            aria-label={`Buka LMS untuk ${task.title}`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        {!task.completed && (
                          <button
                            type="button"
                            onClick={() => onTestReminder(task.id)}
                            title="Picu pengingat sekarang"
                            className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                            aria-label={`Tes pengingat ${task.title}`}
                          >
                            <BellRing className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          title="Edit tugas"
                          className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                          aria-label={`Edit ${task.title}`}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleComplete(task.id)}
                          title={task.completed ? "Aktifkan kembali" : "Tandai selesai"}
                          className={`p-1.5 rounded-lg transition-colors ${
                            task.completed
                              ? "text-emerald-600 bg-emerald-50 hover:bg-emerald-100"
                              : "text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                          }`}
                          aria-label={`Ubah status selesai ${task.title}`}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          title="Hapus tugas"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          aria-label={`Hapus ${task.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
