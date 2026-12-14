import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  InvertedLuminanceSource,
  MultiFormatReader,
} from '@zxing/library';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Flashlight,
  ImageUp,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';

import { PaymentType, getCourierTheme } from '../types/packing';

export interface ScanFeedback {
  outcome: 'success' | 'duplicate' | 'error';
  message: string;
  trackingNumber?: string;
  courier?: string;
  recipientName?: string;
  paymentType?: PaymentType;
  codAmount?: number;
}

interface CameraScannerModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
  onScan: (code: string) => ScanFeedback | void;
  onClose: () => void;
}

interface CameraDeviceInfo {
  id: string;
  label: string;
}

interface NativeBarcodeResult {
  rawValue?: string;
}

interface NativeBarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<NativeBarcodeResult[]>;
}

interface NativeBarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): NativeBarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

const SUPPORTED_ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.CODABAR,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.ITF,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.PDF_417,
];

const NATIVE_FORMATS = [
  'code_128',
  'code_39',
  'code_93',
  'codabar',
  'ean_13',
  'ean_8',
  'itf',
  'upc_a',
  'upc_e',
  'qr_code',
  'data_matrix',
  'pdf417',
];

function createZXingReader(): MultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_ZXING_FORMATS);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function tryDecodeCanvasZXing(
  reader: MultiFormatReader,
  canvas: HTMLCanvasElement,
  useGlobalBinarizer: boolean,
  invert: boolean
): string | null {
  try {
    const baseSource = new HTMLCanvasElementLuminanceSource(canvas);
    const source = invert ? new InvertedLuminanceSource(baseSource) : baseSource;
    const binarizer = useGlobalBinarizer
      ? new GlobalHistogramBinarizer(source)
      : new HybridBinarizer(source);
    const bitmap = new BinaryBitmap(binarizer);
    const result = reader.decodeWithState(bitmap);
    const text = result?.getText()?.trim();
    return text || null;
  } catch {
    return null;
  } finally {
    reader.reset();
  }
}

