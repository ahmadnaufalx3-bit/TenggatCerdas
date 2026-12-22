import { useState } from "react";
import {
  Bell,
  BellOff,
  Check,
  Clock,
  ExternalLink,
  FastForward,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  CourseItem,
  ReminderNotification,
  ReminderSettings,
  TaskItem,
} from "../types";
import {
  findTaskCourse,
  formatCountdown,
  formatTimeOnly,
  getEffectiveIntervalMinutes,
  getNextReminderTimeMs,
  getTaskUrgencyStage,
  isWithinQuietHours,
  sanitizeLmsUrl,
} from "../utils/reminderEngine";
import { StatusText } from "./StatusText";

interface ReminderCenterViewProps {
  tasks: TaskItem[];
  courses: CourseItem[];
  settings: ReminderSettings;
  notifications: ReminderNotification[];
  nowMs: number;
  simSpeedMultiplier: number;
  timeOffsetMs: number;
  notificationPermission: NotificationPermission | "unsupported" | "restricted";
  onChangeSimSpeed: (speed: number) => void;
  onJumpTimeMinutes: (minutes: number) => void;
  onResetSimTime: () => void;
  onUpdateSettings: (partial: Partial<ReminderSettings>) => void;
  onRequestBrowserPermission: () => void;
  onTestSound: () => void;
  onTestTaskReminder: (taskId: string) => void;
  onSnoozeNotification: (notifId: string, taskId: string, minutes: number) => void;
  onAcknowledgeNotification: (notifId: string) => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
  onCompleteTask: (taskId: string) => void;
}

