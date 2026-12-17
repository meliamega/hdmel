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

import { PaymentType, formatWeightLabel, getCourierTheme, normalizeTrackingKey } from '../types/packing';
import { playErrorBeep } from '../utils/audio';
import {
  ScannedLabelVisionResult,
  analyzeShippingLabelImage,
  captureVideoFrameBase64,
  fileToCompressedBase64,
} from '../utils/labelVision';

export interface ScanDefaultsPayload {
  recipientName?: string;
  weightGrams?: number;
  itemSummary?: string;
  paymentType?: PaymentType;
  codAmount?: number;
}

export interface ScanFeedback {
  outcome: 'success' | 'duplicate' | 'error';
  message: string;
  orderId?: string;
  trackingNumber?: string;
  courier?: string;
  recipientName?: string;
  weightGrams?: number;
  paymentType?: PaymentType;
  codAmount?: number;
  needsLabelEnrichment?: boolean;
}

interface CameraScannerModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
  lockNotice?: string | null;
  soundEnabled?: boolean;
  onScan: (code: string, scanDefaults?: ScanDefaultsPayload) => ScanFeedback | void;
  onEnrichOrder?: (
    orderId: string,
    patch: {
      recipientName?: string;
      weightGrams?: number;
      itemSummary?: string;
      paymentType?: PaymentType;
      codAmount?: number;
    }
  ) => void;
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

const ONE_D_ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.CODABAR,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.ITF,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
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

function createZXingReader(formats: BarcodeFormat[], tryHarder: boolean): MultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  if (tryHarder) {
    hints.set(DecodeHintType.TRY_HARDER, true);
  }
  hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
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
  const pad = 14;
  const rotate = options?.rotateRad ?? 0;
  const isRotatedQuarterTurn = Math.abs(Math.abs(rotate) - Math.PI / 2) < 0.01;
  const canvasW = (isRotatedQuarterTurn ? outH : outW) + pad * 2;
  const canvasH = (isRotatedQuarterTurn ? outW : outH) + pad * 2;

  if (canvas.width !== Math.max(32, Math.round(canvasW))) {
    canvas.width = Math.max(32, Math.round(canvasW));
  }
  if (canvas.height !== Math.max(32, Math.round(canvasH))) {
    canvas.height = Math.max(32, Math.round(canvasH));
  }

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
    ctx.filter = 'grayscale(1) contrast(1.5) brightness(1.05)';
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, sx, sy, sw, sh, -outW / 2, -outH / 2, outW, outH);
  ctx.restore();
  return true;
}