function drawRegionWithQuietZone(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  canvas: HTMLCanvasElement,
  outW: number,
  outH: number,
  options?: {
    highContrast?: boolean;
    mirrorX?: boolean;
    rotateRad?: number;
  }
): boolean {
  const pad = 16;
  const rotate = options?.rotateRad ?? 0;
  const isRotatedQuarterTurn = Math.abs(Math.abs(rotate) - Math.PI / 2) < 0.01;
  const canvasW = (isRotatedQuarterTurn ? outH : outW) + pad * 2;
  const canvasH = (isRotatedQuarterTurn ? outW : outH) + pad * 2;

  canvas.width = Math.max(32, Math.round(canvasW));
  canvas.height = Math.max(32, Math.round(canvasH));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.save();
  ctx.filter = 'none';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.translate(canvas.width / 2, canvas.height / 2);
  if (rotate !== 0) {
    ctx.rotate(rotate);
  }
  if (options?.mirrorX) {
    ctx.scale(-1, 1);
  }
  if (options?.highContrast) {
    ctx.filter = 'grayscale(1) contrast(1.55) brightness(1.06)';
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(source, sx, sy, sw, sh, -outW / 2, -outH / 2, outW, outH);
  ctx.restore();
  return true;
}

export function CameraScannerModal({
  isOpen,
  title,
  subtitle,
  onScan,
  onClose,
}: CameraScannerModalProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<{
    code: string;
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    courier?: string;
    recipientName?: string;
    paymentType?: PaymentType;
    codAmount?: number;
  } | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [streamResolution, setStreamResolution] = useState<string>('');
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [manualCode, setManualCode] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stripCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const readerRef = useRef<MultiFormatReader | null>(null);
  const nativeDetectorRef = useRef<NativeBarcodeDetectorLike | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const lastScanTimeRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const tickCountRef = useRef(0);
  const isDecodingRef = useRef(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
    setStreamResolution('');
  }, []);

  const processScannedCode = useCallback((rawText: string, bypassCooldown = false) => {
    const cleaned = rawText.trim().toUpperCase();
    if (!cleaned) return;
    const now = Date.now();
    if (
      !bypassCooldown &&
      lastScanTimeRef.current.code === cleaned &&
      now - lastScanTimeRef.current.time < 1500
    ) {
      return;
    }
    lastScanTimeRef.current = { code: cleaned, time: now };
    const feedback = onScanRef.current(cleaned);
    setLastScanned({
      code: feedback?.trackingNumber ?? cleaned,
      outcome: feedback?.outcome ?? 'success',
      message: feedback?.message ?? `Berhasil memindai: ${cleaned}`,
      courier: feedback?.courier,
      recipientName: feedback?.recipientName,
      paymentType: feedback?.paymentType,
      codAmount: feedback?.codAmount,
    });
  }, []);

  // Initialize native BarcodeDetector using only formats supported by this browser/OS
  useEffect(() => {
    let active = true;
    const initDetector = async () => {
      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
      ).BarcodeDetector;
      if (!DetectorCtor) return;
      try {
        let formatsToUse = NATIVE_FORMATS;
        if (typeof DetectorCtor.getSupportedFormats === 'function') {
          const supported = await DetectorCtor.getSupportedFormats().catch((): string[] => []);
          const filtered = NATIVE_FORMATS.filter((f) => supported.includes(f));
          if (filtered.length > 0) {
            formatsToUse = filtered;
          } else if (supported.length > 0) {
            formatsToUse = supported;
          }
        }
        if (active) {
          nativeDetectorRef.current = new DetectorCtor({ formats: formatsToUse });
        }
      } catch {
        try {
          if (active) {
            nativeDetectorRef.current = new DetectorCtor();
          }
        } catch {
          if (active) nativeDetectorRef.current = null;
        }
      }
    };
    void initDetector();
    readerRef.current = createZXingReader();
    return () => {
      active = false;
    };
  }, []);

  // Capture USB/Bluetooth HID scanner bursts even while modal is open
  useEffect(() => {
    if (!isOpen) return;
    let buffer = '';
    let lastKeyTime = 0;

    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 350) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.trim().length >= 4) {
          e.preventDefault();
          const code = buffer.trim();
          buffer = '';
          processScannedCode(code, true);
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleModalKeyDown);
    return () => window.removeEventListener('keydown', handleModalKeyDown);
  }, [isOpen, processScannedCode]);

  // Start camera stream directly with Full-HD -> HD fallback + continuous autofocus
  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setManualCode('');
      setLastScanned(null);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setIsStarting(true);
    setErrorMsg(null);

    const startCamera = async () => {
      stopStream();

      if (!navigator.mediaDevices?.getUserMedia) {
        setIsStarting(false);
        setErrorMsg(
          'Browser tidak mendukung akses kamera. Gunakan Scan dari Foto atau input resi manual/USB di bawah.'
        );
        return;
      }

      try {
        let stream: MediaStream | null = null;
        const baseTarget: MediaTrackConstraints = selectedCameraId
          ? { deviceId: { exact: selectedCameraId } }
          : { facingMode: { ideal: facingMode } };

        const constraintAttempts: MediaTrackConstraints[] = [
          { ...baseTarget, width: { ideal: 1920 }, height: { ideal: 1080 } },
          { ...baseTarget, width: { ideal: 1280 }, height: { ideal: 720 } },
          baseTarget,
        ];

        for (const videoConstraints of constraintAttempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: videoConstraints,
              audio: false,
            });
            break;
          } catch {
            // Try next fallback constraint
          }
        }

        if (!stream) {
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

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          try {
            const caps = videoTrack.getCapabilities?.() as
              | (MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean })
              | undefined;
            if (caps?.focusMode?.includes('continuous')) {
              await videoTrack.applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              });
            }
            if (caps?.torch) {
              setTorchSupported(true);
            }
          } catch {
            // Optional focus/torch capabilities; ignore if unsupported
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          const vw = videoRef.current.videoWidth;
          const vh = videoRef.current.videoHeight;
          if (vw > 0 && vh > 0) {
            setStreamResolution(`${vw}×${vh}`);
          }
        }

        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) {
          const videoInputs = devices
            .filter((d) => d.kind === 'videoinput')
            .map((d, idx) => ({
              id: d.deviceId,
              label: d.label || `Kamera ${idx + 1}`,
            }));
          setCameras(videoInputs);
          setIsStarting(false);
        }
      } catch (err) {
        if (!cancelled) {
          setIsStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'Kamera tidak tersedia atau izin kamera ditolak.';
          setErrorMsg(
            `Kamera belum aktif (${msg}). Pastikan izin kamera diizinkan di browser, atau gunakan Scan dari Foto / input resi di bawah.`
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, selectedCameraId, facingMode, retryToken, stopStream]);

  // Core multi-pass decoder on a source canvas/video
  const decodeCurrentVideoFrame = useCallback(
    async (exhaustive: boolean): Promise<string | null> => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return null;
      }

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!streamResolution) {
        setStreamResolution(`${vw}×${vh}`);
      }

      // 1. Native BarcodeDetector directly on live <video> (GPU speed, full sensor res)
      if (nativeDetectorRef.current) {
        try {
          const barcodes = await nativeDetectorRef.current.detect(video);
          const hit = barcodes.find((b) => b.rawValue && b.rawValue.trim().length > 0);
          if (hit?.rawValue) {
            return hit.rawValue.trim();
          }
        } catch {
          // Fall through to canvas + ZXing
        }
      }

      const reader = readerRef.current ?? createZXingReader();
      readerRef.current = reader;
      tickCountRef.current += 1;
      const tick = tickCountRef.current;

      // 2. Guide-box region cropped at full native sensor resolution with 16px white quiet zone
      const guideX = Math.round(vw * 0.08);
      const guideY = Math.round(vh * 0.22);
      const guideW = Math.max(120, Math.round(vw * 0.84));
      const guideH = Math.max(80, Math.round(vh * 0.56));
      const upscaleGuide = guideW < 960 ? 960 / guideW : 1;
      const cropCanvas = cropCanvasRef.current ?? document.createElement('canvas');
      cropCanvasRef.current = cropCanvas;

      if (
        drawRegionWithQuietZone(
          video,
          guideX,
          guideY,
          guideW,
          guideH,
          cropCanvas,
          Math.round(guideW * upscaleGuide),
          Math.round(guideH * upscaleGuide)
        )
      ) {
        if (nativeDetectorRef.current) {
          try {
            const hits = await nativeDetectorRef.current.detect(cropCanvas);
            const hit = hits.find((b) => b.rawValue && b.rawValue.trim().length > 0);
            if (hit?.rawValue) return hit.rawValue.trim();
          } catch {
            // Continue to ZXing
          }
        }

        const guideHit =
          tryDecodeCanvasZXing(reader, cropCanvas, false, false) ??
          tryDecodeCanvasZXing(reader, cropCanvas, true, false);
        if (guideHit) return guideHit;
      }

      // 3. Focused horizontal strip along the red laser line with contrast boost (ideal for 1D Code 128)
      const stripX = Math.round(vw * 0.06);
      const stripY = Math.round(vh * 0.34);
      const stripW = Math.max(120, Math.round(vw * 0.88));
      const stripH = Math.max(64, Math.round(vh * 0.32));
      const upscaleStrip = stripW < 1100 ? 1100 / stripW : 1;
      const stripCanvas = stripCanvasRef.current ?? document.createElement('canvas');
      stripCanvasRef.current = stripCanvas;

      if (
        drawRegionWithQuietZone(
          video,
          stripX,
          stripY,
          stripW,
          stripH,
          stripCanvas,
          Math.round(stripW * upscaleStrip),
          Math.round(stripH * upscaleStrip),
          { highContrast: true }
        )
      ) {
        const stripHit =
          tryDecodeCanvasZXing(reader, stripCanvas, true, false) ??
          tryDecodeCanvasZXing(reader, stripCanvas, false, false);
        if (stripHit) return stripHit;
      }

      // 4. Rotational, mirrored (front webcam), inverted, and full-frame passes
      const runPass = (passIdx: number): string | null => {
        if (passIdx === 0) {
          const scale = vw > 1280 ? 1280 / vw : 1;
          const frameCanvas = frameCanvasRef.current ?? document.createElement('canvas');
          frameCanvasRef.current = frameCanvas;
          if (
            drawRegionWithQuietZone(
              video,
              0,
              0,
              vw,
              vh,
              frameCanvas,
              Math.round(vw * scale),
              Math.round(vh * scale)
            )
          ) {
            return (
              tryDecodeCanvasZXing(reader, frameCanvas, false, false) ??
              tryDecodeCanvasZXing(reader, frameCanvas, true, false)
            );
          }
        } else if (passIdx === 1) {
          if (
            drawRegionWithQuietZone(
              video,
              guideX,
              guideY,
              guideW,
              guideH,
              cropCanvas,
              Math.min(1100, guideW),
              Math.min(700, guideH),
              { highContrast: true, rotateRad: Math.PI / 2 }
            )
          ) {
            return (
              tryDecodeCanvasZXing(reader, cropCanvas, true, false) ??
              tryDecodeCanvasZXing(reader, cropCanvas, false, false)
            );
          }
        } else if (passIdx === 2) {
          // Horizontal mirror handles laptop selfie cameras that mirror video, plus 270 deg
          if (
            drawRegionWithQuietZone(
              video,
              guideX,
              guideY,
              guideW,
              guideH,
              cropCanvas,
              Math.round(guideW * upscaleGuide),
              Math.round(guideH * upscaleGuide),
              { highContrast: true, mirrorX: true }
            )
          ) {
            const mirrorHit =
              tryDecodeCanvasZXing(reader, cropCanvas, true, false) ??
              tryDecodeCanvasZXing(reader, cropCanvas, false, false);
            if (mirrorHit) return mirrorHit;
          }
          if (
            drawRegionWithQuietZone(
              video,
              guideX,
              guideY,
              guideW,
              guideH,
              cropCanvas,
              Math.min(1100, guideW),
              Math.min(700, guideH),
              { highContrast: true, rotateRad: -Math.PI / 2 }
            )
          ) {
            return tryDecodeCanvasZXing(reader, cropCanvas, true, false);
          }
        } else if (passIdx === 3) {
          if (
            drawRegionWithQuietZone(
              video,
              stripX,
              stripY,
              stripW,
              stripH,
              stripCanvas,
              Math.round(stripW * upscaleStrip),
              Math.round(stripH * upscaleStrip),
              { highContrast: true }
            )
          ) {
            return (
              tryDecodeCanvasZXing(reader, stripCanvas, true, true) ??
              tryDecodeCanvasZXing(reader, stripCanvas, false, true)
            );
          }
        }
        return null;
      };

      if (exhaustive) {
        for (let p = 0; p < 4; p += 1) {
          const hit = runPass(p);
          if (hit) return hit;
        }
        return null;
      }

      return runPass(tick % 4);
    },
    [streamResolution]
  );

  // Live continuous scanning loop
  useEffect(() => {
    if (!isOpen || isStarting || errorMsg) return;

    const tickDecode = async () => {
      if (isDecodingRef.current) return;
      isDecodingRef.current = true;
      try {
        const hit = await decodeCurrentVideoFrame(false);
        if (hit) {
          processScannedCode(hit, false);
        }
      } finally {
        isDecodingRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void tickDecode();
    }, 110);

    return () => {
      window.clearInterval(intervalId);
      isDecodingRef.current = false;
    };
  }, [isOpen, isStarting, errorMsg, decodeCurrentVideoFrame, processScannedCode]);

  const handleManualFrameCapture = async () => {
    if (isStarting || errorMsg) return;
    isDecodingRef.current = true;
    try {
      const hit = await decodeCurrentVideoFrame(true);
      if (hit) {
        processScannedCode(hit, true);
      } else {
        setLastScanned({
          code: 'CAMERA',
          outcome: 'error',
          message:
            'Barcode belum terbaca pada frame ini. Dekatkan label 15–25 cm, pastikan cukup cahaya, lalu coba lagi.',
        });
      }
    } finally {
      isDecodingRef.current = false;
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore if device rejects torch toggle
    }
  };

  const decodeImageFile = useCallback(
    async (file: File) => {
      try {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Gagal memuat gambar'));
          img.src = objectUrl;
        });
        URL.revokeObjectURL(objectUrl);

        const maxDim = Math.max(img.width, img.height);
        const scale = maxDim > 1800 ? 1800 / maxDim : maxDim < 800 ? 1000 / Math.max(1, maxDim) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');

        drawRegionWithQuietZone(img, 0, 0, img.width, img.height, canvas, w, h, {
          highContrast: false,
        });

        if (nativeDetectorRef.current) {
          try {
            const hits = await nativeDetectorRef.current.detect(canvas);
            const hit = hits.find((b) => b.rawValue && b.rawValue.trim());
            if (hit?.rawValue) {
              processScannedCode(hit.rawValue, true);
              return;
            }
          } catch {
            // continue to ZXing
          }
        }

        const reader = readerRef.current ?? createZXingReader();
        let decoded =
          tryDecodeCanvasZXing(reader, canvas, false, false) ??
          tryDecodeCanvasZXing(reader, canvas, true, false) ??
          tryDecodeCanvasZXing(reader, canvas, true, true);

        if (!decoded) {
          drawRegionWithQuietZone(img, 0, 0, img.width, img.height, canvas, w, h, {
            highContrast: true,
          });
          decoded =
            tryDecodeCanvasZXing(reader, canvas, true, false) ??
            tryDecodeCanvasZXing(reader, canvas, false, false);
        }

        if (!decoded) {
          for (const angle of [Math.PI / 2, -Math.PI / 2]) {
            drawRegionWithQuietZone(img, 0, 0, img.width, img.height, canvas, w, h, {
              highContrast: true,
              rotateRad: angle,
            });
            decoded =
              tryDecodeCanvasZXing(reader, canvas, true, false) ??
              tryDecodeCanvasZXing(reader, canvas, false, false);
            if (decoded) break;
          }
        }

        if (decoded) {
          processScannedCode(decoded, true);
        } else {
          setLastScanned({
            code: file.name,
            outcome: 'error',
            message:
              'Barcode tidak terbaca dari foto ini. Pastikan foto barcode jelas, terang, dan tidak terpotong.',
          });
        }
      } catch {
        setLastScanned({
          code: file.name,
          outcome: 'error',
          message: 'Gagal memproses foto barcode.',
        });
      }
    },
    [processScannedCode]
  );

  const handleImageScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await decodeImageFile(file);
  };

  const handlePasteInModal = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void decodeImageFile(file);
          return;
        }
      }
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processScannedCode(manualCode, true);
    setManualCode('');
    manualInputRef.current?.focus();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      onPaste={handlePasteInModal}
    >
      <div className="w-full max-w-lg border border-slate-200 bg-white shadow-xl rounded-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-blue-700 shrink-0" />
            <div>
              <h2 id="camera-modal-title" className="text-base font-semibold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Tutup kamera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {/* Camera Selector & Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {cameras.length > 1 ? (
              <select
                value={selectedCameraId}
                onChange={(e) => setSelectedCameraId(e.target.value)}
                aria-label="Pilih kamera"
                className="h-8 flex-1 min-w-[140px] px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Kamera Otomatis</option>
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelectedCameraId('');
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
                }}
                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {facingMode === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium rounded-md border transition-colors ${
                    torchOn
                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Flashlight className="h-3.5 w-3.5" />
                  Lampu
                </button>
              )}
              <button
                type="button"
                disabled={isStarting || Boolean(errorMsg)}
                onClick={() => void handleManualFrameCapture()}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-40 transition-colors"
                title="Paksa pindai frame kamera saat ini secara menyeluruh"
              >
                <ScanLine className="h-3.5 w-3.5" />
                Tangkap Frame
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageScan}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
              >
                <ImageUp className="h-3.5 w-3.5 text-blue-700" />
                Foto
              </button>
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="inline-flex items-center gap-1 h-8 px-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                title="Muat ulang kamera"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Direct HD Video Preview with Scan Guide */}
          <div className="relative overflow-hidden rounded-md border border-slate-200 bg-slate-950 aspect-[16/10] w-full flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => {
                if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
                  setStreamResolution(
                    `${videoRef.current.videoWidth}×${videoRef.current.videoHeight}`
                  );
                }
              }}
              className="w-full h-full object-cover"
            />

            {!isStarting && !errorMsg && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="w-[84%] h-[54%] rounded-md border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.4)] relative">
                  <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500/80" />
                </div>
                <span className="mt-2.5 px-2.5 py-0.5 rounded bg-slate-900/80 text-[11px] font-medium text-slate-100">
                  Sejajarkan garis merah dengan barcode resi
                  {streamResolution ? ` · ${streamResolution}` : ''}
                </span>
              </div>
            )}

            {isStarting && !errorMsg && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/85 text-sm text-slate-200">
                Membuka kamera...
              </div>
            )}
            {errorMsg && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-5 text-center text-sm text-rose-200 space-y-2">
                <p className="font-medium text-white">Kamera Tidak Aktif</p>
                <p className="text-xs text-slate-300 leading-relaxed max-w-sm">{errorMsg}</p>
              </div>
            )}
          </div>

          {/* Fallback / USB Scanner & Manual Resi Input */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Barcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                ref={manualInputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Atau scan USB / ketik nomor resi / Ctrl+V foto barcode..."
                className="w-full h-9 pl-9 pr-3 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="h-9 px-3.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              Proses Scan
            </button>
          </form>

          {lastScanned && (
            <div
              className={`border px-3.5 py-2.5 rounded-md text-xs space-y-2 ${
                lastScanned.outcome === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : lastScanned.outcome === 'duplicate'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2 font-medium min-w-0">
                {lastScanned.outcome === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">{lastScanned.message}</span>
              </div>
              {lastScanned.courier && (
                <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-current/15 text-[11px]">
                  <div>
                    <span className="block opacity-70">Ekspedisi</span>
                    <strong className="font-semibold">
                      {lastScanned.courier} ({getCourierTheme(lastScanned.courier).codePrefix})
                    </strong>
                  </div>
                  <div>
                    <span className="block opacity-70">Nama Penerima</span>
                    <strong className="font-semibold truncate block">
                      {lastScanned.recipientName || 'Pelanggan'}
                    </strong>
                  </div>
                  <div>
                    <span className="block opacity-70">Pembayaran</span>
                    <strong className="font-semibold">
                      {lastScanned.paymentType === 'cod'
                        ? lastScanned.codAmount && lastScanned.codAmount > 0
                          ? `COD (Rp ${lastScanned.codAmount.toLocaleString('id-ID')})`
                          : 'COD'
                        : 'Non-COD'}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
            <span>Tips: Jaga jarak 15–25 cm atau klik Tangkap Frame jika kamera buram.</span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Selesai Scan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
