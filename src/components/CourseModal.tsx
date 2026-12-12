import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { CourseItem, TaskPriority } from "../types";
import { DEFAULT_CELOE_URL, sanitizeLmsUrl } from "../utils/reminderEngine";

interface CourseModalProps {
  isOpen: boolean;
  editingCourse: CourseItem | null;
  onClose: () => void;
  onSave: (courseData: {
    id?: string;
    name: string;
    code: string;
    lecturer: string;
    lmsUrl: string;
    defaultPriority: TaskPriority;
    customIntervalMinutes?: number;
  }) => void;
}

export function CourseModal({
  isOpen,
  editingCourse,
  onClose,
  onSave,
}: CourseModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [lecturer, setLecturer] = useState("");
  const [lmsUrl, setLmsUrl] = useState(DEFAULT_CELOE_URL);
  const [defaultPriority, setDefaultPriority] = useState<TaskPriority>("Tinggi");
  const [customInterval, setCustomInterval] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg("");
    if (editingCourse) {
      setName(editingCourse.name);
      setCode(editingCourse.code);
      setLecturer(editingCourse.lecturer);
      setLmsUrl(editingCourse.lmsUrl);
      setDefaultPriority(editingCourse.defaultPriority);
      setCustomInterval(
        editingCourse.customIntervalMinutes
          ? String(editingCourse.customIntervalMinutes)
          : ""
      );
    } else {
      setName("");
      setCode("");
      setLecturer("");
      setLmsUrl(DEFAULT_CELOE_URL);
      setDefaultPriority("Tinggi");
      setCustomInterval("");
    }
  }, [isOpen, editingCourse]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg("Nama mata kuliah wajib diisi.");
      return;
    }

    const trimmedUrl = lmsUrl.trim();
    const cleanUrl = trimmedUrl ? sanitizeLmsUrl(trimmedUrl) : "";
    if (trimmedUrl && !cleanUrl) {
      setErrorMsg("Format tautan LMS tidak valid. Gunakan URL http:// atau https://.");
      return;
    }

    const parsedInterval = customInterval.trim() ? Number(customInterval) : undefined;
    if (
      parsedInterval !== undefined &&
      (Number.isNaN(parsedInterval) || parsedInterval < 5)
    ) {
      setErrorMsg("Interval pengingat khusus minimal 5 menit.");
      return;
    }

    onSave({
      id: editingCourse?.id,
      name: name.trim(),
      code: code.trim() || "UMUM",
      lecturer: lecturer.trim() || "Belum diisi",
      lmsUrl: cleanUrl || "",
      defaultPriority,
      customIntervalMinutes: parsedInterval,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="course-modal-title" className="text-base font-semibold text-slate-900">
            {editingCourse ? "Edit Mata Kuliah & Pengingat" : "Tambah Mata Kuliah"}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="course-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nama Mata Kuliah
            </label>
            <input
              id="course-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Aplikasi Sistem Digital"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="course-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Kode Kelas
              </label>
              <input
                id="course-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="SS1TK-07-REG-02 [SUZ]"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>

            <div>
              <label htmlFor="course-lecturer" className="block text-xs font-medium text-slate-700 mb-1.5">
                Dosen Pengampu
              </label>
              <input
                id="course-lecturer"
                type="text"
                value={lecturer}
                onChange={(e) => setLecturer(e.target.value)}
                placeholder="Nama dosen"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="course-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tautan Halaman Mata Kuliah LMS
            </label>
            <input
              id="course-url"
              type="url"
              value={lmsUrl}
              onChange={(e) => setLmsUrl(e.target.value)}
              placeholder="https://lms.telkomuniversity.ac.id/course/view.php?id=..."
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Tempel URL langsung halaman mata kuliah di CeLOE agar pop-up notifikasi bisa mengarah
              langsung ke sana.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="course-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                Prioritas Default
              </label>
              <select
                id="course-priority"
                value={defaultPriority}
                onChange={(e) => setDefaultPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value="Kritis">Kritis</option>
                <option value="Tinggi">Tinggi</option>
                <option value="Sedang">Sedang</option>
                <option value="Rendah">Rendah</option>
              </select>
            </div>

            <div>
              <label htmlFor="course-interval" className="block text-xs font-medium text-slate-700 mb-1.5">
                Interval Pengingat Khusus (Menit)
              </label>
              <input
                id="course-interval"
                type="number"
                min={5}
                max={1440}
                value={customInterval}
                onChange={(e) => setCustomInterval(e.target.value)}
                placeholder="Kosongkan untuk aturan global"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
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
              Simpan Mata Kuliah
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