export function CameraScannerModal({
  isOpen,
  title,
  subtitle,
  lockNotice,
  soundEnabled = true,
  onScan,
  onEnrichOrder,
  onClose,
}: CameraScannerModalProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<{
    orderId?: string;
    code: string;
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    courier?: string;
    recipientName?: string;
    weightGrams?: number;
    paymentType?: PaymentType;
    codAmount?: number;
    isEnrichingLabel?: boolean;
    labelEnriched?: boolean;
  } | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isCapturingManual, setIsCapturingManual] = useState(false);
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
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const fast1DReaderRef = useRef<MultiFormatReader | null>(null);
  const fullReaderRef = useRef<MultiFormatReader | null>(null);
  const nativeDetectorRef = useRef<NativeBarcodeDetectorLike | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const onEnrichOrderRef = useRef(onEnrichOrder);
  onEnrichOrderRef.current = onEnrichOrder;
  const lastScanTimeRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const tickCountRef = useRef(0);
  const isDecodingRef = useRef(false);
  const isEnrichingRef = useRef(false);
  const enrichQueueRef = useRef<
    Array<{
      orderId: string;
      scannedTracking: string;
      framePayload: { imageBase64: string; mimeType: string };
    }>
  >([]);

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

  const buildVisionDefaults = useCallback(
    (vision: ScannedLabelVisionResult | null, scannedCode?: string): ScanDefaultsPayload | undefined => {
      if (!vision) return undefined;
      if (scannedCode && vision.trackingNumber) {
        const scannedKey = normalizeTrackingKey(scannedCode);
        const visionKey = normalizeTrackingKey(vision.trackingNumber);
        if (scannedKey.length >= 5 && visionKey.length >= 5 && scannedKey !== visionKey) {
          return undefined;
        }
      }
      const defaults: ScanDefaultsPayload = {};
      if (vision.recipientName) defaults.recipientName = vision.recipientName;
      if (vision.weightGrams > 0) defaults.weightGrams = vision.weightGrams;
      if (vision.itemSummary) defaults.itemSummary = vision.itemSummary;
      if (vision.paymentType === 'cod' || vision.paymentType === 'non_cod') {
        defaults.paymentType = vision.paymentType;
      }
      if (vision.codAmount > 0) defaults.codAmount = vision.codAmount;
      return Object.keys(defaults).length > 0 ? defaults : undefined;
    },
    []
  );

  const drainEnrichQueue = useCallback(async () => {
    if (isEnrichingRef.current) return;
    isEnrichingRef.current = true;
    try {
      while (enrichQueueRef.current.length > 0) {
        const job = enrichQueueRef.current.shift();
        if (!job || !onEnrichOrderRef.current) continue;
        const { orderId, scannedTracking, framePayload } = job;
        setLastScanned((prev) =>
          prev && prev.orderId === orderId ? { ...prev, isEnrichingLabel: true } : prev
        );
        try {
          const vision = await analyzeShippingLabelImage(framePayload);
          const patch = buildVisionDefaults(vision, scannedTracking);
          if (patch && onEnrichOrderRef.current) {
            onEnrichOrderRef.current(orderId, patch);
            setLastScanned((prev) => {
              if (!prev || prev.orderId !== orderId) return prev;
              const nextName = patch.recipientName ?? prev.recipientName;
              const nextWeight = patch.weightGrams ?? prev.weightGrams;
              const nextPayType = patch.paymentType ?? prev.paymentType;
              const nextCodAmount = patch.codAmount ?? prev.codAmount;
              return {
                ...prev,
                recipientName: nextName,
                weightGrams: nextWeight,
                paymentType: nextPayType,
                codAmount: nextCodAmount,
                isEnrichingLabel: false,
                labelEnriched: Boolean(patch.recipientName || patch.weightGrams),
                message: `Tercatat: ${prev.code} · ${prev.courier ?? ''} · ${nextName || 'Pelanggan'} · ${formatWeightLabel(nextWeight)}.`,
              };
            });
          } else {
            setLastScanned((prev) =>
              prev && prev.orderId === orderId ? { ...prev, isEnrichingLabel: false } : prev
            );
          }
        } catch {
          setLastScanned((prev) =>
            prev && prev.orderId === orderId ? { ...prev, isEnrichingLabel: false } : prev
          );
        }
      }
    } finally {
      isEnrichingRef.current = false;
    }
  }, [buildVisionDefaults]);

  const enrichOrderInBackground = useCallback(
    async (
      orderId: string,
      scannedTracking: string,
      framePayload: { imageBase64: string; mimeType: string }
    ) => {
      if (!onEnrichOrderRef.current) return;
      if (enrichQueueRef.current.some((item) => item.orderId === orderId)) return;
      if (enrichQueueRef.current.length >= 3) {
        enrichQueueRef.current.shift();
      }
      enrichQueueRef.current.push({ orderId, scannedTracking, framePayload });
      setLastScanned((prev) =>
        prev && prev.orderId === orderId ? { ...prev, isEnrichingLabel: true } : prev
      );
      void drainEnrichQueue();
    },
    [drainEnrichQueue]
  );

  const processScannedCode = useCallback(
    (
      rawText: string,
      bypassCooldown = false,
      scanDefaults?: ScanDefaultsPayload,
      options?: { enrichFromLiveVideo?: boolean; labelEnriched?: boolean }
    ) => {
      const cleaned = rawText.trim().toUpperCase();
      if (!cleaned) return;
      const now = Date.now();
      if (
        !bypassCooldown &&
        lastScanTimeRef.current.code === cleaned &&
        now - lastScanTimeRef.current.time < 1400
      ) {
        return;
      }
      lastScanTimeRef.current = { code: cleaned, time: now };
      const feedback = onScanRef.current(cleaned, scanDefaults);
      const orderId = feedback?.orderId;
      const resolvedCode = feedback?.trackingNumber ?? cleaned;

      setLastScanned({
        orderId,
        code: resolvedCode,
        outcome: feedback?.outcome ?? 'success',
        message: feedback?.message ?? `Berhasil memindai: ${cleaned}`,
        courier: feedback?.courier,
        recipientName: feedback?.recipientName,
        weightGrams: feedback?.weightGrams,
        paymentType: feedback?.paymentType,
        codAmount: feedback?.codAmount,
        labelEnriched: options?.labelEnriched,
      });

      if (
        options?.enrichFromLiveVideo &&
        onEnrichOrderRef.current &&
        feedback?.outcome === 'success' &&
        orderId &&
        feedback.needsLabelEnrichment &&
        videoRef.current
      ) {
        const snapshot = captureVideoFrameBase64(videoRef.current, 960, 0.78);
        if (snapshot) {
          void enrichOrderInBackground(orderId, resolvedCode, snapshot);
        }
      }
    },
    [enrichOrderInBackground]
  );

  // Initialize native BarcodeDetector + lightweight/full ZXing readers once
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
    fast1DReaderRef.current = createZXingReader(ONE_D_ZXING_FORMATS, true);
    fullReaderRef.current = createZXingReader(SUPPORTED_ZXING_FORMATS, true);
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
          e.stopPropagation();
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

    window.addEventListener('keydown', handleModalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleModalKeyDown, { capture: true });
  }, [isOpen, processScannedCode]);

  // Start camera stream quickly with 720p target (fast open, crisp barcode edges)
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
          'Browser tidak mendukung akses kamera. Gunakan Foto atau input resi manual/USB di bawah.'
        );
        return;
      }

      try {
        let stream: MediaStream | null = null;
        const baseTarget: MediaTrackConstraints = selectedCameraId
          ? { deviceId: { exact: selectedCameraId } }
          : { facingMode: { ideal: facingMode } };

        const constraintAttempts: MediaTrackConstraints[] = [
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
            `Kamera belum aktif (${msg}). Pastikan izin kamera diizinkan, atau gunakan Foto / input resi di bawah.`
          );
          window.setTimeout(() => manualInputRef.current?.focus(), 60);
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, selectedCameraId, facingMode, retryToken, stopStream]);

  // Lightweight single-pass-per-tick decoder so preview stays silky-smooth without UI lag
  const decodeLightweightTick = useCallback(async (): Promise<string | null> => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // 1. Hardware-accelerated native BarcodeDetector on live <video> (~2-4ms)
    const hasNative = Boolean(nativeDetectorRef.current);
    if (nativeDetectorRef.current) {
      try {
        const barcodes = await nativeDetectorRef.current.detect(video);
        const hit = barcodes.find((b) => b.rawValue && b.rawValue.trim().length > 0);
        if (hit?.rawValue) {
          return hit.rawValue.trim();
        }
      } catch {
        // Fall through to ZXing
      }
    }

    tickCountRef.current += 1;
    const tick = tickCountRef.current;

    // If native BarcodeDetector is available, only run ZXing fallback every 2nd tick to keep CPU near zero
    if (hasNative && tick % 2 === 1) {
      return null;
    }

    const fast1D = fast1DReaderRef.current ?? createZXingReader(ONE_D_ZXING_FORMATS, true);
    fast1DReaderRef.current = fast1D;
    const fullReader = fullReaderRef.current ?? createZXingReader(SUPPORTED_ZXING_FORMATS, true);
    fullReaderRef.current = fullReader;

    const workCanvas = workCanvasRef.current ?? document.createElement('canvas');
    workCanvasRef.current = workCanvas;

    const guideX = Math.round(vw * 0.08);
    const guideY = Math.round(vh * 0.23);
    const guideW = Math.max(120, Math.round(vw * 0.84));
    const guideH = Math.max(80, Math.round(vh * 0.54));
    const targetGuideW = Math.min(760, Math.max(560, guideW));
    const targetGuideH = Math.round((guideH / guideW) * targetGuideW);

    // Rotate 1 lightweight strategy per tick (including full-frame pass so off-center barcodes also scan)
    const step = tick % 6;

    if (step === 0 || step === 2) {
      // Fast 1D strip along the laser guide
      const stripX = Math.round(vw * 0.06);
      const stripY = Math.round(vh * 0.34);
      const stripW = Math.max(120, Math.round(vw * 0.88));
      const stripH = Math.max(60, Math.round(vh * 0.32));
      const outW = Math.min(860, Math.max(660, stripW));
      const outH = Math.round((stripH / stripW) * outW);
      if (drawRegionWithQuietZone(video, stripX, stripY, stripW, stripH, workCanvas, outW, outH)) {
        return tryDecodeCanvasZXing(fast1D, workCanvas, step === 2, false);
      }
    } else if (step === 1) {
      // Guide box supporting QR / PDF417 / DataMatrix / 1D
      if (
        drawRegionWithQuietZone(
          video,
          guideX,
          guideY,
          guideW,
          guideH,
          workCanvas,
          targetGuideW,
          targetGuideH
        )
      ) {
        return tryDecodeCanvasZXing(fullReader, workCanvas, false, false);
      }
    } else if (step === 3) {
      // Vertical 90-degree rotated center crop
      if (
        drawRegionWithQuietZone(
          video,
          guideX,
          guideY,
          guideW,
          guideH,
          workCanvas,
          targetGuideW,
          targetGuideH,
          { rotateRad: Math.PI / 2 }
        )
      ) {
        return tryDecodeCanvasZXing(fast1D, workCanvas, true, false);
      }
    } else if (step === 4) {
      // Mirrored pass (for front laptop cameras) or inverted pass
      const isFrontCam = facingMode === 'user';
      if (
        drawRegionWithQuietZone(
          video,
          guideX,
          guideY,
          guideW,
          guideH,
          workCanvas,
          targetGuideW,
          targetGuideH,
          { mirrorX: isFrontCam }
        )
      ) {
        return tryDecodeCanvasZXing(fullReader, workCanvas, true, !isFrontCam);
      }
    } else {
      // Full-frame pass for barcodes positioned outside the center guide
      const fullW = Math.min(960, vw);
      const fullH = Math.round((vh / vw) * fullW);
      if (drawRegionWithQuietZone(video, 0, 0, vw, vh, workCanvas, fullW, fullH)) {
        return tryDecodeCanvasZXing(fullReader, workCanvas, true, false);
      }
    }

    return null;
  }, [facingMode]);

  // Adaptive non-overlapping scan loop (gives UI guaranteed breathing room after every decode)
  useEffect(() => {
    if (!isOpen || isStarting || errorMsg) return;

    let stopped = false;
    let timerId: number | null = null;

    const runLoop = async () => {
      if (stopped) return;
      const start = performance.now();
      if (!isDecodingRef.current) {
        isDecodingRef.current = true;
        try {
          const hit = await decodeLightweightTick();
          if (!stopped && hit) {
            processScannedCode(hit, false, undefined, { enrichFromLiveVideo: true });
          }
        } finally {
          isDecodingRef.current = false;
        }
      }
      if (stopped) return;
      const elapsed = performance.now() - start;
      const nextDelay = Math.max(45, Math.min(180, Math.round(90 + elapsed * 0.5)));
      timerId = window.setTimeout(() => {
        void runLoop();
      }, nextDelay);
    };

    timerId = window.setTimeout(() => {
      void runLoop();
    }, 80);

    return () => {
      stopped = true;
      if (timerId !== null) window.clearTimeout(timerId);
      isDecodingRef.current = false;
    };
  }, [isOpen, isStarting, errorMsg, decodeLightweightTick, processScannedCode]);

  // Thorough on-demand capture (yields to browser between passes so UI stays responsive)
  const handleManualFrameCapture = async () => {
    const video = videoRef.current;
    if (isStarting || errorMsg || !video || video.readyState < 2 || isCapturingManual) return;

    setIsCapturingManual(true);
    isDecodingRef.current = true;
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;

      const framePayload = captureVideoFrameBase64(video, 1024, 0.8);
      const visionPromise =
        onEnrichOrderRef.current && framePayload
          ? analyzeShippingLabelImage(framePayload).catch(() => null)
          : Promise.resolve(null);

      let barcodeHit: string | null = null;
      if (nativeDetectorRef.current) {
        try {
          const hits = await nativeDetectorRef.current.detect(video);
          const hit = hits.find((b) => b.rawValue && b.rawValue.trim());
          if (hit?.rawValue) {
            barcodeHit = hit.rawValue.trim();
          }
        } catch {
          // continue
        }
      }

      if (!barcodeHit) {
        const fullReader = fullReaderRef.current ?? createZXingReader(SUPPORTED_ZXING_FORMATS, true);
        fullReaderRef.current = fullReader;
        const canvas = workCanvasRef.current ?? document.createElement('canvas');
        workCanvasRef.current = canvas;

        const guideX = Math.round(vw * 0.06);
        const guideY = Math.round(vh * 0.2);
        const guideW = Math.max(120, Math.round(vw * 0.88));
        const guideH = Math.max(80, Math.round(vh * 0.6));
        const targetW = Math.min(1100, Math.max(820, guideW));
        const targetH = Math.round((guideH / guideW) * targetW);

        const attempts: Array<() => string | null> = [
          () => {
            drawRegionWithQuietZone(video, guideX, guideY, guideW, guideH, canvas, targetW, targetH, {
              highContrast: true,
            });
            return (
              tryDecodeCanvasZXing(fullReader, canvas, false, false) ??
              tryDecodeCanvasZXing(fullReader, canvas, true, false)
            );
          },
          () => {
            drawRegionWithQuietZone(video, guideX, guideY, guideW, guideH, canvas, targetW, targetH, {
              highContrast: true,
              rotateRad: Math.PI / 2,
            });
            return tryDecodeCanvasZXing(fullReader, canvas, true, false);
          },
          () => {
            drawRegionWithQuietZone(video, guideX, guideY, guideW, guideH, canvas, targetW, targetH, {
              highContrast: true,
              mirrorX: true,
            });
            return tryDecodeCanvasZXing(fullReader, canvas, true, false);
          },
          () => {
            drawRegionWithQuietZone(video, 0, 0, vw, vh, canvas, Math.min(1280, vw), Math.min(720, vh));
            return (
              tryDecodeCanvasZXing(fullReader, canvas, false, false) ??
              tryDecodeCanvasZXing(fullReader, canvas, true, true)
            );
          },
        ];

        for (const attempt of attempts) {
          const hit = attempt();
          if (hit) {
            barcodeHit = hit;
            break;
          }
          await new Promise<void>((r) => window.setTimeout(r, 0));
        }
      }

      const vision = await visionPromise;
      const finalCode = barcodeHit || vision?.trackingNumber || '';
      if (finalCode) {
        const visionDefaults = buildVisionDefaults(vision, finalCode);
        processScannedCode(finalCode, true, visionDefaults, {
          labelEnriched: Boolean(visionDefaults?.recipientName || visionDefaults?.weightGrams),
        });
        return;
      }

      playErrorBeep(soundEnabled);
      setLastScanned({
        code: 'CAMERA',
        outcome: 'error',
        message:
          'Barcode & teks label belum terbaca pada frame ini. Dekatkan label 15–25 cm, pastikan cukup cahaya, lalu coba lagi.',
      });
    } finally {
      isDecodingRef.current = false;
      setIsCapturingManual(false);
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
      setIsCapturingManual(true);
      try {
        const visionPromise = fileToCompressedBase64(file, 1280, 0.82)
          .then((payload) => analyzeShippingLabelImage(payload))
          .catch(() => null);

        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Gagal memuat gambar'));
          img.src = objectUrl;
        });
        URL.revokeObjectURL(objectUrl);

        const maxDim = Math.max(img.width, img.height);
        const scale = maxDim > 1400 ? 1400 / maxDim : maxDim < 800 ? 960 / Math.max(1, maxDim) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');

        drawRegionWithQuietZone(img, 0, 0, img.width, img.height, canvas, w, h);

        let decoded: string | null = null;

        if (nativeDetectorRef.current) {
          try {
            const hits = await nativeDetectorRef.current.detect(canvas);
            const hit = hits.find((b) => b.rawValue && b.rawValue.trim());
            if (hit?.rawValue) {
              decoded = hit.rawValue.trim();
            }
          } catch {
            // continue to ZXing
          }
        }

        if (!decoded) {
          const reader = fullReaderRef.current ?? createZXingReader(SUPPORTED_ZXING_FORMATS, true);
          decoded =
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
        }

        const vision = await visionPromise;
        const finalCode = decoded || vision?.trackingNumber || '';
        if (finalCode) {
          const visionDefaults = buildVisionDefaults(vision, finalCode);
          processScannedCode(finalCode, true, visionDefaults, {
            labelEnriched: Boolean(visionDefaults?.recipientName || visionDefaults?.weightGrams),
          });
        } else {
          playErrorBeep(soundEnabled);
          setLastScanned({
            code: file.name,
            outcome: 'error',
            message:
              'Barcode maupun teks resi tidak terbaca dari foto ini. Pastikan foto label jelas, terang, dan tidak terpotong.',
          });
        }
      } catch {
        playErrorBeep(soundEnabled);
        setLastScanned({
          code: file.name,
          outcome: 'error',
          message: 'Gagal memproses foto label barcode.',
        });
      } finally {
        setIsCapturingManual(false);
      }
    },
    [buildVisionDefaults, processScannedCode, soundEnabled]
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
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col border border-slate-200 bg-white shadow-xl rounded-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Camera className="h-5 w-5 text-blue-700 shrink-0" />
            <div className="min-w-0">
              <h2 id="camera-modal-title" className="text-base font-semibold text-slate-900 truncate">
                {title}
              </h2>
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
              {lockNotice && (
                <p className="text-[11px] font-medium text-blue-700 mt-0.5 truncate">
                  {lockNotice}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
            aria-label="Tutup kamera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 overflow-y-auto">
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
                disabled={isStarting || Boolean(errorMsg) || isCapturingManual}
                onClick={() => void handleManualFrameCapture()}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-40 transition-colors"
                title="Paksa pindai frame kamera saat ini secara menyeluruh"
              >
                <ScanLine className="h-3.5 w-3.5" />
                {isCapturingManual ? 'Memindai...' : 'Tangkap Frame'}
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
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-5 text-center text-sm text-rose-200 space-y-3">
                <p className="font-medium text-white">Kamera Tidak Aktif</p>
                <p className="text-xs text-slate-300 leading-relaxed max-w-sm">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => setRetryToken((t) => t + 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-white rounded-md hover:bg-slate-100 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Coba Buka Kamera Lagi
                </button>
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
              <div className="flex items-start gap-2 font-medium min-w-0">
                {lastScanned.outcome === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <span className="break-words">{lastScanned.message}</span>
              </div>
              {lastScanned.courier && (
                <div className="space-y-1.5 pt-1.5 border-t border-current/15 text-[11px]">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="block opacity-70">Ekspedisi</span>
                      <strong className="font-semibold">
                        {lastScanned.courier} ({getCourierTheme(lastScanned.courier).codePrefix})
                      </strong>
                    </div>
                    <div>
                      <span className="block opacity-70">Nama Pelanggan</span>
                      <strong className="font-semibold truncate block">
                        {lastScanned.recipientName || 'Pelanggan'}
                      </strong>
                    </div>
                    <div>
                      <span className="block opacity-70">Berat</span>
                      <strong className="font-semibold font-mono">
                        {formatWeightLabel(lastScanned.weightGrams)}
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
                  {(lastScanned.isEnrichingLabel || lastScanned.labelEnriched) && (
                    <p className="text-[10px] opacity-80">
                      {lastScanned.isEnrichingLabel
                        ? 'Membaca nama pelanggan & berat dari label...'
                        : 'Nama pelanggan & berat otomatis diterapkan dari label resi.'}
                    </p>
                  )}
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
