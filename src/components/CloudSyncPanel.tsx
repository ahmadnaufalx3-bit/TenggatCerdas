import { Cloud, CloudOff, LogIn, LogOut, RefreshCw, UploadCloud } from "lucide-react";
import type { User } from "firebase/auth";

interface CloudSyncPanelProps {
  authReady: boolean;
  user: User | null;
  isSigningIn: boolean;
  isSyncing: boolean;
  isUploadingLocal: boolean;
  pendingLocalSummary: {
    coursesCount: number;
    tasksCount: number;
    cloudIsEmpty: boolean;
  } | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onUploadLocal: () => void;
  onDismissLocalPrompt: () => void;
}

export function CloudSyncPanel({
  authReady,
  user,
  isSigningIn,
  isSyncing,
  isUploadingLocal,
  pendingLocalSummary,
  onSignIn,
  onSignOut,
  onUploadLocal,
  onDismissLocalPrompt,
}: CloudSyncPanelProps) {
  if (!authReady) {
    return (
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500 flex items-center gap-2">
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-slate-400" />
        <span>Memeriksa sesi cloud...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
        <div className="flex items-start gap-2">
          <CloudOff className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800">
              Mode Lokal (Perangkat Ini)
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
              Masuk Google untuk menyamakan jadwal &amp; matkul antara HP dan laptop.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          disabled={isSigningIn}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogIn className="w-3.5 h-3.5 shrink-0" />
          <span>{isSigningIn ? "Menghubungkan..." : "Masuk Google (Sinkron)"}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="p-3 bg-indigo-50/60 border border-indigo-200/80 rounded-lg space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <Cloud className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {user.displayName || "Akun Google"}
            </p>
            <p className="text-[11px] text-slate-600 truncate">
              {user.email || "Tersambung"}
            </p>
            <p className="text-[11px] font-medium text-indigo-700 mt-0.5">
              {isSyncing ? "Menyinkronkan data..." : "Tersinkronisasi otomatis"}
            </p>
          </div>
        </div>
      </div>

      {pendingLocalSummary && (
        <div className="p-2 bg-white border border-indigo-200 rounded-md space-y-1.5">
          <p className="text-[11px] text-slate-700 leading-snug">
            {pendingLocalSummary.cloudIsEmpty
              ? `Cloud masih kosong. Unggah ${pendingLocalSummary.coursesCount} matkul & ${pendingLocalSummary.tasksCount} tugas dari perangkat ini?`
              : `Ada ${pendingLocalSummary.coursesCount} matkul & ${pendingLocalSummary.tasksCount} tugas lokal yang belum masuk cloud.`}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onUploadLocal}
              disabled={isUploadingLocal}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-3 h-3 shrink-0" />
              <span>{isUploadingLocal ? "Mengunggah..." : "Unggah"}</span>
            </button>
            <button
              type="button"
              onClick={onDismissLocalPrompt}
              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded transition-colors"
            >
              Nanti
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onSignOut}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
      >
        <LogOut className="w-3.5 h-3.5 shrink-0" />
        <span>Keluar Cloud</span>
      </button>
    </div>
  );
}