export function ReminderCenterView({
  tasks,
  courses,
  settings,
  notifications,
  nowMs,
  simSpeedMultiplier,
  timeOffsetMs,
  notificationPermission,
  onChangeSimSpeed,
  onJumpTimeMinutes,
  onResetSimTime,
  onUpdateSettings,
  onRequestBrowserPermission,
  onTestSound,
  onTestTaskReminder,
  onSnoozeNotification,
  onAcknowledgeNotification,
  onMarkAllRead,
  onClearNotifications,
  onCompleteTask,
}: ReminderCenterViewProps) {
  const [notifCourseFilter, setNotifCourseFilter] = useState<string>("semua");

  const activeTasks = tasks
    .filter((t) => !t.completed)
    .sort(
      (a, b) => new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime()
    );

  const filteredNotifications =
    notifCourseFilter === "semua"
      ? notifications
      : notifications.filter((n) => n.courseId === notifCourseFilter);

  const quietActive = isWithinQuietHours(nowMs, settings);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      {/* Time Simulation & Live Testing Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Simulasi &amp; Kontrol Waktu Pengingat
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Uji pemicu notifikasi berkala secara instan dengan mempercepat waktu atau loncat
              mendekati deadline.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-mono tabular-nums text-slate-800 whitespace-nowrap shrink-0">
              {new Date(nowMs).toLocaleString("id-ID", {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </div>

            {timeOffsetMs !== 0 || simSpeedMultiplier !== 1 ? (
              <button
                type="button"
                onClick={onResetSimTime}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Waktu Asli</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 mr-1">Kecepatan:</span>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { label: "Normal (1x)", value: 1 },
                { label: "60x (1m/dtk)", value: 60 },
                { label: "900x (15m/dtk)", value: 900 },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeSimSpeed(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    simSpeedMultiplier === opt.value
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 mr-1">Loncat Maju:</span>
            {[
              { label: "+15 Menit", min: 15 },
              { label: "+45 Menit", min: 45 },
              { label: "+2 Jam", min: 120 },
            ].map((jump) => (
              <button
                key={jump.min}
                type="button"
                onClick={() => onJumpTimeMinutes(jump.min)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{jump.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Settings + Live Notification Inbox */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Escalation & Channel Configuration */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          <div className="px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Aturan Pengingat Berkala
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur interval eskalasi global (aturan khusus mata kuliah akan diprioritaskan).
            </p>
          </div>

          {/* Browser Notification */}
          <div className="px-6 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">Notifikasi Desktop Browser</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {notificationPermission === "restricted"
                  ? "Dinonaktifkan sementara di URL preview (*.run.app) agar tidak memicu deteksi Safe Browsing browser. Pengingat layar & nada audio tetap aktif penuh."
                  : notificationPermission === "unsupported"
                  ? "Browser ini tidak mendukung Web Notification API."
                  : notificationPermission === "granted"
                  ? "Izin aktif — peringatan muncul di layar meski tab diminimalkan."
                  : notificationPermission === "denied"
                  ? "Izin diblokir browser. Pengingat tetap tampil di dalam aplikasi."
                  : "Aktifkan agar peringatan muncul sebagai notifikasi sistem."}
              </p>
            </div>
            {notificationPermission === "restricted" ? (
              <span className="px-3 py-1.5 text-xs font-medium text-slate-500 bg-slate-100 rounded-lg whitespace-nowrap shrink-0">
                Mode Preview
              </span>
            ) : notificationPermission === "granted" ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    browserNotificationsEnabled: !settings.browserNotificationsEnabled,
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  settings.browserNotificationsEnabled
                    ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {settings.browserNotificationsEnabled ? (
                  <>
                    <Bell className="w-3.5 h-3.5" />
                    <span>Aktif</span>
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5" />
                    <span>Nonaktif</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={notificationPermission === "unsupported" || notificationPermission === "denied"}
                onClick={onRequestBrowserPermission}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Izinkan
              </button>
            )}
          </div>

          {/* Sound Chime */}
          <div className="px-6 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Nada Pengingat Audio</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Bunyikan nada lembut setiap notifikasi deadline terpicu.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onTestSound}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Tes Nada
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  settings.soundEnabled
                    ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {settings.soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Nyala</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Senyap</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Periodic Intervals */}
          <div className="px-6 py-4 space-y-4">
            <div>
              <label
                htmlFor="critical-interval"
                className="flex items-center justify-between text-sm font-medium text-slate-900 mb-1.5"
              >
                <span>Interval Fase Kritis (&lt; 3 Jam)</span>
                <span className="font-mono tabular-nums text-xs text-red-600">
                  Tiap {settings.periodicIntervalCriticalMin} menit
                </span>
              </label>
              <select
                id="critical-interval"
                value={settings.periodicIntervalCriticalMin}
                onChange={(e) =>
                  onUpdateSettings({ periodicIntervalCriticalMin: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value={5}>Setiap 5 menit (Sangat Ketat)</option>
                <option value={10}>Setiap 10 menit</option>
                <option value={15}>Setiap 15 menit (Rekomendasi)</option>
                <option value={30}>Setiap 30 menit</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="approaching-interval"
                className="flex items-center justify-between text-sm font-medium text-slate-900 mb-1.5"
              >
                <span>Interval Fase Mendekat (3–24 Jam)</span>
                <span className="font-mono tabular-nums text-xs text-amber-600">
                  Tiap {settings.periodicIntervalApproachingMin} menit
                </span>
              </label>
              <select
                id="approaching-interval"
                value={settings.periodicIntervalApproachingMin}
                onChange={(e) =>
                  onUpdateSettings({ periodicIntervalApproachingMin: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              >
                <option value={60}>Setiap 1 jam</option>
                <option value={120}>Setiap 2 jam (Rekomendasi)</option>
                <option value={180}>Setiap 3 jam</option>
                <option value={240}>Setiap 4 jam</option>
              </select>
            </div>
          </div>

          {/* Quiet Hours */}
          <div className="px-6 py-4 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Jam Tenang (Quiet Hours)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tahan notifikasi non-kritis (&gt; 1 jam) saat jam istirahat.
                  {quietActive ? " Sedang aktif sekarang." : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ quietHoursEnabled: !settings.quietHoursEnabled })
                }
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  settings.quietHoursEnabled
                    ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {settings.quietHoursEnabled ? "Aktif" : "Nonaktif"}
              </button>
            </div>

            {settings.quietHoursEnabled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="quiet-start" className="block text-xs text-slate-500 mb-1">
                    Mulai Pukul
                  </label>
                  <select
                    id="quiet-start"
                    value={settings.quietStartHour}
                    onChange={(e) =>
                      onUpdateSettings({ quietStartHour: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="quiet-end" className="block text-xs text-slate-500 mb-1">
                    Berakhir Pukul
                  </label>
                  <select
                    id="quiet-end"
                    value={settings.quietEndHour}
                    onChange={(e) =>
                      onUpdateSettings({ quietEndHour: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Live Notification Inbox */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat &amp; Kotak Masuk Notifikasi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {unreadCount} belum dibaca · {filteredNotifications.length} ditampilkan
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {courses.length > 0 && (
                <select
                  aria-label="Filter notifikasi berdasarkan mata kuliah"
                  value={notifCourseFilter}
                  onChange={(e) => setNotifCourseFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 max-w-[190px]"
                >
                  <option value="semua">Semua Mata Kuliah</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Tandai Dibaca
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearNotifications}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {filteredNotifications.length === 0 ? (
            <div className="p-10 text-center">
              <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-800">
                Belum ada notifikasi pada filter ini
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Gunakan tombol &ldquo;Loncat Maju&rdquo; di atas atau percepat simulasi waktu untuk
                melihat pengingat berkala bekerja secara otomatis.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {filteredNotifications.map((notif) => {
                const safeLmsUrl = sanitizeLmsUrl(notif.lmsUrl);

                return (
                  <div
                    key={notif.id}
                    className={`px-6 py-4 transition-colors ${
                      notif.read ? "bg-white" : "bg-indigo-50/35"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <StatusText stage={notif.stage} compact />
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-medium text-slate-800">{notif.milestoneLabel}</span>
                          {notif.courseName && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-600">{notif.courseName}</span>
                            </>
                          )}
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatTimeOnly(notif.triggeredAtMs)}
                          </span>
                        </div>
                        <h3 className="mt-1 text-sm font-medium text-slate-900">
                          {notif.taskTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600">{notif.message}</p>
                        {notif.actionHint && (
                          <p className="mt-1 text-xs font-medium text-indigo-700">
                            {notif.actionHint}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {safeLmsUrl && (
                        <a
                          href={safeLmsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Buka LMS</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSnoozeNotification(notif.id, notif.taskId, 15)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Tunda 15m
                      </button>
                      <button
                        type="button"
                        onClick={() => onSnoozeNotification(notif.id, notif.taskId, 30)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Tunda 30m
                      </button>
                      {!notif.acknowledged && (
                        <button
                          type="button"
                          onClick={() => onAcknowledgeNotification(notif.id)}
                          className="px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          Pahami
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onCompleteTask(notif.taskId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3 h-3" />
                        <span>Tandai Selesai</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Upcoming Reminder Schedule Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Jadwal Pemicu Pengingat Berikutnya per Tugas
          </h2>
        </div>

        {activeTasks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Tidak ada tugas aktif yang dijadwalkan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-6">Tugas &amp; Mata Kuliah</th>
                  <th className="py-3 px-4">Fase Urgensi</th>
                  <th className="py-3 px-4 text-right">Sisa Waktu</th>
                  <th className="py-3 px-4 text-right">Interval Berkala</th>
                  <th className="py-3 px-4 text-right">Pengingat Berikutnya</th>
                  <th className="py-3 px-6 text-right">Uji</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {activeTasks.map((task) => {
                  const course = findTaskCourse(task, courses);
                  const stage = getTaskUrgencyStage(task, nowMs);
                  const intervalMin = getEffectiveIntervalMinutes(
                    task,
                    stage,
                    settings,
                    nowMs,
                    course
                  );
                  const nextMs = getNextReminderTimeMs(task, settings, nowMs, course);
                  const snoozed =
                    task.snoozedUntilIso && new Date(task.snoozedUntilIso).getTime() > nowMs;
                  const fromCourseRule =
                    !task.customIntervalMinutes &&
                    Boolean(course?.customIntervalMinutes);

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-6 max-w-xs">
                        <p className="font-medium text-slate-900 truncate">{task.title}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {course ? `${course.name} · ` : `${task.category} · `}
                          Pola {task.cadence}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText stage={stage} compact />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {formatCountdown(task.deadlineIso, nowMs)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {intervalMin} mnt{fromCourseRule ? " (Matkul)" : ""}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {nextMs ? (
                          <span className="inline-flex items-center gap-1 justify-end">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {formatTimeOnly(nextMs)}
                            {snoozed ? " (Ditunda)" : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => onTestTaskReminder(task.id)}
                          className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          Picu Sekarang
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
