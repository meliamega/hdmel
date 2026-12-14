import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, RotateCcw, ScanFace, X } from 'lucide-react';

interface CourierFaceScanModalProps {
  isOpen: boolean;
  manifestId: string;
  courierService: string;
  courierPersonName: string;
  onCaptureFace: (photoDataUrl: string) => void;
  onClose: () => void;
}

interface DetectedFaceLike {
  boundingBox?: DOMRectReadOnly;
}

interface FaceDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedFaceLike[]>;
}

export function CourierFaceScanModal({
  isOpen,
  manifestId,
  courierService,
  courierPersonName,
  onCaptureFace,
  onClose,
}: CourierFaceScanModalProps) {
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isStarting, setIsStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [faceDetected, setFaceDetected] = useState<boolean | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen || capturedUrl) {
      stopStream();
      return;
    }

    let cancelled = false;
    setIsStarting(true);
    setErrorMsg(null);
    setFaceDetected(null);

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setIsStarting(false);
        setErrorMsg('Browser tidak mendukung akses kamera.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode,
              width: { ideal: 720 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setIsStarting(false);
      } catch (err) {
        if (!cancelled) {
          setIsStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'Kamera tidak tersedia atau izin kamera ditolak.';
          setErrorMsg(
            `Tidak dapat membuka kamera wajah (${msg}). Pastikan izin kamera diaktifkan di browser.`
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, facingMode, capturedUrl]);

  // Optional native FaceDetector check when available in Chromium
  useEffect(() => {
    if (!isOpen || capturedUrl || isStarting || errorMsg) return;
    const FaceDetectorCtor = (
      window as unknown as { FaceDetector?: new (opts?: { fastMode?: boolean }) => FaceDetectorLike }
    ).FaceDetector;
    if (!FaceDetectorCtor) return;

    let active = true;
    const detector = new FaceDetectorCtor({ fastMode: true });
    const interval = window.setInterval(async () => {
      if (!active || !videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const faces = await detector.detect(videoRef.current);
        if (active) {
          setFaceDetected(faces.length > 0);
        }
      } catch {
        // Ignore detector frame errors silently
      }
    }, 450);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [isOpen, capturedUrl, isStarting, errorMsg]);

  useEffect(() => {
    if (!isOpen) {
      setCapturedUrl(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const size = Math.min(video.videoWidth, video.videoHeight);
    const sx = Math.floor((video.videoWidth - size) / 2);
    const sy = Math.floor((video.videoHeight - size) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, size, size, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedUrl(dataUrl);
  };

  const handleConfirmSave = () => {
    if (!capturedUrl) return;
    onCaptureFace(capturedUrl);
    setCapturedUrl(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-scan-title"
    >
      <div className="w-full max-w-md border border-slate-200 bg-white shadow-xl rounded-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ScanFace className="h-5 w-5 text-emerald-700 shrink-0" />
            <div>
              <h2 id="face-scan-title" className="text-base font-semibold text-slate-900">
                Scan Wajah Kurir (Penyerahan Paket)
              </h2>
              <p className="text-xs text-slate-500">
                {manifestId} · {courierService}{' '}
                {courierPersonName ? `(${courierPersonName})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Tutup kamera wajah"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Camera / Preview Viewport */}
          <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-slate-950 aspect-square max-h-[340px] w-full mx-auto flex items-center justify-center">
            {capturedUrl ? (
              <img
                src={capturedUrl}
                alt="Hasil foto wajah kurir"
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${
                    facingMode === 'user' ? '-scale-x-100' : ''
                  }`}
                />

                {/* Face Alignment Oval Guide */}
                {!errorMsg && !isStarting && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <div
                      className={`w-48 h-60 rounded-[50%] border-2 transition-colors ${
                        faceDetected === true
                          ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]'
                          : 'border-white/80 border-dashed shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]'
                      }`}
                    />
                    <span
                      className={`mt-3 px-3 py-1 rounded text-xs font-medium ${
                        faceDetected === true
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-900/85 text-slate-100'
                      }`}
                    >
                      {faceDetected === true
                        ? 'Wajah kurir terdeteksi — siap ambil foto'
                        : 'Posisikan wajah kurir di dalam bingkai oval'}
                    </span>
                  </div>
                )}

                {isStarting && !errorMsg && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/85 text-sm text-slate-200">
                    Membuka kamera wajah...
                  </div>
                )}

                {errorMsg && (
                  <div className="p-6 text-center text-sm text-rose-200 space-y-2">
                    <p className="font-medium text-white">Kamera Tidak Aktif</p>
                    <p className="text-xs text-slate-300 leading-relaxed">{errorMsg}</p>
                  </div>
                )}
              </>
            )}
          </div>

          {capturedUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  Foto verifikasi wajah kurir berhasil diambil. Simpan untuk bukti penyerahan paket.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCapturedUrl(null)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Foto Ulang
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSave}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Simpan Wajah Kurir
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
                }
                className="inline-flex items-center gap-1.5 py-2.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {facingMode === 'user' ? 'Kamera Depan' : 'Kamera Belakang'}
              </button>

              <button
                type="button"
                disabled={isStarting || Boolean(errorMsg)}
                onClick={handleCapture}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Camera className="h-4 w-4" />
                Ambil &amp; Verifikasi Wajah
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
