import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eraser,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Printer,
  ScanFace,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  HandoverManifest,
  PackedOrder,
  PaymentType,
  formatCurrencyId,
  formatTimeShort,
  formatWeightLabel,
  getCourierTheme,
  getOrderPaymentType,
} from '../types/packing';
import { exportManifestToXlsx } from '../utils/excel';
import { playErrorBeep } from '../utils/audio';

interface CourierHandoverViewProps {
  manifests: HandoverManifest[];
  orders: PackedOrder[];
  activeManifestId: string | null;
  soundEnabled?: boolean;
  onSelectManifest: (manifestId: string) => void;
  onCourierScan: (
    manifestId: string,
    rawCode: string
  ) => {
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    trackingNumber?: string;
    courier?: string;
    recipientName?: string;
    weightGrams?: number;
    paymentType?: PaymentType;
    codAmount?: number;
  };
  onVerifyAllInManifest: (manifestId: string) => void;
  onSaveSignature: (
    manifestId: string,
    signatureDataUrl: string | null,
    role?: 'courier' | 'packer'
  ) => void;
  onUpdateManifest: (
    manifestId: string,
    patch: Partial<
      Pick<
        HandoverManifest,
        'courierService' | 'courierPersonName' | 'courierPhone' | 'vehiclePlate' | 'packerName'
      >
    >
  ) => void;
  onCompleteManifest: (manifestId: string) => void;
  onReopenManifest: (manifestId: string) => void;
  onOpenBarcodeCameraForCourier: () => void;
  onOpenCameraForCourier: () => void;
  onPrintManifest: (manifest: HandoverManifest) => void;
  onImportManifestJson: (file: File) => void;
  onExportManifestJson: (manifest: HandoverManifest) => void;
  onRequestNewManifest: () => void;
}

