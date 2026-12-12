import { useState } from "react";
import { Download, ExternalLink, Smartphone, WifiOff, X } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { usePWAInstall } from "../hooks/usePWAInstall";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Pasang ke HP / Laptop</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-indigo-700" />
                <h3 id="pwa-guide-title" className="text-sm font-semibold text-slate-900">
                  Simpan Sebagai Aplikasi (PWA)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Tutup panduan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-600 leading-relaxed">
              {isInIframe && (
                <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-lg space-y-2">
                  <p className="font-medium text-indigo-950">
                    Buka di tab browser penuh untuk memasang aplikasi:
                  </p>
                  <p className="text-indigo-900">
                    Saat ini aplikasi terbuka di jendela pratinjau. Buka halaman penuh terlebih
                    dahulu agar tombol pemasangan browser muncul otomatis.
                  </p>
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors"
                  >
                    <span>Buka Halaman Penuh</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {isIOS ? (
                <ol className="space-y-2 list-decimal pl-4 text-slate-700">
                  <li>
                    Buka halaman ini di browser <strong>Safari</strong> pada iPhone atau iPad.
                  </li>
                  <li>
                    Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah atau atas Safari.
                  </li>
                  <li>
                    Gulir ke bawah dan pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 list-decimal pl-4 text-slate-700">
                  <li>
                    Buka halaman penuh di browser <strong>Chrome</strong> atau <strong>Edge</strong>.
                  </li>
                  <li>
                    Di laptop, klik ikon <strong>Install</strong> di sisi kanan kolom URL. Di HP
                    Android, ketuk menu <strong>⋮</strong> lalu pilih{" "}
                    <strong>Tambahkan ke layar utama / Install app</strong>.
                  </li>
                  <li>
                    Aplikasi akan tersimpan sebagai ikon mandiri dan tetap bisa membuka jadwal
                    secara offline.
                  </li>
                </ol>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 px-3.5 py-2 bg-amber-600 text-white rounded-lg shadow-lg text-xs font-medium">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode Offline — Data jadwal &amp; matkul lokal tetap aktif</span>
    </div>
  );
}
