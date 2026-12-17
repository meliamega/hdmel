import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Terjadi gangguan tak terduga pada aplikasi.';
    let detail: string | null = error.message || null;

    try {
      const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
        if (parsed.error.toLowerCase().includes('quota exceeded')) {
          message = 'Kuota harian database Firestore telah tercapai. Silakan coba lagi besok atau tingkatkan paket Firebase.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          message = 'Akses ke database ditolak. Pastikan akun Google terverifikasi dan memiliki izin yang sesuai.';
        } else {
          message = 'Gagal menyinkronkan data dengan Firebase Firestore.';
        }
        detail = `${parsed.operationType.toUpperCase()} ${parsed.path ?? ''}`.trim();
      }
    } catch {
      // keep standard error presentation
    }

    return { hasError: true, message, detail };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-rose-50 text-rose-700 mx-auto">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-semibold text-slate-900">
                Terjadi Gangguan Koneksi / Data
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">{this.state.message}</p>
              {this.state.detail && (
                <p className="text-[11px] font-mono text-slate-400 break-all">{this.state.detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
