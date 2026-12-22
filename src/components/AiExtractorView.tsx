import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  ExternalLink,
  FileImage,
  FileText,
  Link2,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { ExtractedCourseDraft, ExtractedTaskDraft } from "../types";
import { SAMPLE_MESSY_CHAT_DUMP } from "../utils/demoData";
import { formatShortDateTime, sanitizeLmsUrl } from "../utils/reminderEngine";

interface AiExtractorViewProps {
  referenceNowMs: number;
  icalUrl: string;
  icalAutoSync: boolean;
  isSyncingIcal: boolean;
  lastIcalSyncIso: string | null;
  icalStatusMessage: string | null;
  icalError: string | null;
  icalBlockedByFirewall?: boolean;
  onSyncIcalUrl: (url: string, autoSync: boolean) => Promise<void>;
  onSyncIcalFile: (icsContent: string) => Promise<void>;
  onToggleIcalAutoSync: (enabled: boolean) => void;
  onClearIcalUrl: () => void;
  onImportExtracted: (
    courses: ExtractedCourseDraft[],
    tasks: ExtractedTaskDraft[]
  ) => void;
}

export function AiExtractorView({
  referenceNowMs,
  icalUrl,
  icalAutoSync,
  isSyncingIcal,
  lastIcalSyncIso,
  icalStatusMessage,
  icalError,
  icalBlockedByFirewall = false,
  onSyncIcalUrl,
  onSyncIcalFile,
  onToggleIcalAutoSync,
  onClearIcalUrl,
  onImportExtracted,
}: AiExtractorViewProps) {
  const [calendarUrlInput, setCalendarUrlInput] = useState(icalUrl);

  const [inputText, setInputText] = useState("");
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [attachmentSizeKb, setAttachmentSizeKb] = useState<number>(0);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [fileMimeType, setFileMimeType] = useState<string | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [summary, setSummary] = useState<string>("");
  const [overloadWarning, setOverloadWarning] = useState<string>("");
  const [courseDrafts, setCourseDrafts] = useState<ExtractedCourseDraft[]>([]);
  const [taskDrafts, setTaskDrafts] = useState<ExtractedTaskDraft[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const icsFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCalendarUrlInput(icalUrl);
  }, [icalUrl]);

  const handleIcsFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (content) {
        void onSyncIcalFile(content);
      }
    };
    reader.readAsText(file);
    if (icsFileInputRef.current) {
      icsFileInputRef.current.value = "";
    }
  };

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const isImage = file.type.startsWith("image/");

    if (!isPdf && !isImage) {
      setErrorMsg("Format didukung hanya file PDF atau gambar (PNG, JPG, WEBP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("Ukuran file maksimal 15 MB.");
      return;
    }

    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const parts = result.split(",");
      if (parts.length === 2) {
        setFileBase64(parts[1]);
        setFileMimeType(isPdf ? "application/pdf" : file.type);
        setAttachmentName(file.name);
        setAttachmentSizeKb(Math.max(1, Math.round(file.size / 1024)));
        setAttachmentPreviewUrl(isImage ? result : null);
      }
    };
    reader.readAsDataURL(file);
  };

  const clearAttachment = () => {
    setAttachmentPreviewUrl(null);
    setAttachmentName(null);
    setAttachmentSizeKb(0);
    setFileBase64(null);
    setFileMimeType(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleExtract = async () => {
    if (!inputText.trim() && !fileBase64) {
      setErrorMsg("Isi teks catatan/chat atau unggah file PDF/screenshot LMS terlebih dahulu.");
      return;
    }
    setErrorMsg(null);
    setIsExtracting(true);

    try {
      const res = await fetch("/api/ai/extract-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: inputText,
          fileBase64,
          fileMimeType,
          referenceIso: new Date(referenceNowMs).toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal mengekstrak data dari AI.");
      }

      setSummary(data.summary || "");
      setOverloadWarning(data.overloadWarning || "");

      const extractedCourses: ExtractedCourseDraft[] = Array.isArray(data.courses)
        ? data.courses.map((c: Omit<ExtractedCourseDraft, "selected">) => ({
            ...c,
            selected: true,
          }))
        : [];
      const extractedTasks: ExtractedTaskDraft[] = Array.isArray(data.tasks)
        ? data.tasks.map((t: Omit<ExtractedTaskDraft, "selected">) => ({
            ...t,
            selected: true,
          }))
        : [];

      setCourseDrafts(extractedCourses);
      setTaskDrafts(extractedTasks);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghubungi server AI.");
    } finally {
      setIsExtracting(false);
    }
  };

  const selectedCoursesCount = courseDrafts.filter((c) => c.selected).length;
  const selectedTasksCount = taskDrafts.filter((t) => t.selected).length;
  const hasAnyResults = courseDrafts.length > 0 || taskDrafts.length > 0;

  const handleImport = () => {
    const chosenCourses = courseDrafts.filter((c) => c.selected);
    const chosenTasks = taskDrafts.filter((t) => t.selected);
    if (chosenCourses.length === 0 && chosenTasks.length === 0) return;

    onImportExtracted(chosenCourses, chosenTasks);
    setCourseDrafts([]);
    setTaskDrafts([]);
    setSummary("");
    setOverloadWarning("");
    setInputText("");
    clearAttachment();
  };

  return (
    <div className="space-y-6">
      {/* Live LMS Calendar (.ics) Auto-Sync Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sinkronisasi Otomatis Kalender CeLOE (.ics)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
              Tempel URL Export Calendar dari CeLOE agar tugas dan kuis baru otomatis masuk ke
              jadwal tanpa perlu unggah PDF atau screenshot lagi.
            </p>
          </div>
          {icalUrl && (
            <button
              type="button"
              onClick={onClearIcalUrl}
              className="text-xs font-medium text-red-600 hover:underline whitespace-nowrap shrink-0 self-start"
            >
              Putuskan URL Kalender
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!calendarUrlInput.trim()) return;
            void onSyncIcalUrl(calendarUrlInput.trim(), icalAutoSync);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1 min-w-0">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={calendarUrlInput}
              onChange={(e) => setCalendarUrlInput(e.target.value)}
              placeholder="https://lms.telkomuniversity.ac.id/calendar/export_execute.php?..."
              className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>

          <button
            type="submit"
            disabled={isSyncingIcal || !calendarUrlInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingIcal ? "animate-spin" : ""}`} />
            <span>{isSyncingIcal ? "Menyinkronkan..." : "Simpan & Sinkronkan"}</span>
          </button>

          <input
            ref={icsFileInputRef}
            type="file"
            accept=".ics,text/calendar"
            onChange={(e) => handleIcsFileUpload(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            disabled={isSyncingIcal}
            onClick={() => icsFileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Unggah File .ics</span>
          </button>
        </form>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs text-slate-500">
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={icalAutoSync}
              onChange={(e) => onToggleIcalAutoSync(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <span>Sinkron otomatis saat aplikasi dibuka &amp; tiap 30 menit</span>
          </label>

          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[11px]">
            {lastIcalSyncIso && (
              <span className="inline-flex items-center gap-1 text-slate-600">
                <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                <span>Terakhir sinkron: {formatShortDateTime(lastIcalSyncIso)}</span>
              </span>
            )}
            {lastIcalSyncIso && icalStatusMessage && <span aria-hidden="true">·</span>}
            {icalStatusMessage && <span className="text-emerald-700 font-sans font-medium">{icalStatusMessage}</span>}
          </div>
        </div>

        {icalError && (
          <div className="px-4 py-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg space-y-2.5">
            <p>{icalError}</p>
            {(icalBlockedByFirewall || sanitizeLmsUrl(calendarUrlInput)) && (
              <div className="flex flex-wrap items-center gap-2">
                {sanitizeLmsUrl(calendarUrlInput) && (
                  <a
                    href={sanitizeLmsUrl(calendarUrlInput)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>1. Unduh .ics lewat Browser</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={isSyncingIcal}
                  onClick={() => icsFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>2. Unggah File .ics</span>
                </button>
              </div>
            )}
          </div>
        )}

        <p className="text-[11px] text-slate-500">
          Tips CeLOE: Buka menu Calendar -&gt; Export calendar -&gt; pilih{" "}
          <span className="font-medium text-slate-700">All events</span> dan{" "}
          <span className="font-medium text-slate-700">Recent and next 60 days</span> lalu klik{" "}
          <span className="font-medium text-slate-700">Get calendar URL</span>.
        </p>
      </section>

      {/* AI Document & Chat Extractor Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Input Column */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ekstrak Mata Kuliah &amp; Tugas dari PDF / Screenshot AI
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unggah file PDF atau screenshot dashboard LMS CeLOE, atau tempel chat tugas yang
              berantakan. AI mengekstrak mata kuliah beserta seluruh tenggatnya sekaligus.
            </p>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              File PDF atau Screenshot Halaman LMS
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf,image/*"
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
              className="hidden"
            />

            {!fileBase64 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2 py-6 px-4 border border-dashed border-slate-300 rounded-lg text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors"
              >
                <Upload className="w-5 h-5 text-slate-400" />
                <span className="text-xs font-medium">
                  Unggah PDF Dashboard LMS atau Screenshot Jadwal
                </span>
                <span className="text-[11px] text-slate-400">
                  Mendukung PDF, PNG, JPG, WEBP maks. 15 MB
                </span>
              </button>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                {attachmentPreviewUrl ? (
                  <img
                    src={attachmentPreviewUrl}
                    alt="Pratinjau screenshot jadwal"
                    className="w-full max-h-48 object-contain bg-slate-50"
                  />
                ) : (
                  <div className="p-4 bg-slate-50 flex items-center gap-3">
                    <FileText className="w-6 h-6 text-indigo-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">
                        {attachmentName}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Dokumen PDF · {attachmentSizeKb} KB siap diekstrak
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between px-3 py-2 bg-white border-t border-slate-200 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 truncate">
                    {attachmentPreviewUrl ? (
                      <FileImage className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{attachmentName}</span>
                  </span>
                  <button
                    type="button"
                    onClick={clearAttachment}
                    className="inline-flex items-center gap-1 text-red-600 hover:underline shrink-0 ml-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="ai-brain-dump" className="text-xs font-medium text-slate-700">
                Catatan Tambahan / Chat Tugas (Opsional)
              </label>
              <button
                type="button"
                onClick={() => setInputText(SAMPLE_MESSY_CHAT_DUMP)}
                className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap shrink-0"
              >
                Isi Contoh Chat Menumpuk
              </button>
            </div>
            <textarea
              id="ai-brain-dump"
              rows={5}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Tempel info tugas dari grup kelas atau tambahkan catatan khusus di sini..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 resize-y"
            />
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={isExtracting}
            onClick={handleExtract}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {isExtracting
                ? "Membaca Dokumen & Mengekstrak..."
                : "Ekstrak Mata Kuliah & Tugas"}
            </span>
          </button>
        </section>

        {/* Right Preview Column */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Hasil Ekstraksi AI
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih mata kuliah dan tugas yang ingin ditambahkan ke jadwal pribadi Anda.
              </p>
            </div>
            {hasAnyResults && (
              <button
                type="button"
                disabled={selectedCoursesCount === 0 && selectedTasksCount === 0}
                onClick={handleImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  Simpan{" "}
                  {selectedCoursesCount > 0 ? `${selectedCoursesCount} Matkul` : ""}
                  {selectedCoursesCount > 0 && selectedTasksCount > 0 ? " & " : ""}
                  {selectedTasksCount > 0 ? `${selectedTasksCount} Tugas` : ""}
                </span>
              </button>
            )}
          </div>

          <div className="p-6">
            {isExtracting ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : !hasAnyResults ? (
              <div className="py-12 text-center">
                <Sparkles className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-slate-800">Belum ada hasil ekstraksi</p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                  Unggah PDF halaman CeLOE (seperti hasil Print/Save PDF Dashboard) atau tempel chat
                  tugas, lalu klik &ldquo;Ekstrak Mata Kuliah &amp; Tugas&rdquo;.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {summary && <p className="text-xs text-slate-700 leading-relaxed">{summary}</p>}

                {overloadWarning && (
                  <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2 text-xs text-amber-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{overloadWarning}</span>
                  </div>
                )}

                {/* Extracted Courses Section */}
                {courseDrafts.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-indigo-700" />
                        <span>Mata Kuliah Ditemukan ({courseDrafts.length})</span>
                      </h3>
                    </div>

                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                      {courseDrafts.map((course, idx) => (
                        <div key={idx} className="p-3.5 flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={course.selected}
                            onChange={() =>
                              setCourseDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: !item.selected } : item
                                )
                              )
                            }
                            className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono text-slate-700">{course.code}</span>
                              <span aria-hidden="true">·</span>
                              <span>Prioritas {course.defaultPriority}</span>
                            </div>
                            <p className="mt-0.5 text-sm font-medium text-slate-900">{course.name}</p>
                            <p className="text-xs text-slate-500">
                              Dosen: {course.lecturer || "Belum tercantum"}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Extracted Tasks Section */}
                {taskDrafts.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Tugas &amp; Deadline Ditemukan ({taskDrafts.length})
                    </h3>

                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                      {taskDrafts.map((draft, idx) => (
                        <div key={idx} className="p-4 flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={draft.selected}
                            onChange={() =>
                              setTaskDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: !item.selected } : item
                                )
                              )
                            }
                            className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-medium text-slate-700">
                                {draft.courseName || draft.category}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Prioritas {draft.priority}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Est. {draft.estimatedMinutes} mnt
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Pengingat {draft.cadence}</span>
                            </div>

                            <h4 className="mt-1 text-sm font-medium text-slate-900">{draft.title}</h4>
                            <p className="mt-0.5 text-xs font-mono tabular-nums text-indigo-700">
                              Deadline: {formatShortDateTime(draft.deadlineIso)}
                            </p>
                            {draft.notes && <p className="mt-1 text-xs text-slate-600">{draft.notes}</p>}

                            {draft.microTasks.length > 0 && (
                              <ul className="mt-2 space-y-1 text-xs text-slate-600 list-disc pl-4">
                                {draft.microTasks.map((step, sIdx) => (
                                  <li key={sIdx}>{step}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
