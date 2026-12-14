import { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Aplikasi Sudah Terinstal di Perangkat
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        {isInstallable ? 'Instal Aplikasi Sekarang' : 'Unduh / Instal ke Perangkat'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-blue-700 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Instal Aplikasi PackSheet (Windows / Mac / HP)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-slate-400 hover:text-slate-800"
                aria-label="Tutup panduan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
                <p>Untuk mengunduh ke layar utama iPhone / iPad:</p>
                <p>1. Ketuk tombol <strong>Bagikan (Share)</strong> di toolbar Safari.</p>
                <p>2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</p>
              </div>
            ) : (
              <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
                <p>Aplikasi ini mendukung instalasi langsung agar dapat dibuka seperti software desktop/HP dan berjalan offline:</p>
                <p>
                  1. Jika Anda melihat tampilan ini di dalam preview, buka URL aplikasi di tab browser utama (Chrome atau Edge).
                </p>
                <p>
                  2. Klik ikon <strong>Instal (Install PackSheet)</strong> di sisi kanan address bar Chrome/Edge, atau buka menu browser <strong>⋮ → Simpan dan bagikan → Instal PackSheet</strong>.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
