import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COURIER_CODE_GUIDE,
  CourierCode,
  MANIFEST_GROUP_JNE,
  MANIFEST_GROUP_SHOPEE,
  OrderStatus,
  PackedOrder,
  PaymentType,
  ScanLogEntry,
  formatCurrencyId,
  formatPackingDateParts,
  formatTimeShort,
  formatWeightLabel,
  fromDatetimeLocalValue,
  getCourierTheme,
  getOrderPaymentType,
  parseWeightToGrams,
  toDatetimeLocalValue,
} from '../types/packing';
import {
  copyOrdersAsTsv,
  downloadImportTemplateXlsx,
  downloadSvgElementAsFile,
  downloadSvgElementAsPng,
  exportHandedOverOrdersToXlsx,
  exportOrdersToCsv,
  exportOrdersToXlsx,
  parseImportedSpreadsheet,
  parsePastedExcelRows,
} from '../utils/excel';
import { BarcodeSvg } from './BarcodeSvg';
import { CourierManagerModal } from './CourierManagerModal';
import { playErrorBeep } from '../utils/audio';
import { analyzeShippingLabelImage, fileToCompressedBase64 } from '../utils/labelVision';

interface ExcelPackingGridProps {
  orders: PackedOrder[];
  couriers: string[];
  autoFocusScanner: boolean;
  soundEnabled?: boolean;
  packingLockMode: string;
  activeLockedCourier: string | null;
  onChangePackingLockMode: (mode: string) => void;
  onResetAutoLock: () => void;
  recentLogs: ScanLogEntry[];
  onScanBarcode: (
    rawCode: string,
    scanDefaults?: {
      recipientName?: string;
      weightGrams?: number;
      defaultWeightGrams?: number;
      itemSummary?: string;
      paymentType?: PaymentType;
      codAmount?: number;
      bypassCourierLock?: boolean;
      switchLockToScanned?: boolean;
    }
  ) => {
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    orderId?: string;
    trackingNumber?: string;
    courier?: string;
    expectedCourier?: string;
    rejectedDifferentCourier?: boolean;
    recipientName?: string;
    weightGrams?: number;
    paymentType?: PaymentType;
    codAmount?: number;
  };
  onAddBlankRow: (count?: number) => void;
  onUpdateOrder: (id: string, patch: Partial<PackedOrder>) => void;
  onBulkImportOrders: (rows: Partial<PackedOrder>[]) => number;
  onDeleteOrders: (ids: string[]) => void;
  onClearAllOrders: () => void;
  onOpenCamera: () => void;
  onStartHandoverFromSelection: (selectedIds: string[]) => void;
  onStartHandoverForCourier: (courierFilter: string) => void;
  onSaveCouriers: (nextCouriers: string[], renameMap?: { from: string; to: string }) => void;
}

type EditableField =
  | 'packedAt'
  | 'trackingNumber'
  | 'orderRef'
  | 'courier'
  | 'qty'
  | 'weightGrams'
  | 'recipientName'
  | 'itemSummary'
  | 'codAmount'
  | 'notes';

const COLUMNS: { key: EditableField | 'status' | 'manifest'; letter: string; label: string; width: string; align?: 'right' | 'left' }[] = [
  { key: 'packedAt', letter: 'A', label: 'Tanggal', width: 'min-w-[148px]' },
  { key: 'trackingNumber', letter: 'B', label: 'No. Resi / Barcode', width: 'min-w-[185px]' },
  { key: 'orderRef', letter: 'C', label: 'No. Pesanan', width: 'min-w-[130px]' },
  { key: 'courier', letter: 'D', label: 'Ekspedisi', width: 'min-w-[145px]' },
  { key: 'status', letter: 'E', label: 'Keterangan Packing', width: 'min-w-[195px]' },
  { key: 'qty', letter: 'F', label: 'Qty', width: 'w-[70px] min-w-[70px]', align: 'right' },
  { key: 'weightGrams', letter: 'G', label: 'Berat', width: 'w-[116px] min-w-[116px]', align: 'right' },
  { key: 'recipientName', letter: 'H', label: 'Penerima', width: 'min-w-[155px]' },
  { key: 'itemSummary', letter: 'I', label: 'Isi Paket / SKU', width: 'min-w-[205px]' },
  { key: 'codAmount', letter: 'J', label: 'COD / Non-COD', width: 'min-w-[145px]', align: 'right' },
  { key: 'manifest', letter: 'K', label: 'Manifest & Kurir', width: 'min-w-[175px]' },
  { key: 'notes', letter: 'L', label: 'Catatan', width: 'min-w-[165px]' },
];

const DEFAULT_PAGE_SIZE = 100;

