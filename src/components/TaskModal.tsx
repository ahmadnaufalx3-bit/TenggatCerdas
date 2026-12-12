import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type {
  CourseItem,
  MicroTask,
  ReminderCadence,
  TaskCategory,
  TaskItem,
  TaskPriority,
} from "../types";
import { sanitizeLmsUrl } from "../utils/reminderEngine";

interface TaskModalProps {
  isOpen: boolean;
  editingTask: TaskItem | null;
  courses: CourseItem[];
  referenceNowMs: number;
  onClose: () => void;
  onSave: (taskData: {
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
  }) => void;
}

function toLocalDateTimeInputValue(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function TaskModal({
  isOpen,
  editingTask,
  courses,
  referenceNowMs,
  onClose,
  onSave,
}: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState<TaskCategory>("Kuliah");
  const [courseId, setCourseId] = useState<string>("");
  const [lmsUrl, setLmsUrl] = useState<string>("");
  const [priority, setPriority] = useState<TaskPriority>("Tinggi");
  const [deadlineLocal, setDeadlineLocal] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [cadence, setCadence] = useState<ReminderCadence>("berkala");
  const [customInterval, setCustomInterval] = useState<string>("");
  const [microTasks, setMicroTasks] = useState<MicroTask[]>([]);
  const [newStepText, setNewStepText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const referenceNowRef = useRef(referenceNowMs);
  referenceNowRef.current = referenceNowMs;

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg("");
    if (editingTask) {
      setTitle(editingTask.title);
      setNotes(editingTask.notes ?? "");
      setCategory(editingTask.category);
      setCourseId(editingTask.courseId ?? "");
      setLmsUrl(editingTask.lmsUrl ?? "");
      setPriority(editingTask.priority);
      setDeadlineLocal(toLocalDateTimeInputValue(editingTask.deadlineIso));
      setEstimatedMinutes(editingTask.estimatedMinutes);
      setCadence(editingTask.cadence);
      setCustomInterval(
        editingTask.customIntervalMinutes ? String(editingTask.customIntervalMinutes) : ""
      );
      setMicroTasks(editingTask.microTasks);
    } else {
      const defaultDeadline = new Date(
        referenceNowRef.current + 3 * 3600_000
      ).toISOString();
      setTitle("");
      setNotes("");
      setCategory("Kuliah");
      setCourseId("");
      setLmsUrl("");
      setPriority("Tinggi");
      setDeadlineLocal(toLocalDateTimeInputValue(defaultDeadline));
      setEstimatedMinutes(45);
      setCadence("berkala");
      setCustomInterval("");
      setMicroTasks([]);
    }
    setNewStepText("");
  }, [isOpen, editingTask]);

  if (!isOpen) return null;

  const handleCourseSelect = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    if (nextCourseId) {
      const found = courses.find((c) => c.id === nextCourseId);
      if (found) {
        setCategory("Kuliah");
        if (!editingTask) {
          setPriority(found.defaultPriority);
        }
      }
    }
  };

  const handleAddStep = () => {
    const clean = newStepText.trim();
    if (!clean) return;
    setMicroTasks((prev) => [
      ...prev,
      { id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, done: false },
    ]);
    setNewStepText("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Judul tugas wajib diisi.");
      return;
    }
    if (!deadlineLocal) {
      setErrorMsg("Waktu deadline wajib dipilih.");
      return;
    }
    const parsedDeadline = new Date(deadlineLocal);
    if (Number.isNaN(parsedDeadline.getTime())) {
      setErrorMsg("Format waktu deadline tidak valid.");
      return;
    }
    const parsedCustom = customInterval.trim() ? Number(customInterval) : undefined;
    if (parsedCustom !== undefined && (Number.isNaN(parsedCustom) || parsedCustom < 1)) {
      setErrorMsg("Interval pengingat kustom harus minimal 1 menit.");
      return;
    }

    const trimmedLmsUrl = lmsUrl.trim();
    const cleanLmsUrl = trimmedLmsUrl ? sanitizeLmsUrl(trimmedLmsUrl) : undefined;
    if (trimmedLmsUrl && !cleanLmsUrl) {
      setErrorMsg("Tautan tugas LMS tidak valid. Gunakan format https://...");
      return;
    }

    onSave({
      id: editingTask?.id,
      title: title.trim(),
      notes: notes.trim(),
      category,
      courseId: courseId || undefined,
      lmsUrl: cleanLmsUrl,
      priority,
      deadlineIso: parsedDeadline.toISOString(),
      estimatedMinutes: Math.max(5, Number(estimatedMinutes) || 30),
      cadence,
      customIntervalMinutes: parsedCustom,
      microTasks,
    });
    onClose();
  };

  const selectedCourse = courses.find((c) => c.id === courseId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="task-modal-title" className="text-base font-semibold text-slate-900">
            {editingTask ? "Edit Tugas & Aturan Pengingat" : "Tambah Tugas Baru"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Judul Tugas
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Desain dan Pembuatan Jam Digital"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-course" className="block text-xs font-medium text-slate-700 mb-1.5">
                Mata Kuliah Terkait (Opsional)
              </label>
              <select
                id="task-course"
                value={courseId}
                onChange={(e) => handleCourseSelect(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value="">Tidak ditautkan ke matkul</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-lms-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tautan Tugas LMS Spesifik (Opsional)
              </label>
              <input
                id="task-lms-url"
                type="url"
                value={lmsUrl}
                onChange={(e) => setLmsUrl(e.target.value)}
                placeholder={
                  selectedCourse?.lmsUrl || "https://lms.telkomuniversity.ac.id/mod/assign/..."
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-deadline" className="block text-xs font-medium text-slate-700 mb-1.5">
                Batas Waktu (Deadline)
              </label>
              <input
                id="task-deadline"
                type="datetime-local"
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>

            <div>
              <label htmlFor="task-estimate" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estimasi Kerja (Menit)
              </label>
              <input
                id="task-estimate"
                type="number"
                min={5}
                max={600}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="task-category" className="block text-xs font-medium text-slate-700 mb-1.5">
                Kategori
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value="Kuliah">Kuliah</option>
                <option value="Kerja">Kerja</option>
                <option value="Proyek">Proyek</option>
                <option value="Pribadi">Pribadi</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                Prioritas
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value="Kritis">Kritis</option>
                <option value="Tinggi">Tinggi</option>
                <option value="Sedang">Sedang</option>
                <option value="Rendah">Rendah</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-cadence" className="block text-xs font-medium text-slate-700 mb-1.5">
                Pola Pengingat
              </label>
              <select
                id="task-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as ReminderCadence)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value="intensif">Intensif (Eskalasi Cepat)</option>
                <option value="berkala">Berkala (Seimbang)</option>
                <option value="standar">Standar (Harian)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-custom-interval" className="block text-xs font-medium text-slate-700 mb-1.5">
                Interval Kustom Tugas (Menit)
              </label>
              <input
                id="task-custom-interval"
                type="number"
                min={1}
                max={1440}
                value={customInterval}
                onChange={(e) => setCustomInterval(e.target.value)}
                placeholder={
                  selectedCourse?.customIntervalMinutes
                    ? `Ikuti matkul (${selectedCourse.customIntervalMinutes}m)`
                    : "Kosongkan untuk otomatis"
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>

            <div>
              <label htmlFor="task-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Catatan Singkat
              </label>
              <input
                id="task-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Syarat format file, nama kelompok, dll."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Langkah Kecil (Micro-Tasks)
            </label>
            <div className="flex gap-2 mb-2.5">
              <input
                type="text"
                value={newStepText}
                onChange={(e) => setNewStepText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddStep();
                  }
                }}
                placeholder="Tambah langkah pengerjaan..."
                className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
              <button
                type="button"
                onClick={handleAddStep}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {microTasks.length > 0 && (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {microTasks.map((step) => (
                  <li key={step.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className={step.done ? "line-through text-slate-400" : "text-slate-700"}>
                      {step.title}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMicroTasks((prev) => prev.filter((item) => item.id !== step.id))
                      }
                      className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                      aria-label="Hapus langkah"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
            >
              Simpan Tugas
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