export function CourierHandoverView({
  manifests,
  orders,
  activeManifestId,
  soundEnabled = true,
  onSelectManifest,
  onCourierScan,
  onVerifyAllInManifest,
  onSaveSignature,
  onUpdateManifest,
  onCompleteManifest,
  onReopenManifest,
  onOpenBarcodeCameraForCourier,
  onOpenCameraForCourier,
  onPrintManifest,
  onImportManifestJson,
  onExportManifestJson,
  onRequestNewManifest,
}: CourierHandoverViewProps) {
  const [scanInput, setScanInput] = useState('');
  const [scanResult, setScanResult] = useState<{
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    trackingNumber?: string;
    courier?: string;
    recipientName?: string;
    weightGrams?: number;
    paymentType?: PaymentType;
    codAmount?: number;
  } | null>(null);
  const [flashTracking, setFlashTracking] = useState<string | null>(null);
  const [packerError, setPackerError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [autoVerifyHandedOver, setAutoVerifyHandedOver] = useState(true);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const packerInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const packerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeDrawingRoleRef = useRef<'courier' | 'packer' | null>(null);

  const activeManifest = useMemo(() => {
    if (activeManifestId) {
      const found = manifests.find((m) => m.id === activeManifestId);
      if (found) return found;
    }
    return manifests.find((m) => m.status === 'open') ?? manifests[0] ?? null;
  }, [manifests, activeManifestId]);

  const manifestOrders = useMemo(() => {
    if (!activeManifest) return [];
    const orderIdSet = new Set(activeManifest.orderIds);
    return orders.filter((o) => orderIdSet.has(o.id));
  }, [activeManifest, orders]);

  const scannedTrackingSet = useMemo(
    () => new Set(activeManifest?.scannedTrackingNumbers ?? []),
    [activeManifest?.scannedTrackingNumbers]
  );

  const filteredManifestOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return manifestOrders;
    return manifestOrders.filter(
      (o) =>
        o.trackingNumber.toLowerCase().includes(q) ||
        o.recipientName.toLowerCase().includes(q) ||
        o.orderRef.toLowerCase().includes(q) ||
        o.itemSummary.toLowerCase().includes(q) ||
        o.courier.toLowerCase().includes(q)
    );
  }, [manifestOrders, searchQuery]);

  const { verifiedCount, unverifiedTrackingCount, totalWeightKg, codCount, nonCodCount } =
    useMemo(() => {
      if (!activeManifest) {
        return {
          verifiedCount: 0,
          unverifiedTrackingCount: 0,
          totalWeightKg: '0.00',
          codCount: 0,
          nonCodCount: 0,
        };
      }
      let verified = 0;
      let unverifiedTracking = 0;
      let grams = 0;
      let cod = 0;
      let nonCod = 0;
      const isCompleted = activeManifest.status === 'completed';

      for (const o of manifestOrders) {
        const isScanned = scannedTrackingSet.has(o.trackingNumber);
        if (isCompleted || o.status === 'handed_over' || isScanned) {
          verified += 1;
        }
        if (!isScanned) {
          unverifiedTracking += 1;
        }
        grams += o.weightGrams || 0;
        if (getOrderPaymentType(o) === 'cod') {
          cod += 1;
        } else {
          nonCod += 1;
        }
      }

      return {
        verifiedCount: verified,
        unverifiedTrackingCount: unverifiedTracking,
        totalWeightKg: (grams / 1000).toFixed(2),
        codCount: cod,
        nonCodCount: nonCod,
      };
    }, [activeManifest, manifestOrders, scannedTrackingSet]);

  const hasHandedOverTrigger = useMemo(() => {
    if (!activeManifest) return false;
    return (
      Boolean(activeManifest.courierFacePhotoUrl) ||
      Boolean(activeManifest.signatureDataUrl) ||
      activeManifest.courierPersonName.trim().length > 0 ||
      manifestOrders.some((o) => o.status === 'handed_over')
    );
  }, [activeManifest, manifestOrders]);

  useEffect(() => {
    if (
      autoVerifyHandedOver &&
      activeManifest &&
      activeManifest.status === 'open' &&
      unverifiedTrackingCount > 0 &&
      hasHandedOverTrigger
    ) {
      onVerifyAllInManifest(activeManifest.id);
    }
    // Intentionally omit activeManifest.courierPersonName keystroke churn; fires on manifest open, toggle, face/TTD, or handed_over change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoVerifyHandedOver,
    activeManifest?.id,
    activeManifest?.status,
    activeManifest?.courierFacePhotoUrl,
    activeManifest?.signatureDataUrl,
    unverifiedTrackingCount,
  ]);

  useEffect(() => {
    scanInputRef.current?.focus();
  }, [activeManifest?.id]);

  const flashTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const triggerCourierScanRef = useRef<(code: string) => void>(() => {});
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = 0;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        activeEl?.isContentEditable
      ) {
        return;
      }

      const now = Date.now();
      const gap = now - lastKeyTime;
      if (gap > 350) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.trim().length >= 4 && gap <= 350) {
          e.preventDefault();
          e.stopPropagation();
          const code = buffer.trim();
          buffer = '';
          triggerCourierScanRef.current(code);
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
  }, []);

  // Restore saved signatures onto canvases when switching manifests
  useEffect(() => {
    const drawSaved = (canvas: HTMLCanvasElement | null, dataUrl: string | null | undefined) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (dataUrl) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        };
        img.src = dataUrl;
      }
    };
    drawSaved(canvasRef.current, activeManifest?.signatureDataUrl);
    drawSaved(packerCanvasRef.current, activeManifest?.packerSignatureDataUrl);
  }, [activeManifest?.id, activeManifest?.signatureDataUrl, activeManifest?.packerSignatureDataUrl]);

  const triggerCourierScan = (code: string) => {
    if (!activeManifest) return;
    if (activeManifest.status === 'completed') {
      playErrorBeep(soundEnabled);
      setScanResult({
        outcome: 'error',
        message:
          'Manifest ini sudah selesai dan terkunci. Klik "Buka Kembali Manifest" jika ingin melakukan verifikasi ulang.',
      });
      return;
    }
    if (!code.trim()) {
      if (manifestOrders.length === 0) {
        playErrorBeep(soundEnabled);
        setScanResult({
          outcome: 'error',
          message: 'Belum ada paket di dalam manifest ini.',
        });
        scanInputRef.current?.focus();
        return;
      }
      if (unverifiedTrackingCount > 0) {
        onVerifyAllInManifest(activeManifest.id);
        setScanResult({
          outcome: 'success',
          message: `${unverifiedTrackingCount} paket dalam manifest berhasil diverifikasi.`,
        });
      } else {
        setScanResult({
          outcome: 'success',
          message: `Semua ${manifestOrders.length} paket pada manifest ini sudah terverifikasi kurir.`,
        });
      }
      scanInputRef.current?.focus();
      return;
    }
    const res = onCourierScan(activeManifest.id, code);
    setScanResult({
      outcome: res.outcome,
      message: res.message,
      trackingNumber: res.trackingNumber,
      courier: res.courier,
      recipientName: res.recipientName,
      weightGrams: res.weightGrams,
      paymentType: res.paymentType,
      codAmount: res.codAmount,
    });
    setScanInput('');
    if (res.trackingNumber) {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      setFlashTracking(res.trackingNumber);
      flashTimerRef.current = window.setTimeout(() => setFlashTracking(null), 1500);
    }
    scanInputRef.current?.focus();
  };
  triggerCourierScanRef.current = triggerCourierScan;

  const getPointerPos = (
    canvas: HTMLCanvasElement,
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (
    role: 'courier' | 'packer',
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (!activeManifest || activeManifest.status === 'completed') return;
    const canvas = role === 'packer' ? packerCanvasRef.current : canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    activeDrawingRoleRef.current = role;
    const pos = getPointerPos(canvas, e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  };

  const handlePointerMove = (
    role: 'courier' | 'packer',
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (activeDrawingRoleRef.current !== role) return;
    const canvas = role === 'packer' ? packerCanvasRef.current : canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pos = getPointerPos(canvas, e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = (role: 'courier' | 'packer') => {
    if (activeDrawingRoleRef.current !== role || !activeManifest) return;
    activeDrawingRoleRef.current = null;
    const canvas = role === 'packer' ? packerCanvasRef.current : canvasRef.current;
    if (canvas) {
      onSaveSignature(activeManifest.id, canvas.toDataURL('image/png'), role);
    }
  };

  const clearSignature = (role: 'courier' | 'packer') => {
    if (!activeManifest) return;
    const canvas = role === 'packer' ? packerCanvasRef.current : canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    onSaveSignature(activeManifest.id, null, role);
  };

  const progressPct =
    manifestOrders.length > 0
      ? Math.round((verifiedCount / manifestOrders.length) * 100)
      : 0;

  return (
    <div className="space-y-4">
      {/* Top Manifest Selector & Transfer Bar */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="w-full sm:w-auto">
            <label htmlFor="manifest-select" className="block text-xs font-medium text-slate-500 mb-1">
              Pilih Manifest Serah Terima Aktif
            </label>
            <select
              id="manifest-select"
              value={activeManifest?.id ?? ''}
              onChange={(e) => onSelectManifest(e.target.value)}
              className="h-9 w-full sm:min-w-[280px] px-3 text-sm font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {manifests.length === 0 ? (
                <option value="">Belum ada manifest</option>
              ) : (
                manifests.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} — {m.courierService} ({m.courierPersonName || 'Kurir belum diisi'}) ·{' '}
                    {m.status === 'completed' ? 'Selesai' : 'Menunggu Scan'}
                  </option>
                ))
              )}
            </select>
          </div>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportManifestJson(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileUp className="h-3.5 w-3.5" />
            Impor Manifest (.json)
          </button>

          {activeManifest && (
            <>
              <button
                type="button"
                onClick={() => onExportManifestJson(activeManifest)}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" />
                Kirim ke Perangkat Kurir
              </button>
              <button
                type="button"
                onClick={() => exportManifestToXlsx(activeManifest, orders)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  activeManifest.status === 'completed' ||
                  (manifestOrders.length > 0 && verifiedCount === manifestOrders.length)
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                    : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Simpan Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => onPrintManifest(activeManifest)}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak Surat Jalan
              </button>
            </>
          )}
        </div>
      </div>

      {/* Quick Switch Open Manifests Per Expedition */}
      {manifests.some((m) => m.status === 'open') && (
        <div className="border border-slate-200 bg-white rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700 mr-1">Manifest Aktif:</span>
          {manifests
            .filter((m) => m.status === 'open')
            .map((m) => {
              const theme = getCourierTheme(m.courierService);
              const isCurrent = activeManifest?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectManifest(m.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border font-medium transition-colors whitespace-nowrap ${
                    isCurrent
                      ? `${theme.cellBg} ${theme.border} ${theme.text}`
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-mono">{m.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{m.courierService}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums opacity-85">
                    {m.scannedTrackingNumbers.length}/{m.orderIds.length}
                  </span>
                </button>
              );
            })}
        </div>
      )}

      {!activeManifest ? (
        <div className="border border-slate-200 bg-white rounded-lg p-12 text-center space-y-3">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-300" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              Belum Ada Manifest Serah Terima Kurir
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Pilih pesanan yang sudah di-packing dari Spreadsheet Packing untuk membuat Manifest Serah Terima, atau impor file manifest (.json) dari komputer gudang.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onRequestNewManifest}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
            >
              Buat Manifest Baru Sekarang
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left 8 cols: Courier Scan Bar + Checklist Grid */}
          <div className="xl:col-span-8 space-y-3">
            {/* Courier Scanner Input */}
            <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-3">
              {/* Distinct Expedition Banner */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2 text-xs ${
                  getCourierTheme(activeManifest.courierService).cellBg
                } ${getCourierTheme(activeManifest.courierService).border} ${
                  getCourierTheme(activeManifest.courierService).text
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">
                    Ekspedisi Manifest: {activeManifest.courierService}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold">
                    {getCourierTheme(activeManifest.courierService).codePrefix}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium">{activeManifest.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Kurir: <strong>{activeManifest.courierPersonName || 'Belum diisi'}</strong>
                  </span>
                  {activeManifest.vehiclePlate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeManifest.vehiclePlate}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">
                    {activeManifest.status === 'completed'
                      ? 'Serah Terima Selesai (Terkunci)'
                      : 'Menunggu Scan Kurir'}
                  </span>
                  {activeManifest.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => onReopenManifest(activeManifest.id)}
                      className="px-2 py-0.5 text-[11px] font-medium bg-white border border-slate-300 text-slate-800 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Buka Kembali
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[240px]">
                  <Barcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-700" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    disabled={activeManifest.status === 'completed'}
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        triggerCourierScan(scanInput);
                      }
                    }}
                    placeholder={
                      activeManifest.status === 'completed'
                        ? 'Manifest sudah selesai. Klik "Buka Kembali" untuk verifikasi ulang.'
                        : 'Ketik / scan barcode resi, atau langsung klik Verifikasi...'
                    }
                    className="w-full h-11 pl-9 pr-28 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => triggerCourierScan(scanInput)}
                    title={
                      activeManifest.status === 'completed'
                        ? 'Manifest sudah selesai dan terkunci'
                        : scanInput.trim()
                          ? 'Verifikasi nomor resi ini'
                          : 'Klik untuk verifikasi paket pada manifest ini'
                    }
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 z-10 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      activeManifest.status === 'completed'
                        ? 'bg-slate-300 text-slate-600 hover:bg-slate-300'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    Verifikasi
                  </button>
                </div>

                <button
                  type="button"
                  disabled={activeManifest.status === 'completed'}
                  onClick={onOpenBarcodeCameraForCourier}
                  className="inline-flex items-center gap-1.5 h-11 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="h-4 w-4 text-blue-700" />
                  Kamera Barcode
                </button>

                <button
                  type="button"
                  disabled={activeManifest.status === 'completed'}
                  onClick={onOpenCameraForCourier}
                  className="inline-flex items-center gap-1.5 h-11 px-3.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <ScanFace className="h-4 w-4 text-emerald-700" />
                  Scan Wajah Kurir
                </button>
              </div>

              {scanResult && (
                <div
                  className={`rounded-md border px-3.5 py-2.5 text-xs space-y-2 ${
                    scanResult.outcome === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : scanResult.outcome === 'duplicate'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    {scanResult.outcome === 'success' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                    )}
                    <span>{scanResult.message}</span>
                  </div>
                  {scanResult.courier && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-current/15 text-[11px]">
                      <div>
                        <span className="block opacity-70">No. Resi</span>
                        <strong className="font-mono font-semibold">
                          {scanResult.trackingNumber || '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="block opacity-70">Ekspedisi</span>
                        <strong className="font-semibold">
                          {scanResult.courier} ({getCourierTheme(scanResult.courier).codePrefix})
                        </strong>
                      </div>
                      <div>
                        <span className="block opacity-70">Nama Pelanggan</span>
                        <strong className="font-semibold truncate block">
                          {scanResult.recipientName || '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="block opacity-70">Berat</span>
                        <strong className="font-semibold font-mono">
                          {formatWeightLabel(scanResult.weightGrams)}
                        </strong>
                      </div>
                      <div>
                        <span className="block opacity-70">Pembayaran</span>
                        <strong className="font-semibold">
                          {scanResult.paymentType === 'cod'
                            ? scanResult.codAmount && scanResult.codAmount > 0
                              ? `COD · Rp ${scanResult.codAmount.toLocaleString('id-ID')}`
                              : 'COD'
                            : scanResult.paymentType === 'non_cod'
                              ? 'Non-COD'
                              : '—'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Progress Bar & Auto-Verify Toggle */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="text-slate-600">
                    Progres Verifikasi Kurir:{' '}
                    <strong className="text-slate-900 font-mono">
                      {verifiedCount} / {manifestOrders.length}
                    </strong>{' '}
                    paket ({progressPct}%)
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoVerifyHandedOver}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setAutoVerifyHandedOver(next);
                          if (
                            next &&
                            activeManifest.status === 'open' &&
                            unverifiedTrackingCount > 0 &&
                            hasHandedOverTrigger
                          ) {
                            onVerifyAllInManifest(activeManifest.id);
                          }
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>Otomatis Verifikasi Diserahkan</span>
                    </label>
                    <span className="text-slate-500 font-mono">Total Berat: {totalWeightKg} kg</span>
                    {activeManifest.status === 'open' && verifiedCount < manifestOrders.length && (
                      <button
                        type="button"
                        onClick={() => onVerifyAllInManifest(activeManifest.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded hover:bg-emerald-100 transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verifikasi Semua ({manifestOrders.length - verifiedCount})
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Search Bar for Manifest Checklist */}
            <div className="border border-slate-200 bg-white rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari no. resi, no. pesanan, penerima, atau isi paket..."
                  className="w-full h-9 pl-9 pr-8 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                Menampilkan {filteredManifestOrders.length} / {manifestOrders.length} paket
              </span>
            </div>

            {/* Excel-style Checklist Table for Courier */}
            <div className="border border-slate-300 bg-white rounded-lg overflow-hidden">
              <div className="sheet-scroll overflow-x-auto max-h-[460px]">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300 text-xs font-semibold text-slate-700">
                    <tr>
                      <th className="border-r border-slate-300 px-3 py-2 text-center w-10">No</th>
                      <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Tanggal</th>
                      <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">No. Resi / Barcode</th>
                      <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">No. Pesanan</th>
                      <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Keterangan Kurir</th>
                      <th className="border-r border-slate-300 px-3 py-2 text-right whitespace-nowrap">Qty</th>
                      <th className="border-r border-slate-300 px-3 py-2 text-right whitespace-nowrap">Berat</th>
                      <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Penerima &amp; Isi</th>
                      <th className="border-r border-slate-300 px-3 py-2 text-right whitespace-nowrap">COD / Non-COD</th>
                      <th className="px-3 py-2 whitespace-nowrap">Waktu Scan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredManifestOrders.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-xs text-slate-500">
                          {searchQuery
                            ? `Tidak ada paket yang cocok dengan "${searchQuery}".`
                            : 'Belum ada paket dalam manifest ini.'}
                        </td>
                      </tr>
                    ) : (
                      filteredManifestOrders.map((order, idx) => {
                        const isVerified =
                          activeManifest.status === 'completed' ||
                          order.status === 'handed_over' ||
                          scannedTrackingSet.has(order.trackingNumber);
                        const isFlashing = flashTracking === order.trackingNumber;
                        return (
                          <tr
                            key={order.id}
                            className={`transition-colors ${
                              isFlashing
                                ? 'bg-emerald-100'
                                : isVerified
                                  ? 'bg-emerald-50/40'
                                  : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <td className="border-r border-slate-200 px-3 py-2 text-center font-mono text-xs text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                              {formatTimeShort(order.packedAt)}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 font-mono font-medium text-slate-900 whitespace-nowrap">
                              {order.trackingNumber}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {order.orderRef}
                            </td>
                            <td
                              className={`border-r border-slate-200 px-3 py-2 text-xs font-medium whitespace-nowrap ${
                                isVerified
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-amber-50/70 text-amber-800'
                              }`}
                            >
                              {isVerified ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                                  Terverifikasi Kurir
                                </span>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-amber-700" />
                                    Menunggu Scan
                                  </span>
                                  {activeManifest.status === 'open' && (
                                    <button
                                      type="button"
                                      onClick={() => triggerCourierScan(order.trackingNumber)}
                                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors"
                                      title="Verifikasi paket ini sekarang"
                                    >
                                      Verifikasi
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 font-mono text-xs text-right tabular-nums text-slate-800 whitespace-nowrap">
                              {order.qty}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 font-mono text-xs text-right tabular-nums text-slate-700 whitespace-nowrap">
                              {formatWeightLabel(order.weightGrams)}
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2">
                              <div className="font-medium text-slate-800 truncate max-w-[180px]">
                                {order.recipientName}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[180px]">
                                {order.itemSummary}
                              </div>
                            </td>
                            <td
                              className={`border-r border-slate-200 px-3 py-2 text-xs text-right tabular-nums whitespace-nowrap ${
                                getOrderPaymentType(order) === 'cod'
                                  ? 'bg-amber-50/70 font-mono font-semibold text-amber-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              {getOrderPaymentType(order) === 'cod'
                                ? order.codAmount > 0
                                  ? `COD · ${formatCurrencyId(order.codAmount)}`
                                  : 'COD'
                                : 'Non-COD'}
                            </td>
                            <td className="px-3 py-2 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                              {formatTimeShort(order.handedOverAt)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right 4 cols: Courier Signature & Handover Confirmation */}
          <div className="xl:col-span-4 xl:sticky xl:top-20 border border-slate-200 bg-white rounded-lg p-4 space-y-4">
            <div className="space-y-1 border-b border-slate-200 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">Berita Acara Serah Terima</h3>
              <p className="text-xs text-slate-500">
                Pastikan seluruh paket sudah di-scan oleh kurir sebelum menandatangani serah terima.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status Paket</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {verifiedCount} dari {manifestOrders.length} ter-scan
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Pembayaran</span>
                <span className="font-mono text-slate-800 tabular-nums">
                  <span className="font-semibold text-amber-700">COD: {codCount}</span>
                  {' · '}
                  <span className="text-slate-600">Non-COD: {nonCodCount}</span>
                </span>
              </div>

              <div className="space-y-1">
                <label htmlFor="handover-courier-person" className="block text-slate-600 font-medium">
                  Nama Kurir Penerima
                </label>
                <input
                  id="handover-courier-person"
                  type="text"
                  disabled={activeManifest.status === 'completed'}
                  value={activeManifest.courierPersonName}
                  onChange={(e) =>
                    onUpdateManifest(activeManifest.id, { courierPersonName: e.target.value })
                  }
                  onBlur={(e) => {
                    if (
                      autoVerifyHandedOver &&
                      activeManifest.status === 'open' &&
                      unverifiedTrackingCount > 0 &&
                      e.target.value.trim().length > 0
                    ) {
                      onVerifyAllInManifest(activeManifest.id);
                    }
                  }}
                  placeholder="Isi nama kurir penjemput..."
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="handover-courier-phone" className="block text-slate-600 font-medium mb-1">
                    No. HP Kurir
                  </label>
                  <input
                    id="handover-courier-phone"
                    type="text"
                    disabled={activeManifest.status === 'completed'}
                    value={activeManifest.courierPhone}
                    onChange={(e) =>
                      onUpdateManifest(activeManifest.id, { courierPhone: e.target.value })
                    }
                    placeholder="08xx..."
                    className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="handover-vehicle-plate" className="block text-slate-600 font-medium mb-1">
                    Plat Armada
                  </label>
                  <input
                    id="handover-vehicle-plate"
                    type="text"
                    disabled={activeManifest.status === 'completed'}
                    value={activeManifest.vehiclePlate}
                    onChange={(e) =>
                      onUpdateManifest(activeManifest.id, {
                        vehiclePlate: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="B 1234 XY"
                    className="w-full h-8 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* Courier Face Verification Block */}
            <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Verifikasi Wajah Kurir</span>
                {activeManifest.courierFacePhotoUrl ? (
                  <span className="text-[11px] font-medium text-emerald-700">
                    Terverifikasi · {formatTimeShort(activeManifest.courierFaceVerifiedAt ?? null)}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Belum discan</span>
                )}
              </div>

              {activeManifest.courierFacePhotoUrl ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={activeManifest.courierFacePhotoUrl}
                      alt="Foto verifikasi wajah kurir"
                      className="h-14 w-14 rounded-md object-cover border border-emerald-300 shrink-0"
                    />
                    <div className="text-xs min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {activeManifest.courierPersonName || 'Kurir Penjemput'}
                      </p>
                      <p className="text-[11px] text-slate-500">Bukti foto serah terima paket</p>
                    </div>
                  </div>
                  {activeManifest.status === 'open' && (
                    <button
                      type="button"
                      onClick={onOpenCameraForCourier}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 shrink-0"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Scan Ulang
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={activeManifest.status === 'completed'}
                  onClick={onOpenCameraForCourier}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 disabled:opacity-40 transition-colors"
                >
                  <ScanFace className="h-4 w-4 text-emerald-700" />
                  Buka Kamera Scan Wajah Kurir
                </button>
              )}
            </div>

            {/* Dual Digital Signature Canvases */}
            <div className="space-y-3">
              {/* 1. Yang Menyerahkan (Petugas Gudang) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Tanda Tangan Penyerahan (Petugas Gudang)
                  </span>
                  {activeManifest.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => clearSignature('packer')}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900"
                    >
                      <Eraser className="h-3 w-3" />
                      Ulangi
                    </button>
                  )}
                </div>
                <div className="border border-slate-300 rounded-md bg-slate-50 overflow-hidden">
                  <canvas
                    ref={packerCanvasRef}
                    width={360}
                    height={110}
                    onPointerDown={(e) => handlePointerDown('packer', e)}
                    onPointerMove={(e) => handlePointerMove('packer', e)}
                    onPointerUp={() => handlePointerUp('packer')}
                    className="w-full h-[110px] touch-none cursor-crosshair block"
                  />
                </div>
              </div>

              {/* 2. Penerima (Kurir Ekspedisi) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Tanda Tangan Penerima (Kurir)
                  </span>
                  {activeManifest.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => clearSignature('courier')}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900"
                    >
                      <Eraser className="h-3 w-3" />
                      Ulangi
                    </button>
                  )}
                </div>
                <div className="border border-slate-300 rounded-md bg-slate-50 overflow-hidden">
                  <canvas
                    ref={canvasRef}
                    width={360}
                    height={110}
                    onPointerDown={(e) => handlePointerDown('courier', e)}
                    onPointerMove={(e) => handlePointerMove('courier', e)}
                    onPointerUp={() => handlePointerUp('courier')}
                    className="w-full h-[110px] touch-none cursor-crosshair block"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Tanda tangan langsung dengan mouse atau layar sentuh.
                </p>
              </div>
            </div>

            {/* Officer / Packer Name filled after scan & signature */}
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="handover-packer-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Petugas (Isi setelah scan &amp; tanda tangan)
              </label>
              <input
                ref={packerInputRef}
                id="handover-packer-name"
                type="text"
                disabled={activeManifest.status === 'completed'}
                value={activeManifest.packerName}
                onChange={(e) => {
                  if (packerError) setPackerError(null);
                  onUpdateManifest(activeManifest.id, { packerName: e.target.value });
                }}
                placeholder="Ketik nama petugas setelah selesai scan & TTD..."
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 placeholder:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100 disabled:text-slate-600"
              />
              {packerError && (
                <p className="text-[11px] font-medium text-rose-700">{packerError}</p>
              )}
            </div>

            {activeManifest.status === 'open' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!activeManifest.packerName.trim()) {
                      setPackerError('Isi nama petugas terlebih dahulu setelah selesai scan dan tanda tangan.');
                      packerInputRef.current?.focus();
                      return;
                    }
                    onCompleteManifest(activeManifest.id);
                  }}
                  disabled={manifestOrders.length === 0}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {verifiedCount === manifestOrders.length
                    ? 'Selesaikan Serah Terima Kurir'
                    : `Selesaikan & Verifikasi Otomatis (${manifestOrders.length} Paket)`}
                </button>
                {manifestOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeManifest.packerName.trim()) {
                        setPackerError('Isi nama petugas terlebih dahulu setelah selesai scan dan tanda tangan.');
                        packerInputRef.current?.focus();
                        return;
                      }
                      const completedSnapshot: HandoverManifest = {
                        ...activeManifest,
                        scannedTrackingNumbers: Array.from(
                          new Set([
                            ...activeManifest.scannedTrackingNumbers,
                            ...manifestOrders.map((o) => o.trackingNumber),
                          ])
                        ),
                        status: 'completed',
                        completedAt: new Date().toISOString(),
                      };
                      onCompleteManifest(activeManifest.id);
                      exportManifestToXlsx(completedSnapshot, orders);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 transition-colors"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                    Selesaikan &amp; Simpan Excel (.xlsx)
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-2.5">
                <div className="space-y-1">
                  <p className="font-semibold">Manifest Telah Diserahkan</p>
                  <p className="text-emerald-700 font-mono tabular-nums">
                    Ditutup pada: {formatTimeShort(activeManifest.completedAt)}
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => exportManifestToXlsx(activeManifest, orders)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Simpan File Serah Terima (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => onReopenManifest(activeManifest.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                  >
                    Buka Kembali Manifest (Edit / Verifikasi Ulang)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