export function ExcelPackingGrid({
  orders,
  couriers,
  autoFocusScanner,
  soundEnabled = true,
  packingLockMode,
  activeLockedCourier,
  onChangePackingLockMode,
  onResetAutoLock,
  recentLogs,
  onScanBarcode,
  onAddBlankRow,
  onUpdateOrder,
  onBulkImportOrders,
  onDeleteOrders,
  onClearAllOrders,
  onOpenCamera,
  onStartHandoverFromSelection,
  onStartHandoverForCourier,
  onSaveCouriers,
}: ExcelPackingGridProps) {
  const courierChoices = couriers;
  const [isCourierManagerOpen, setIsCourierManagerOpen] = useState(false);
  const [scannerInput, setScannerInput] = useState('');
  const [scanDefaultPayment, setScanDefaultPayment] = useState<PaymentType>('non_cod');
  const [scanDefaultWeightGrams, setScanDefaultWeightGrams] = useState<number>(500);
  const [isAnalyzingPastedLabel, setIsAnalyzingPastedLabel] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [courierFilter, setCourierFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<number | 'all'>(DEFAULT_PAGE_SIZE);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeCell, setActiveCell] = useState<{ rowId: string; col: EditableField } | null>(null);
  const [editingCell, setEditingCell] = useState<{ rowId: string; col: EditableField } | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const [flashRowId, setFlashRowId] = useState<string | null>(null);
  const [flashOutcome, setFlashOutcome] = useState<'success' | 'duplicate' | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<{
    outcome: 'success' | 'duplicate' | 'error';
    message: string;
    orderId?: string;
    code?: string;
    rawScannedInput?: string;
    courier?: string;
    expectedCourier?: string;
    rejectedDifferentCourier?: boolean;
    recipientName?: string;
    weightGrams?: number;
    paymentType?: PaymentType;
    codAmount?: number;
    previousCourier?: string;
    isDifferentCourier?: boolean;
  } | null>(null);
  const lastScannedCourierRef = useRef<string | null>(null);
  const [barcodePreviewOrder, setBarcodePreviewOrder] = useState<PackedOrder | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [showCodeGuide, setShowCodeGuide] = useState(false);

  const scannerInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeBoxRef = useRef<HTMLDivElement | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const flashScrollTimerRef = useRef<number | null>(null);
  const flashClearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashScrollTimerRef.current !== null) window.clearTimeout(flashScrollTimerRef.current);
      if (flashClearTimerRef.current !== null) window.clearTimeout(flashClearTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (autoFocusScanner) {
      scannerInputRef.current?.focus();
    }
  }, [autoFocusScanner]);

  const triggerScanRef = useRef<(rawCode: string) => void>(() => {});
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
          triggerScanRef.current(code);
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

  useEffect(() => {
    if (courierFilter !== 'all' && !courierChoices.includes(courierFilter)) {
      setCourierFilter('all');
    }
  }, [courierFilter, courierChoices]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (courierFilter !== 'all' && order.courier !== courierFilter) return false;
      if (paymentFilter !== 'all' && getOrderPaymentType(order) !== paymentFilter) return false;
      if (!q) return true;
      return (
        order.trackingNumber.toLowerCase().includes(q) ||
        order.orderRef.toLowerCase().includes(q) ||
        order.recipientName.toLowerCase().includes(q) ||
        order.itemSummary.toLowerCase().includes(q) ||
        (order.manifestId ?? '').toLowerCase().includes(q) ||
        order.courierName.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, courierFilter, paymentFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, courierFilter, paymentFilter, searchQuery, pageSize]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  }, [filteredOrders.length, pageSize]);

  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = pageSize === 'all' ? 0 : (safePage - 1) * pageSize;

  const paginatedOrders = useMemo(() => {
    if (pageSize === 'all') return filteredOrders;
    return filteredOrders.slice(pageStartIndex, pageStartIndex + pageSize);
  }, [filteredOrders, pageSize, pageStartIndex]);

  const stats = useMemo(() => {
    let unpacked = 0;
    let packed = 0;
    let queued = 0;
    let handedOver = 0;
    let codCount = 0;
    let nonCodCount = 0;
    let totalQty = 0;
    let totalWeightGrams = 0;
    let totalCod = 0;
    for (const o of orders) {
      if (o.status === 'unpacked') unpacked += 1;
      else if (o.status === 'packed') packed += 1;
      else if (o.status === 'queued_for_courier') queued += 1;
      else if (o.status === 'handed_over') handedOver += 1;
      if (getOrderPaymentType(o) === 'cod') codCount += 1;
      else nonCodCount += 1;
      totalQty += o.qty || 1;
      totalWeightGrams += o.weightGrams || 0;
      totalCod += o.codAmount || 0;
    }
    return {
      total: orders.length,
      unpacked,
      packed,
      queued,
      handedOver,
      codCount,
      nonCodCount,
      totalQty,
      totalWeightKg: (totalWeightGrams / 1000).toFixed(2),
      totalCod,
    };
  }, [orders]);

  const scannedOrderLive = useMemo(() => {
    if (!bannerFeedback?.orderId) return null;
    return orders.find((o) => o.id === bannerFeedback.orderId) ?? null;
  }, [bannerFeedback?.orderId, orders]);

  const packedByExpedition = useMemo(() => {
    const groups = new Map<string, { label: string; filterKey: string; count: number; sampleCourier: string }>();
    for (const o of orders) {
      if (o.status !== 'packed') continue;
      const theme = getCourierTheme(o.courier);
      let label = o.courier;
      let filterKey = o.courier;
      if (theme.group === 'Shopee') {
        label = 'Shopee (SPX/STD/ECO/Hemat)';
        filterKey = MANIFEST_GROUP_SHOPEE;
      } else if (theme.group === 'JNE') {
        label = 'JNE (Reg/YES)';
        filterKey = MANIFEST_GROUP_JNE;
      }
      const existing = groups.get(filterKey);
      if (existing) {
        existing.count += 1;
      } else {
        groups.set(filterKey, { label, filterKey, count: 1, sampleCourier: o.courier });
      }
    }
    return Array.from(groups.values());
  }, [orders]);

  const triggerScan = (
    rawCode: string,
    warnOnEmpty = false,
    extraOptions?: {
      bypassCourierLock?: boolean;
      switchLockToScanned?: boolean;
      recipientName?: string;
      weightGrams?: number;
      itemSummary?: string;
      paymentType?: PaymentType;
      codAmount?: number;
    }
  ) => {
    const cleaned = rawCode.trim();
    if (!cleaned) {
      if (warnOnEmpty) {
        playErrorBeep(soundEnabled);
        setBannerFeedback({
          outcome: 'error',
          message: 'Kolom barcode masih kosong. Scan atau ketik nomor resi lalu coba lagi.',
        });
        scannerInputRef.current?.focus();
      }
      return;
    }
    const res = onScanBarcode(cleaned, {
      recipientName: extraOptions?.recipientName,
      weightGrams: extraOptions?.weightGrams,
      defaultWeightGrams: scanDefaultWeightGrams,
      itemSummary: extraOptions?.itemSummary,
      paymentType: extraOptions?.paymentType ?? scanDefaultPayment,
      codAmount: extraOptions?.codAmount,
      bypassCourierLock: extraOptions?.bypassCourierLock,
      switchLockToScanned: extraOptions?.switchLockToScanned,
    });
    const scannedCourier = res.courier;
    const prevCourier = lastScannedCourierRef.current;
    const prevGroup = prevCourier ? getCourierTheme(prevCourier).group : null;
    const currGroup = scannedCourier ? getCourierTheme(scannedCourier).group : null;
    const isDifferentCourier =
      res.rejectedDifferentCourier ||
      Boolean(prevCourier && scannedCourier && prevGroup !== currGroup);

    if (scannedCourier && res.outcome !== 'error') {
      lastScannedCourierRef.current = scannedCourier;
    }

    setBannerFeedback({
      outcome: res.outcome,
      message: res.message,
      orderId: res.orderId,
      code: res.trackingNumber ?? cleaned.toUpperCase(),
      rawScannedInput: cleaned,
      courier: scannedCourier,
      expectedCourier: res.expectedCourier,
      rejectedDifferentCourier: res.rejectedDifferentCourier,
      recipientName: res.recipientName,
      weightGrams: res.weightGrams,
      paymentType: res.paymentType,
      codAmount: res.codAmount,
      previousCourier: prevCourier ?? undefined,
      isDifferentCourier,
    });
    setScannerInput('');
    if (res.outcome === 'success') {
      setCurrentPage(1);
      if (statusFilter !== 'all' && statusFilter !== 'packed') {
        setStatusFilter('all');
      }
      if (courierFilter !== 'all' && scannedCourier && courierFilter !== scannedCourier) {
        setCourierFilter('all');
      }
      if (paymentFilter !== 'all' && res.paymentType && paymentFilter !== res.paymentType) {
        setPaymentFilter('all');
      }
    } else if (res.orderId && pageSize !== 'all') {
      const idxInFiltered = filteredOrders.findIndex((o) => o.id === res.orderId);
      if (idxInFiltered >= 0) {
        setCurrentPage(Math.floor(idxInFiltered / pageSize) + 1);
      }
    }
    if (res.orderId) {
      if (flashScrollTimerRef.current !== null) window.clearTimeout(flashScrollTimerRef.current);
      if (flashClearTimerRef.current !== null) window.clearTimeout(flashClearTimerRef.current);
      setFlashRowId(res.orderId);
      setFlashOutcome(res.outcome === 'duplicate' ? 'duplicate' : 'success');
      flashScrollTimerRef.current = window.setTimeout(() => {
        rowRefs.current[res.orderId!]?.scrollIntoView({ block: 'nearest' });
      }, 30);
      flashClearTimerRef.current = window.setTimeout(() => {
        setFlashRowId(null);
        setFlashOutcome(null);
      }, 1500);
    }
    scannerInputRef.current?.focus();
  };
  triggerScanRef.current = triggerScan;

  const handleScannerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerScan(scannerInput);
    }
  };

  const startEditing = (order: PackedOrder, col: EditableField) => {
    setActiveCell({ rowId: order.id, col });
    setEditingCell({ rowId: order.id, col });
    if (col === 'packedAt') {
      setDraftValue(toDatetimeLocalValue(order.packedAt));
    } else {
      setDraftValue(String(order[col] ?? ''));
    }
  };

  const commitEdit = () => {
    if (!editingCell) return;
    const { rowId, col } = editingCell;
    const order = orders.find((o) => o.id === rowId);
    if (order) {
      if (col === 'packedAt') {
        const nextIso = fromDatetimeLocalValue(draftValue);
        if (nextIso) {
          onUpdateOrder(rowId, { packedAt: nextIso });
        }
      } else if (col === 'qty') {
        const val = Math.max(1, Number.parseInt(draftValue, 10) || 1);
        onUpdateOrder(rowId, { qty: val });
      } else if (col === 'weightGrams') {
        const parsedWeight = parseWeightToGrams(draftValue);
        const val = parsedWeight ?? Math.max(0, Number.parseInt(draftValue.replace(/\D/g, ''), 10) || 0);
        onUpdateOrder(rowId, { weightGrams: val });
      } else if (col === 'codAmount') {
        const val = Math.max(0, Number.parseInt(draftValue.replace(/\D/g, ''), 10) || 0);
        onUpdateOrder(rowId, { codAmount: val });
      } else if (col === 'trackingNumber') {
        const clean = draftValue.trim().toUpperCase();
        if (clean) {
          onUpdateOrder(rowId, { trackingNumber: clean });
        }
      } else if (col === 'courier') {
        onUpdateOrder(rowId, { courier: draftValue as CourierCode });
      } else {
        onUpdateOrder(rowId, { [col]: draftValue.trim() });
      }
    }
    setEditingCell(null);
  };

  const handleCellKeyDown = (e: React.KeyboardEvent, order: PackedOrder, col: EditableField) => {
    if (editingCell) {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setEditingCell(null);
      }
      return;
    }

    const editableCols: EditableField[] = [
      'packedAt',
      'trackingNumber',
      'orderRef',
      'courier',
      'qty',
      'weightGrams',
      'recipientName',
      'itemSummary',
      'codAmount',
      'notes',
    ];
    const rowIdx = filteredOrders.findIndex((o) => o.id === order.id);
    const colIdx = editableCols.indexOf(col);

    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEditing(order, col);
    } else if (e.key === 'ArrowDown' && rowIdx < filteredOrders.length - 1) {
      e.preventDefault();
      setActiveCell({ rowId: filteredOrders[rowIdx + 1].id, col });
    } else if (e.key === 'ArrowUp' && rowIdx > 0) {
      e.preventDefault();
      setActiveCell({ rowId: filteredOrders[rowIdx - 1].id, col });
    } else if (e.key === 'ArrowRight' && colIdx < editableCols.length - 1) {
      e.preventDefault();
      setActiveCell({ rowId: order.id, col: editableCols[colIdx + 1] });
    } else if (e.key === 'ArrowLeft' && colIdx > 0) {
      e.preventDefault();
      setActiveCell({ rowId: order.id, col: editableCols[colIdx - 1] });
    }
  };

  const handleGridPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editingCell) return;

    const clipboardItems = Array.from(e.clipboardData?.items ?? []);
    const pastedImageItem = clipboardItems.find((item) => item.type.startsWith('image/'));
    if (pastedImageItem) {
      const file = pastedImageItem.getAsFile();
      if (file) {
        e.preventDefault();
        setIsAnalyzingPastedLabel(true);
        void fileToCompressedBase64(file, 1280, 0.82)
          .then((payload) => analyzeShippingLabelImage(payload))
          .then((vision) => {
            if (!vision.trackingNumber) {
              playErrorBeep(soundEnabled);
              setBannerFeedback({
                outcome: 'error',
                message: 'Nomor resi tidak terbaca dari foto label yang ditempel. Coba lagi.',
              });
              return;
            }
            triggerScan(vision.trackingNumber, false, {
              recipientName: vision.recipientName || undefined,
              weightGrams: vision.weightGrams > 0 ? vision.weightGrams : undefined,
              itemSummary: vision.itemSummary || undefined,
              paymentType:
                vision.paymentType === 'cod' || vision.paymentType === 'non_cod'
                  ? vision.paymentType
                  : undefined,
              codAmount: vision.codAmount > 0 ? vision.codAmount : undefined,
            });
          })
          .catch((err) => {
            playErrorBeep(soundEnabled);
            setBannerFeedback({
              outcome: 'error',
              message:
                err instanceof Error
                  ? err.message
                  : 'Gagal membaca foto label resi dari clipboard. Coba lagi.',
            });
          })
          .finally(() => {
            setIsAnalyzingPastedLabel(false);
          });
        return;
      }
    }

    const activeTag = document.activeElement?.tagName.toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

    const text = e.clipboardData.getData('text');
    if (!text || !text.includes('\t')) return;

    e.preventDefault();
    const parsed = parsePastedExcelRows(text);
    if (parsed.length > 0) {
      const added = onBulkImportOrders(parsed);
      setBannerFeedback({
        outcome: added > 0 ? 'success' : 'duplicate',
        message:
          added > 0
            ? `${added} baris berhasil ditempel dari clipboard Excel.`
            : 'Semua baris dari clipboard sudah ada di spreadsheet.',
      });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseImportedSpreadsheet(file);
      if (parsed.length === 0) {
        playErrorBeep(soundEnabled);
        setBannerFeedback({
          outcome: 'error',
          message: 'File tidak memiliki kolom Resi / Pesanan yang terbaca.',
        });
      } else {
        const added = onBulkImportOrders(parsed);
        setBannerFeedback({
          outcome: 'success',
          message: `Impor selesai: ${added} pesanan baru ditambahkan (${parsed.length - added} dilewati karena duplikat).`,
        });
      }
    } catch {
      playErrorBeep(soundEnabled);
      setBannerFeedback({
        outcome: 'error',
        message: 'Gagal membaca file Excel/CSV. Pastikan format file valid.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const toggleSelectAll = () => {
    if (filteredOrders.length === 0) return;
    const allSelected = filteredOrders.every((o) => selectedIds.has(o.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  const toggleRowSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedArray = useMemo(
    () => orders.filter((o) => selectedIds.has(o.id)),
    [orders, selectedIds]
  );

  const packableSelectedCount = useMemo(
    () => selectedArray.filter((o) => o.status === 'packed').length,
    [selectedArray]
  );

  const handleCopyTsv = async () => {
    const target = selectedArray.length > 0 ? selectedArray : filteredOrders;
    if (target.length === 0) return;
    await copyOrdersAsTsv(target);
    setBannerFeedback({
      outcome: 'success',
      message: `${target.length} baris disalin ke clipboard (siap paste ke Excel).`,
    });
  };

  const activeCellCoords = useMemo(() => {
    if (!activeCell) return 'A1';
    const rIdx = filteredOrders.findIndex((o) => o.id === activeCell.rowId);
    const colDef = COLUMNS.find((c) => c.key === activeCell.col);
    return `${colDef?.letter ?? 'A'}${rIdx >= 0 ? rIdx + 1 : 1}`;
  }, [activeCell, filteredOrders]);

  const activeCellValuePreview = useMemo(() => {
    if (!activeCell) return '';
    const row = orders.find((o) => o.id === activeCell.rowId);
    if (!row) return '';
    if (activeCell.col === 'packedAt') {
      return formatTimeShort(row.packedAt);
    }
    return String(row[activeCell.col] ?? '');
  }, [activeCell, orders]);

  return (
    <div className="flex flex-col gap-3" onPaste={handleGridPaste}>
      {/* Rapid Barcode Scanner & Formula Bar */}
      <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 p-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <Barcode className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-700" />
              <input
                ref={scannerInputRef}
                type="text"
                value={scannerInput}
                onChange={(e) => setScannerInput(e.target.value)}
                onKeyDown={handleScannerKeyDown}
                placeholder="Scan barcode resi / tempel foto label (Ctrl+V)..."
                className="w-full h-10 pl-9 pr-24 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                aria-label="Input scan barcode pesanan packing"
              />
              <button
                type="button"
                onClick={() => triggerScan(scannerInput, true)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {isAnalyzingPastedLabel ? 'Membaca...' : 'Catat Scan'}
              </button>
            </div>

            {/* Default Weight (gr) when barcode doesn't carry weight */}
            <div
              className="relative flex items-center h-10 bg-white border border-slate-300 rounded-md px-2 shrink-0"
              title="Berat default (gram) bila barcode 1D tidak mencantumkan berat"
            >
              <span className="text-[11px] font-medium text-slate-500 mr-1.5 select-none">
                Berat
              </span>
              <input
                type="number"
                min={1}
                step={50}
                value={scanDefaultWeightGrams}
                onChange={(e) => {
                  const val = Math.max(1, Number.parseInt(e.target.value, 10) || 500);
                  setScanDefaultWeightGrams(val);
                }}
                aria-label="Berat default paket dalam gram"
                className="w-16 text-xs font-mono font-semibold text-slate-900 text-right bg-transparent focus:outline-none tabular-nums"
              />
              <span className="text-[11px] font-mono text-slate-500 ml-1 select-none">gr</span>
            </div>

            {/* Quick Payment Mode Selector for Resi-only Scans */}
            <div
              className="inline-flex items-center h-10 p-1 bg-slate-200/70 rounded-md shrink-0"
              title="Status default saat scan resi baru yang belum memiliki info COD"
            >
              <button
                type="button"
                onClick={() => setScanDefaultPayment('non_cod')}
                className={`px-2.5 h-8 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scanDefaultPayment === 'non_cod'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Non-COD
              </button>
              <button
                type="button"
                onClick={() => setScanDefaultPayment('cod')}
                className={`px-2.5 h-8 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  scanDefaultPayment === 'cod'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                COD
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenCamera}
              className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4" />
              Scan Kamera
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 lg:border-l lg:border-slate-200 lg:pl-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Impor
            </button>
            <div className="relative" ref={downloadMenuRef}>
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              {downloadMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-md shadow-lg py-1 z-40 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      exportOrdersToXlsx(filteredOrders);
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    Unduh Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={stats.handedOver === 0}
                    onClick={() => {
                      exportHandedOverOrdersToXlsx(orders);
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-emerald-800 hover:bg-emerald-50 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Simpan Yang Diserahkan ({stats.handedOver}) .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportOrdersToCsv(filteredOrders);
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    Unduh CSV (.csv)
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      downloadImportTemplateXlsx();
                      setDownloadMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 text-slate-600 hover:bg-slate-50"
                  >
                    Unduh Template Impor (.xlsx)
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onAddBlankRow(1)}
              className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              title="Tambah 1 baris pesanan baru (Belum di-packing)"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris
            </button>
          </div>
        </div>

        {/* Expedition Lock & Formula Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200 bg-white text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              {packingLockMode === 'off' ? (
                <LockOpen className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-blue-700" />
              )}
              Kunci Kode Ekspedisi:
            </span>
            <select
              value={packingLockMode}
              onChange={(e) => onChangePackingLockMode(e.target.value)}
              aria-label="Mode kunci kode ekspedisi saat scan"
              className="h-7 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="auto">Otomatis (Tolak jika beda ekspedisi)</option>
              <option value="off">Mode Campur Bebas (Semua Ekspedisi)</option>
              {courierChoices.map((c) => (
                <option key={c} value={c}>
                  Hanya {c}
                </option>
              ))}
            </select>

            {activeLockedCourier && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border font-semibold ${
                  getCourierTheme(activeLockedCourier).cellBg
                } ${getCourierTheme(activeLockedCourier).border} ${
                  getCourierTheme(activeLockedCourier).text
                }`}
              >
                <span>Terkunci: {activeLockedCourier}</span>
                {packingLockMode === 'auto' && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetAutoLock();
                      lastScannedCourierRef.current = null;
                    }}
                    className="inline-flex items-center gap-0.5 ml-1 underline hover:opacity-80"
                    title="Lepas kunci agar scan berikutnya bisa ekspedisi baru"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                )}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCodeGuide((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 transition-colors whitespace-nowrap"
          >
            <span>Panduan Kode Resi</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showCodeGuide ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Excel-style Name Box & Formula Bar + Live Scan Feedback */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 bg-white text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center min-w-[44px] px-2 py-0.5 font-mono font-medium bg-slate-100 border border-slate-200 text-slate-700 rounded">
              {activeCellCoords}
            </span>
            <span className="font-mono text-slate-400 select-none">fx</span>
            <span className="truncate font-mono text-slate-700">
              {activeCellValuePreview || 'Klik sel untuk edit, atau tempel (Ctrl+V) data langsung dari Excel'}
            </span>
          </div>

          {bannerFeedback && (
            <div
              className={`flex items-start gap-1.5 font-medium min-w-0 max-w-full ${
                bannerFeedback.outcome === 'success'
                  ? 'text-emerald-700'
                  : bannerFeedback.outcome === 'duplicate'
                    ? 'text-amber-700'
                    : 'text-rose-700'
              }`}
            >
              {bannerFeedback.outcome === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              )}
              <span className="break-words">{bannerFeedback.message}</span>
            </div>
          )}
        </div>

        {/* Live Scan Detection Panel: Expedition, Customer Name, Weight & COD / Non-COD */}
        {bannerFeedback && (scannedOrderLive || bannerFeedback.courier) && (
          (() => {
            const liveCourier = scannedOrderLive?.courier ?? bannerFeedback.courier ?? 'Lainnya';
            const liveCode = scannedOrderLive?.trackingNumber ?? bannerFeedback.code ?? '';
            const liveName = scannedOrderLive?.recipientName ?? bannerFeedback.recipientName ?? 'Pelanggan';
            const liveWeightGrams =
              scannedOrderLive?.weightGrams ?? bannerFeedback.weightGrams ?? scanDefaultWeightGrams;
            const livePayType = scannedOrderLive
              ? getOrderPaymentType(scannedOrderLive)
              : bannerFeedback.paymentType ?? 'non_cod';
            const liveCodAmount = scannedOrderLive?.codAmount ?? bannerFeedback.codAmount ?? 0;
            const theme = getCourierTheme(liveCourier);

            return (
              <div className="border-t border-slate-200 bg-slate-50/60 px-3.5 py-2.5 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center text-xs">
                  <div>
                    <span className="block text-[11px] text-slate-500">No. Resi Terbaca</span>
                    <span className="font-mono font-semibold text-slate-900">{liveCode}</span>
                  </div>

                  <div>
                    <span className="block text-[11px] text-slate-500">Ekspedisi Terdeteksi</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-semibold ${theme.text}`}>{liveCourier}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] text-slate-600">{theme.codePrefix}</span>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="live-scan-recipient"
                      className="block text-[11px] text-slate-500"
                    >
                      Nama Pelanggan
                    </label>
                    {scannedOrderLive ? (
                      <input
                        id="live-scan-recipient"
                        type="text"
                        value={liveName}
                        onChange={(e) =>
                          onUpdateOrder(scannedOrderLive.id, { recipientName: e.target.value })
                        }
                        className="mt-0.5 w-full h-7 px-2 text-xs font-medium bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    ) : (
                      <span className="font-semibold text-slate-900">{liveName}</span>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="live-scan-weight"
                      className="block text-[11px] text-slate-500"
                    >
                      Berat Paket {liveWeightGrams >= 1000 ? `(${Number((liveWeightGrams / 1000).toFixed(2)).toLocaleString('id-ID')} kg)` : '(gr)'}
                    </label>
                    {scannedOrderLive ? (
                      <div className="mt-0.5 flex items-center gap-1">
                        <input
                          id="live-scan-weight"
                          type="number"
                          min={1}
                          step={50}
                          value={liveWeightGrams}
                          onChange={(e) => {
                            const val = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                            onUpdateOrder(scannedOrderLive.id, { weightGrams: val });
                          }}
                          className="w-24 h-7 px-2 text-xs font-mono font-semibold bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                        />
                        <span className="text-[11px] font-mono text-slate-500">gr</span>
                      </div>
                    ) : (
                      <span className="font-mono font-semibold text-slate-900">
                        {formatWeightLabel(liveWeightGrams)}
                      </span>
                    )}
                  </div>

                  <div>
                    <span className="block text-[11px] text-slate-500 mb-0.5">
                      Metode Pembayaran
                    </span>
                    {scannedOrderLive ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrder(scannedOrderLive.id, {
                              paymentType: 'non_cod',
                              codAmount: 0,
                            })
                          }
                          className={`h-7 px-2.5 text-[11px] font-medium rounded border transition-colors ${
                            livePayType === 'non_cod'
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Non-COD
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrder(scannedOrderLive.id, {
                              paymentType: 'cod',
                            })
                          }
                          className={`h-7 px-2.5 text-[11px] font-medium rounded border transition-colors ${
                            livePayType === 'cod'
                              ? 'bg-amber-600 border-amber-600 text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          COD
                        </button>
                        {livePayType === 'cod' && (
                          <input
                            type="text"
                            inputMode="numeric"
                            value={liveCodAmount > 0 ? String(liveCodAmount) : ''}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Number.parseInt(e.target.value.replace(/\D/g, ''), 10) || 0
                              );
                              onUpdateOrder(scannedOrderLive.id, {
                                paymentType: 'cod',
                                codAmount: val,
                              });
                            }}
                            placeholder="Nominal Rp"
                            className="w-24 h-7 px-2 text-xs font-mono bg-white border border-amber-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        )}
                      </div>
                    ) : (
                      <span
                        className={`font-semibold ${
                          livePayType === 'cod' ? 'text-amber-800' : 'text-slate-700'
                        }`}
                      >
                        {livePayType === 'cod'
                          ? liveCodAmount > 0
                            ? `COD · Rp ${liveCodAmount.toLocaleString('id-ID')}`
                            : 'COD'
                          : 'Non-COD'}
                      </span>
                    )}
                  </div>
                </div>

                {bannerFeedback.rejectedDifferentCourier && bannerFeedback.rawScannedInput && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Ditolak: Terkunci ke {bannerFeedback.expectedCourier}, sedangkan resi ini adalah{' '}
                        {liveCourier}. Paket tidak masuk ke daftar.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (courierFilter !== 'all' && courierFilter !== liveCourier) {
                            setCourierFilter('all');
                          }
                          triggerScan(bannerFeedback.rawScannedInput!, false, {
                            switchLockToScanned: true,
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 transition-colors"
                      >
                        Pindah Kunci ke {liveCourier} &amp; Masukkan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onChangePackingLockMode('off');
                          if (courierFilter !== 'all' && courierFilter !== liveCourier) {
                            setCourierFilter('all');
                          }
                          triggerScan(bannerFeedback.rawScannedInput!, false, {
                            bypassCourierLock: true,
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
                      >
                        Mode Campur &amp; Masukkan
                      </button>
                    </div>
                  </div>
                )}

                {!bannerFeedback.rejectedDifferentCourier &&
                  bannerFeedback.isDifferentCourier &&
                  bannerFeedback.previousCourier && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 pt-1 border-t border-slate-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Beda ekspedisi dari scan sebelumnya ({bannerFeedback.previousCourier} →{' '}
                        {liveCourier}) — pisahkan tumpukan paket!
                      </span>
                    </div>
                  )}
              </div>
            );
          })()
        )}

        {/* Collapsible Expedition Prefix Reference Grid */}
        {showCodeGuide && (
          <div className="px-3.5 py-3 border-t border-slate-200 bg-slate-50/80">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              {COURIER_CODE_GUIDE.map((item) => {
                const theme = getCourierTheme(item.courier);
                return (
                  <div
                    key={item.courier}
                    className={`flex flex-col gap-0.5 px-2.5 py-2 rounded border ${theme.cellBg} ${theme.border} ${theme.text}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{item.courier}</span>
                      <span className="font-mono font-bold shrink-0">{item.primaryCode}</span>
                    </div>
                    {item.aliases.length > 0 && (
                      <span className="font-mono text-[10px] opacity-80 truncate">
                        Kode: {item.aliases.join(', ')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Separate Handover Quick Strip Per Expedition */}
      {packedByExpedition.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 mr-1">
              Serah Terima Terpisah:
            </span>
            {packedByExpedition.map((grp) => {
              const theme = getCourierTheme(grp.sampleCourier);
              return (
                <button
                  key={grp.filterKey}
                  type="button"
                  onClick={() => onStartHandoverForCourier(grp.filterKey)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-medium border rounded-md transition-colors hover:opacity-90 whitespace-nowrap ${theme.cellBg} ${theme.border} ${theme.text}`}
                >
                  <span>{grp.label}</span>
                  <span className="opacity-60" aria-hidden="true">·</span>
                  <strong className="font-mono tabular-nums">{grp.count}</strong>
                  <span className="opacity-75">→</span>
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-500">
            Klik ekspedisi untuk buat manifest terpisah
          </span>
        </div>
      )}

      {/* Filter & Bulk Action Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center h-9 p-1 bg-slate-200/70 rounded-md overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: `Semua (${stats.total})` },
                { id: 'unpacked', label: `Belum Packing (${stats.unpacked})` },
                { id: 'packed', label: `Sudah Packing (${stats.packed})` },
                { id: 'queued_for_courier', label: `Siap Kurir (${stats.queued})` },
                { id: 'handed_over', label: `Diserahkan (${stats.handedOver})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-7 px-2.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5">
            <select
              value={courierFilter}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__manage_couriers__') {
                  setIsCourierManagerOpen(true);
                  return;
                }
                setCourierFilter(val);
                if (val === 'all') {
                  if (packingLockMode !== 'off' && packingLockMode !== 'auto') {
                    onChangePackingLockMode('auto');
                  }
                } else {
                  onChangePackingLockMode(val);
                }
              }}
              aria-label="Filter ekspedisi"
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Semua Ekspedisi</option>
              {courierChoices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__manage_couriers__">+ Atur / Buat Ulang Kurir...</option>
            </select>
            <button
              type="button"
              onClick={() => setIsCourierManagerOpen(true)}
              className="inline-flex items-center justify-center w-9 h-9 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-blue-700 transition-colors shrink-0"
              title="Ubah, hapus, atau tambah daftar ekspedisi"
              aria-label="Atur daftar ekspedisi"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentType)}
            aria-label="Filter pembayaran COD atau Non-COD"
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">COD &amp; Non-COD</option>
            <option value="cod">Hanya COD ({stats.codCount})</option>
            <option value="non_cod">Hanya Non-COD ({stats.nonCodCount})</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari resi / penerima..."
              className="h-9 w-44 sm:w-52 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedIds.size > 0 ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onStartHandoverFromSelection(
                    selectedArray.filter((o) => o.status === 'packed').map((o) => o.id)
                  );
                }}
                disabled={packableSelectedCount === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                Serahkan ke Kurir ({packableSelectedCount})
              </button>
              <button
                type="button"
                onClick={handleCopyTsv}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                Salin Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteOrders(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus ({selectedIds.size})
              </button>
            </>
          ) : (
            <>
              {statusFilter === 'handed_over' && filteredOrders.length > 0 ? (
                <button
                  type="button"
                  onClick={() => exportHandedOverOrdersToXlsx(orders)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Simpan Excel Diserahkan ({stats.handedOver})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const allPackedIds = orders.filter((o) => o.status === 'packed').map((o) => o.id);
                    onStartHandoverFromSelection(allPackedIds);
                  }}
                  disabled={stats.packed === 0}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  Proses Serah Terima ({stats.packed} Siap)
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyTsv}
                disabled={filteredOrders.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                Salin Tabel
              </button>
              {orders.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllOrders}
                  className="inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-500 hover:text-rose-700 transition-colors whitespace-nowrap"
                >
                  Kosongkan
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Main Excel-like Spreadsheet Table */}
      <div className="border border-slate-300 bg-white rounded-lg overflow-hidden">
        <div className="sheet-scroll overflow-x-auto max-h-[560px]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 select-none">
              {/* Column Letters Row */}
              <tr className="border-b border-slate-300 bg-slate-200/70 text-[11px] font-mono text-slate-500">
                <th className="sticky left-0 z-30 w-10 min-w-[40px] border-r border-slate-300 bg-slate-200 text-center py-1">
                  #
                </th>
                <th className="sticky left-10 z-30 w-9 min-w-[36px] border-r border-slate-300 bg-slate-200 text-center py-1">
                  ✓
                </th>
                {COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className={`border-r border-slate-300 px-2.5 py-0.5 font-medium text-center ${col.width}`}
                  >
                    {col.letter}
                  </th>
                ))}
                <th className="w-[74px] min-w-[74px] px-2 py-0.5 text-center font-medium">M</th>
              </tr>

              {/* Column Field Labels Row */}
              <tr className="border-b border-slate-300 bg-slate-100 text-xs font-semibold text-slate-700">
                <th className="sticky left-0 z-30 border-r border-slate-300 bg-slate-100 text-center py-2">
                  No
                </th>
                <th className="sticky left-10 z-30 border-r border-slate-300 bg-slate-100 text-center py-2">
                  <input
                    type="checkbox"
                    checked={
                      filteredOrders.length > 0 &&
                      filteredOrders.every((o) => selectedIds.has(o.id))
                    }
                    onChange={toggleSelectAll}
                    aria-label="Pilih semua baris"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                  />
                </th>
                {COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className={`border-r border-slate-300 px-2.5 py-2 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="px-2.5 py-2 text-center whitespace-nowrap">Barcode</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length + 3} className="px-6 py-16 text-center">
                    <div className="mx-auto max-w-md space-y-3">
                      <FileSpreadsheet className="mx-auto h-9 w-9 text-slate-300" />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-slate-800">
                          {orders.length === 0
                            ? 'Spreadsheet Packing Masih Kosong'
                            : 'Tidak Ada Pesanan yang Cocok dengan Filter'}
                        </p>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Scan barcode paket yang sudah di-packing menggunakan alat scanner atau kamera, atau impor daftar pesanan dari file Excel (.xlsx/.csv).
                        </p>
                      </div>
                      <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onAddBlankRow(1)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Tambah Baris Pertama
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Impor File Excel
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order, idx) => {
                  const rowNumber = pageStartIndex + idx + 1;
                  const isSelected = selectedIds.has(order.id);
                  const isFlashing = flashRowId === order.id;
                  const rowBg = isFlashing
                    ? flashOutcome === 'duplicate'
                      ? 'bg-amber-50'
                      : 'bg-emerald-50'
                    : isSelected
                      ? 'bg-blue-50/60'
                      : 'hover:bg-slate-50/90';

                  const renderEditableCell = (
                    col: EditableField,
                    displayContent: React.ReactNode,
                    extraClass = ''
                  ) => {
                    const isActive = activeCell?.rowId === order.id && activeCell?.col === col;
                    const isEditing = editingCell?.rowId === order.id && editingCell?.col === col;

                    return (
                      <td
                        key={col}
                        tabIndex={0}
                        onClick={() => setActiveCell({ rowId: order.id, col })}
                        onDoubleClick={() => startEditing(order, col)}
                        onKeyDown={(e) => handleCellKeyDown(e, order, col)}
                        className={`border-r border-slate-200 px-2.5 py-1.5 h-10 outline-none cursor-cell ${
                          isActive && !isEditing ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/30' : ''
                        } ${extraClass}`}
                      >
                        {isEditing ? (
                          col === 'courier' ? (
                            <select
                              autoFocus
                              value={draftValue}
                              onChange={(e) => {
                                if (e.target.value === '__manage_couriers__') {
                                  setEditingCell(null);
                                  setIsCourierManagerOpen(true);
                                  return;
                                }
                                onUpdateOrder(order.id, { courier: e.target.value as CourierCode });
                                setEditingCell(null);
                              }}
                              onBlur={commitEdit}
                              className="w-full h-7 px-1 text-xs bg-white border border-blue-600 rounded-xs outline-none"
                            >
                              {!courierChoices.includes(order.courier) && (
                                <option value={order.courier}>{order.courier}</option>
                              )}
                              {courierChoices.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                              <option value="__manage_couriers__">+ Atur / Buat Ulang Kurir...</option>
                            </select>
                          ) : col === 'packedAt' ? (
                            <input
                              autoFocus
                              type="datetime-local"
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitEdit();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full h-7 px-1 text-xs bg-white border border-blue-600 rounded-xs outline-none font-mono tabular-nums"
                            />
                          ) : (
                            <input
                              autoFocus
                              type="text"
                              value={draftValue}
                              onChange={(e) => setDraftValue(e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitEdit();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full h-7 px-1.5 text-xs bg-white border border-blue-600 rounded-xs outline-none font-mono"
                            />
                          )
                        ) : (
                          displayContent
                        )}
                      </td>
                    );
                  };

                  const dateParts = formatPackingDateParts(order.packedAt);

                  return (
                    <tr
                      key={order.id}
                      ref={(el) => {
                        rowRefs.current[order.id] = el;
                      }}
                      className={`group transition-colors ${rowBg}`}
                    >
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 text-center font-mono text-xs text-slate-500 tabular-nums py-1.5">
                        {rowNumber}
                      </td>
                      <td className="sticky left-10 z-10 border-r border-slate-200 bg-slate-50 text-center py-1.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRowSelect(order.id)}
                          aria-label={`Pilih baris ${rowNumber}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                        />
                      </td>

                      {/* A. Tanggal */}
                      {renderEditableCell(
                        'packedAt',
                        <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-medium text-slate-800">{dateParts.date}</span>
                          {dateParts.time && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-[11px] text-slate-500">{dateParts.time}</span>
                            </>
                          )}
                        </div>
                      )}

                      {/* B. No. Resi / Barcode */}
                      {renderEditableCell(
                        'trackingNumber',
                        <span className="font-mono font-medium text-slate-900 tracking-tight whitespace-nowrap">
                          {order.trackingNumber}
                        </span>
                      )}

                      {/* C. No. Pesanan */}
                      {renderEditableCell(
                        'orderRef',
                        <span className="font-mono text-xs text-slate-600 whitespace-nowrap">
                          {order.orderRef}
                        </span>
                      )}

                      {/* D. Ekspedisi */}
                      {renderEditableCell(
                        'courier',
                        (() => {
                          const theme = getCourierTheme(order.courier);
                          return (
                            <div className="flex items-center justify-between gap-2">
                              <span className={`font-semibold truncate ${theme.text}`}>
                                {order.courier}
                              </span>
                              <span className={`font-mono text-[11px] opacity-75 shrink-0 ${theme.text}`}>
                                {theme.codePrefix}
                              </span>
                            </div>
                          );
                        })(),
                        getCourierTheme(order.courier).cellBg
                      )}

                      {/* E. Keterangan Packing (Sudah di-packing atau Belum) */}
                      <td
                        className={`border-r border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                          order.status === 'handed_over'
                            ? 'bg-emerald-50/80 text-emerald-800'
                            : order.status === 'queued_for_courier'
                              ? 'bg-amber-50/80 text-amber-800'
                              : order.status === 'unpacked'
                                ? 'bg-rose-50/75 text-rose-800'
                                : 'bg-sky-50/80 text-sky-800'
                        }`}
                      >
                        {order.status === 'handed_over' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            Diserahkan ke Kurir
                          </span>
                        ) : order.status === 'queued_for_courier' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            Siap Scan Kurir
                          </span>
                        ) : order.status === 'unpacked' ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-rose-700 shrink-0" />
                              Belum di-packing
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateOrder(order.id, {
                                  status: 'packed',
                                  packedAt: new Date().toISOString(),
                                })
                              }
                              className="px-2 py-0.5 text-[11px] font-medium bg-white border border-rose-200 text-rose-800 rounded hover:bg-rose-100 transition-colors"
                              title="Tandai paket sudah di-packing"
                            >
                              Tandai Sudah
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                              Sudah di-packing
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateOrder(order.id, { status: 'unpacked' })}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 hover:bg-sky-100 rounded transition-opacity"
                              title="Ubah keterangan ke Belum di-packing"
                            >
                              Belum
                            </button>
                          </div>
                        )}
                      </td>

                      {/* F. Qty */}
                      {renderEditableCell(
                        'qty',
                        <span className="font-mono tabular-nums font-medium text-slate-800 block text-right">
                          {order.qty}
                        </span>
                      )}

                      {/* G. Berat */}
                      {renderEditableCell(
                        'weightGrams',
                        <span className="font-mono tabular-nums text-slate-700 block text-right whitespace-nowrap">
                          {formatWeightLabel(order.weightGrams)}
                        </span>
                      )}

                      {/* H. Penerima (Setelah Qty & Berat) */}
                      {renderEditableCell(
                        'recipientName',
                        <span className="text-slate-800 truncate block max-w-[180px]">
                          {order.recipientName}
                        </span>
                      )}

                      {/* I. Isi Paket / SKU */}
                      {renderEditableCell(
                        'itemSummary',
                        <span className="text-slate-600 truncate block max-w-[230px]">
                          {order.itemSummary}
                        </span>
                      )}

                      {/* J. COD / Non-COD */}
                      {renderEditableCell(
                        'codAmount',
                        (() => {
                          const payType = getOrderPaymentType(order);
                          return payType === 'cod' ? (
                            <span className="font-mono tabular-nums font-semibold text-amber-800 block text-right whitespace-nowrap">
                              {order.codAmount > 0 ? `COD · ${formatCurrencyId(order.codAmount)}` : 'COD'}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500 block text-right whitespace-nowrap">
                              Non-COD
                            </span>
                          );
                        })(),
                        getOrderPaymentType(order) === 'cod' ? 'bg-amber-50/60' : ''
                      )}

                      {/* K. Manifest & Kurir */}
                      <td className="border-r border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 whitespace-nowrap">
                        {order.manifestId ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-slate-800">{order.manifestId}</span>
                            {order.courierName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[90px]">{order.courierName}</span>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum masuk manifest</span>
                        )}
                      </td>

                      {/* L. Catatan */}
                      {renderEditableCell(
                        'notes',
                        <span className="text-xs text-slate-500 truncate block max-w-[170px]">
                          {order.notes || '—'}
                        </span>
                      )}

                      {/* M. Barcode */}
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => setBarcodePreviewOrder(order)}
                          className="inline-flex items-center justify-center h-7 px-2 text-xs font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                          title="Lihat & Cetak Barcode Resi"
                        >
                          <Barcode className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Quick Inline Row Addition Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddBlankRow(1)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah 1 Baris
            </button>
            <button
              type="button"
              onClick={() => onAddBlankRow(5)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah 5 Baris
            </button>
            <span className="text-[11px] text-slate-500">
              Klik ganda sel untuk mengedit tanggal, resi, pesanan, qty, berat, atau kolom lainnya.
            </span>
          </div>
        </div>

        {/* Excel-style Bottom Formula / Totals & Pagination Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-300 bg-slate-100 px-4 py-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>
              Ditampilkan:{' '}
              <strong className="text-slate-900 font-mono">
                {paginatedOrders.length}
              </strong>{' '}
              dari <strong className="text-slate-900 font-mono">{filteredOrders.length}</strong> /{' '}
              <span className="font-mono">{stats.total}</span> baris
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Belum Packing: <strong className="text-rose-800 font-mono">{stats.unpacked}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Sudah Packing: <strong className="text-sky-800 font-mono">{stats.packed}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Siap Kurir: <strong className="text-amber-800 font-mono">{stats.queued}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Diserahkan: <strong className="text-emerald-800 font-mono">{stats.handedOver}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            {filteredOrders.length > DEFAULT_PAGE_SIZE && (
              <div className="inline-flex items-center gap-1 pr-2 border-r border-slate-300">
                {pageSize !== 'all' && (
                  <>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-2 py-0.5 text-[11px] font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                    >
                      ‹
                    </button>
                    <span className="px-1.5 font-mono text-[11px] text-slate-700">
                      Hal {safePage}/{totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="px-2 py-0.5 text-[11px] font-medium bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                    >
                      ›
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setPageSize((prev) => (prev === 'all' ? DEFAULT_PAGE_SIZE : 'all'))
                  }
                  className="px-2 py-0.5 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                >
                  {pageSize === 'all' ? '100/hal' : 'Semua'}
                </button>
              </div>
            )}
            <span>
              Total Qty: <strong className="text-slate-900 font-mono">{stats.totalQty}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              COD: <strong className="text-amber-800 font-mono">{stats.codCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Non-COD: <strong className="text-slate-800 font-mono">{stats.nonCodCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Total Berat: <strong className="text-slate-900 font-mono">{stats.totalWeightKg} kg</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Total COD:{' '}
              <strong className="text-slate-900 font-mono">
                Rp {stats.totalCod.toLocaleString('id-ID')}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Recent Activity Log Strip (real scan history) */}
      {recentLogs.length > 0 && (
        <div className="border border-slate-200 bg-white rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-semibold text-slate-700">Riwayat Scan Terakhir:</span>
          {recentLogs.slice(0, 4).map((log) => (
            <span key={log.id} className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="font-mono text-slate-400 tabular-nums">
                {new Date(log.timestamp).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <span
                className={`font-mono font-medium ${
                  log.outcome === 'success'
                    ? 'text-emerald-700'
                    : log.outcome === 'duplicate'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }`}
              >
                {log.code}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Individual Resi Barcode Modal */}
      {barcodePreviewOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm max-h-[92vh] overflow-y-auto border border-slate-200 bg-white rounded-lg shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Label Barcode Resi</h3>
                <p className="text-xs text-slate-500">
                  {barcodePreviewOrder.courier} · {barcodePreviewOrder.recipientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBarcodePreviewOrder(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              ref={barcodeBoxRef}
              className="border border-slate-200 rounded-md p-4 bg-slate-50 flex flex-col items-center justify-center space-y-2"
            >
              <BarcodeSvg value={barcodePreviewOrder.trackingNumber} height={58} width={1.8} />
              <div className="text-xs text-slate-600 text-center">
                {barcodePreviewOrder.itemSummary} ({barcodePreviewOrder.weightGrams} gr)
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const svg = barcodeBoxRef.current?.querySelector('svg');
                  if (svg) {
                    downloadSvgElementAsPng(svg, `Barcode_${barcodePreviewOrder.trackingNumber}`);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh PNG
              </button>
              <button
                type="button"
                onClick={() => {
                  const svg = barcodeBoxRef.current?.querySelector('svg');
                  if (svg) {
                    downloadSvgElementAsFile(svg, `Barcode_${barcodePreviewOrder.trackingNumber}`);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh SVG
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Anda dapat memindai atau mengunduh barcode di atas untuk ditempel di paket atau diuji dengan scanner kurir.
            </p>
          </div>
        </div>
      )}

      <CourierManagerModal
        isOpen={isCourierManagerOpen}
        couriers={courierChoices}
        onSaveCouriers={onSaveCouriers}
        onClose={() => setIsCourierManagerOpen(false)}
      />
    </div>
  );
}
