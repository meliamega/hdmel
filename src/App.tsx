import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import {
  AppSettings,
  COURIER_OPTIONS,
  CourierCode,
  HandoverManifest,
  PackedOrder,
  PaymentType,
  ScanLogEntry,
  detectCourierFromTracking,
  getCourierTheme,
  getOrderPaymentType,
  isCourierCompatible,
  normalizeTrackingKey,
  parseScannedBarcodeInput,
} from './types/packing';
import {
  createSampleData,
  loadManifests,
  loadOrders,
  loadSettings,
  saveManifests,
  saveOrders,
  saveSettings,
} from './utils/storage';
import {
  AuthSessionResponse,
  AuthStatusResponse,
  AuthUser,
  fetchAuthStatus,
  logoutSession,
} from './utils/authApi';
import { playDuplicateBeep, playErrorBeep, playSuccessBeep } from './utils/audio';
import { downloadFullBackupJson } from './utils/excel';
import { ExcelPackingGrid } from './components/ExcelPackingGrid';
import { CourierHandoverView } from './components/CourierHandoverView';
import { ManifestHistoryView } from './components/ManifestHistoryView';
import { SettingsView } from './components/SettingsView';
import { LoginScreen } from './components/LoginScreen';
import { CreateManifestModal } from './components/CreateManifestModal';
import { CameraScannerModal } from './components/CameraScannerModal';
import { CourierFaceScanModal } from './components/CourierFaceScanModal';
import { PrintableManifestModal } from './components/PrintableManifestModal';

type ActiveTab = 'packing' | 'courier' | 'manifests' | 'settings';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createManifestCode(existing: HandoverManifest[]): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const todayPrefix = `MNF-${datePart}-`;
  const count = existing.filter((m) => m.id.startsWith(todayPrefix)).length + 1;
  return `${todayPrefix}${String(count).padStart(2, '0')}`;
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoadError, setAuthLoadError] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('packing');
  const [orders, setOrders] = useState<PackedOrder[]>(() => loadOrders());
  const [manifests, setManifests] = useState<HandoverManifest[]>(() => loadManifests());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [recentLogs, setRecentLogs] = useState<ScanLogEntry[]>([]);

  const [activeManifestId, setActiveManifestId] = useState<string | null>(() => {
    const initial = loadManifests();
    return initial.find((m) => m.status === 'open')?.id ?? initial[0]?.id ?? null;
  });

  const [isCreateManifestOpen, setIsCreateManifestOpen] = useState(false);
  const [manifestInitialIds, setManifestInitialIds] = useState<string[]>([]);
  const [manifestInitialCourier, setManifestInitialCourier] = useState<string | undefined>(undefined);
  const [cameraMode, setCameraMode] = useState<'packing' | 'courier-barcode' | 'courier-face' | null>(null);
  const [printableManifest, setPrintableManifest] = useState<HandoverManifest | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    setAuthLoadError(null);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthLoadError('Tidak dapat terhubung ke server autentikasi.');
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const handleAuthenticated = useCallback((session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setCurrentUser(session.user);
    setAuthStatus((prev) =>
      prev
        ? { ...prev, needsSetup: false, hasUsers: true }
        : { needsSetup: false, hasUsers: true, hasEnvPasscode: false, minPasswordLength: 8 }
    );
  }, []);

  const handleLogout = useCallback(async () => {
    const token = authToken;
    setAuthToken(null);
    setCurrentUser(null);
    setCameraMode(null);
    setIsCreateManifestOpen(false);
    setPrintableManifest(null);
    if (token) {
      await logoutSession(token);
    }
    void refreshAuthStatus();
  }, [authToken, refreshAuthStatus]);

  useEffect(() => {
    saveOrders(orders);
  }, [orders]);

  useEffect(() => {
    saveManifests(manifests);
  }, [manifests]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const pushLog = useCallback((entry: Omit<ScanLogEntry, 'id' | 'timestamp'>) => {
    setRecentLogs((prev) => [
      {
        ...entry,
        id: createId('log'),
        timestamp: new Date().toISOString(),
      },
      ...prev.slice(0, 19),
    ]);
  }, []);

  const allCouriers = useMemo(() => {
    if (Array.isArray(settings.couriers)) {
      return settings.couriers;
    }
    return Array.from(new Set([...COURIER_OPTIONS, ...(settings.customCouriers ?? [])]));
  }, [settings.couriers, settings.customCouriers]);

  const handlePackingScan = useCallback(
    (
      rawCode: string,
      scanDefaults?: {
        recipientName?: string;
        paymentType?: PaymentType;
        codAmount?: number;
      }
    ): {
      outcome: 'success' | 'duplicate' | 'error';
      message: string;
      orderId?: string;
      trackingNumber?: string;
      courier?: string;
      recipientName?: string;
      paymentType?: PaymentType;
      codAmount?: number;
    } => {
      const parsed = parseScannedBarcodeInput(rawCode);
      const code = parsed.trackingNumber;
      if (!code) {
        return { outcome: 'error', message: 'Kode barcode kosong atau tidak terbaca.' };
      }

      const normalizedKey = normalizeTrackingKey(code);
      const existingIdx = orders.findIndex(
        (o) =>
          o.trackingNumber.toUpperCase() === code ||
          (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey)
      );

      if (existingIdx >= 0) {
        const existing = orders[existingIdx];
        playDuplicateBeep(settings.soundEnabled);
        const existingPayType = getOrderPaymentType(existing);
        const payLabel =
          existingPayType === 'cod'
            ? existing.codAmount > 0
              ? `COD Rp ${existing.codAmount.toLocaleString('id-ID')}`
              : 'COD'
            : 'Non-COD';
        const statusText =
          existing.status === 'handed_over'
            ? 'Sudah Diserahkan ke Kurir'
            : existing.status === 'queued_for_courier'
              ? 'Siap Scan Kurir'
              : 'Sudah Packing';
        const message = `Terdata (#${existingIdx + 1}): ${code} · ${existing.courier} · ${existing.recipientName} · ${payLabel} (${statusText}).`;
        pushLog({ code, mode: 'packing', outcome: 'duplicate', message });
        return {
          outcome: 'duplicate',
          message,
          orderId: existing.id,
          trackingNumber: existing.trackingNumber,
          courier: existing.courier,
          recipientName: existing.recipientName,
          paymentType: existingPayType,
          codAmount: existing.codAmount,
        };
      }

      const newId = createId('ord');
      const fallbackCourier = allCouriers[0] || 'Lainnya';
      let courier: CourierCode = settings.autoDetectCourier
        ? parsed.detectedCourier
        : fallbackCourier;
      if (allCouriers.length > 0 && !allCouriers.includes(courier)) {
        const detectedGroup = getCourierTheme(courier).group;
        const matchedOwnerCourier = allCouriers.find(
          (c) => getCourierTheme(c).group === detectedGroup
        );
        courier = matchedOwnerCourier ?? (allCouriers.includes('Lainnya') ? 'Lainnya' : fallbackCourier);
      }
      const nowIso = new Date().toISOString();
      const recipientName =
        parsed.recipientName || scanDefaults?.recipientName?.trim() || 'Pelanggan';
      const paymentType: PaymentType =
        parsed.paymentType ??
        scanDefaults?.paymentType ??
        ((parsed.codAmount ?? scanDefaults?.codAmount ?? 0) > 0 ? 'cod' : 'non_cod');
      const codAmount =
        parsed.codAmount ?? (paymentType === 'cod' ? scanDefaults?.codAmount ?? 0 : 0);

      const newOrder: PackedOrder = {
        id: newId,
        trackingNumber: code,
        orderRef: `#${Date.now().toString().slice(-6)}`,
        courier,
        recipientName,
        itemSummary: 'Paket Sudah Packing',
        qty: 1,
        weightGrams: 500,
        codAmount,
        paymentType,
        status: 'packed',
        packedAt: nowIso,
        packerName: settings.defaultPackerName,
        manifestId: null,
        courierName: '',
        handedOverAt: null,
        notes: '',
      };

      setOrders((prev) => [newOrder, ...prev]);
      playSuccessBeep(settings.soundEnabled);
      const payLabel =
        paymentType === 'cod'
          ? codAmount > 0
            ? `COD Rp ${codAmount.toLocaleString('id-ID')}`
            : 'COD'
          : 'Non-COD';
      const message = `Tercatat: ${code} · ${courier} · ${recipientName} · ${payLabel}.`;
      pushLog({ code, mode: 'packing', outcome: 'success', message });
      return {
        outcome: 'success',
        message,
        orderId: newId,
        trackingNumber: code,
        courier,
        recipientName,
        paymentType,
        codAmount,
      };
    },
    [allCouriers, orders, settings.autoDetectCourier, settings.defaultPackerName, settings.soundEnabled, pushLog]
  );

  const handleAddBlankRow = useCallback(() => {
    const nowIso = new Date().toISOString();
    const num = orders.length + 1;
    const defaultCourier = allCouriers[0] || 'Lainnya';
    const newOrder: PackedOrder = {
      id: createId('ord'),
      trackingNumber: `RESI-${String(num).padStart(4, '0')}`,
      orderRef: `#${Date.now().toString().slice(-6)}`,
      courier: defaultCourier,
      recipientName: 'Nama Penerima',
      itemSummary: 'Isi Paket',
      qty: 1,
      weightGrams: 500,
      codAmount: 0,
      paymentType: 'non_cod',
      status: 'packed',
      packedAt: nowIso,
      packerName: settings.defaultPackerName,
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: '',
    };
    setOrders((prev) => [newOrder, ...prev]);
  }, [allCouriers, orders.length, settings.defaultPackerName]);

  const handleUpdateOrder = useCallback((id: string, patch: Partial<PackedOrder>) => {
    const nowIso = new Date().toISOString();
    let linkedManifestId: string | null = null;
    let linkedTrackingNumber: string | null = null;

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== id) return o;
        if (patch.status === 'handed_over' && o.manifestId) {
          linkedManifestId = o.manifestId;
          linkedTrackingNumber = patch.trackingNumber ?? o.trackingNumber;
        }
        const nextCodAmount = patch.codAmount ?? o.codAmount;
        const derivedPaymentType =
          patch.paymentType !== undefined
            ? patch.paymentType
            : patch.codAmount !== undefined
              ? nextCodAmount > 0
                ? 'cod'
                : 'non_cod'
              : o.paymentType;
        return {
          ...o,
          ...patch,
          ...(derivedPaymentType !== undefined ? { paymentType: derivedPaymentType } : {}),
          ...(patch.status === 'handed_over' && !o.handedOverAt && !patch.handedOverAt
            ? { handedOverAt: nowIso }
            : {}),
        };
      })
    );

    if (linkedManifestId && linkedTrackingNumber) {
      const targetManifestId = linkedManifestId;
      const targetTracking = linkedTrackingNumber;
      setManifests((prev) =>
        prev.map((m) =>
          m.id === targetManifestId &&
          !m.scannedTrackingNumbers.includes(targetTracking)
            ? {
                ...m,
                scannedTrackingNumbers: [...m.scannedTrackingNumbers, targetTracking],
              }
            : m
        )
      );
    }
  }, []);

  const handleBulkImportOrders = useCallback(
    (rows: Partial<PackedOrder>[]): number => {
      const existingSet = new Set(orders.map((o) => o.trackingNumber.toUpperCase()));
      const nowIso = new Date().toISOString();
      const additions: PackedOrder[] = [];

      for (const row of rows) {
        const resi = (row.trackingNumber ?? '').trim().toUpperCase();
        if (!resi || existingSet.has(resi)) continue;
        existingSet.add(resi);

        additions.push({
          id: createId('ord'),
          trackingNumber: resi,
          orderRef: row.orderRef || '-',
          courier: row.courier || detectCourierFromTracking(resi),
          recipientName: row.recipientName || 'Pelanggan',
          itemSummary: row.itemSummary || 'Paket Reguler',
          qty: row.qty ?? 1,
          weightGrams: row.weightGrams ?? 500,
          codAmount: row.codAmount ?? 0,
          paymentType:
            row.paymentType ?? ((row.codAmount ?? 0) > 0 ? 'cod' : 'non_cod'),
          status: 'packed',
          packedAt: nowIso,
          packerName: settings.defaultPackerName,
          manifestId: null,
          courierName: '',
          handedOverAt: null,
          notes: row.notes || '',
        });
      }

      if (additions.length > 0) {
        setOrders((prev) => [...additions, ...prev]);
        playSuccessBeep(settings.soundEnabled);
      }
      return additions.length;
    },
    [orders, settings.defaultPackerName, settings.soundEnabled]
  );

  const handleDeleteOrders = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setOrders((prev) => prev.filter((o) => !idSet.has(o.id)));
  }, []);

  const handleClearAllOrders = useCallback(() => {
    setOrders([]);
    setManifests([]);
    setActiveManifestId(null);
    showToast('Seluruh baris pesanan telah dikosongkan.');
  }, [showToast]);

  const packedOrdersAvailable = useMemo(
    () => orders.filter((o) => o.status === 'packed'),
    [orders]
  );

  const handleSaveCouriers = useCallback(
    (nextCouriers: string[], renameMap?: { from: string; to: string }) => {
      setSettings((prev) => ({
        ...prev,
        couriers: nextCouriers,
        customCouriers: [],
      }));
      if (renameMap && renameMap.from !== renameMap.to) {
        setOrders((prev) =>
          prev.map((o) =>
            o.courier === renameMap.from ? { ...o, courier: renameMap.to } : o
          )
        );
        setManifests((prev) =>
          prev.map((m) =>
            m.courierService === renameMap.from
              ? { ...m, courierService: renameMap.to }
              : m
          )
        );
        showToast(`Nama kurir "${renameMap.from}" diubah menjadi "${renameMap.to}".`);
      }
    },
    [showToast]
  );

  const handleOpenCreateManifest = useCallback(
    (selectedIds: string[], courierFilter?: string) => {
      setManifestInitialIds(selectedIds);
      setManifestInitialCourier(courierFilter);
      setIsCreateManifestOpen(true);
    },
    []
  );

  const handleConfirmCreateManifest = useCallback(
    (payload: {
      orderIds: string[];
      courierService: CourierCode | 'Semua Ekspedisi';
      courierPersonName: string;
      courierPhone: string;
      vehiclePlate: string;
      packerName: string;
      autoVerify?: boolean;
    }) => {
      const manifestId = createManifestCode(manifests);
      const nowIso = new Date().toISOString();
      const selectedSet = new Set(payload.orderIds);
      const selectedOrders = orders.filter((o) => selectedSet.has(o.id));
      const autoVerifiedNumbers = payload.autoVerify
        ? selectedOrders.map((o) => o.trackingNumber)
        : selectedOrders
            .filter((o) => o.status === 'handed_over')
            .map((o) => o.trackingNumber);

      const newManifest: HandoverManifest = {
        id: manifestId,
        createdAt: nowIso,
        courierService: payload.courierService,
        courierPersonName: payload.courierPersonName,
        courierPhone: payload.courierPhone,
        vehiclePlate: payload.vehiclePlate,
        packerName: payload.packerName,
        orderIds: payload.orderIds,
        scannedTrackingNumbers: autoVerifiedNumbers,
        status: 'open',
        completedAt: null,
        signatureDataUrl: null,
        packerSignatureDataUrl: null,
        courierFacePhotoUrl: null,
        courierFaceVerifiedAt: null,
      };

      setOrders((prev) =>
        prev.map((o) =>
          selectedSet.has(o.id)
            ? {
                ...o,
                status: payload.autoVerify ? 'handed_over' : o.status === 'handed_over' ? 'handed_over' : 'queued_for_courier',
                manifestId,
                courierName: payload.courierPersonName,
                handedOverAt: payload.autoVerify ? (o.handedOverAt ?? nowIso) : o.handedOverAt,
              }
            : o
        )
      );
      setManifests((prev) => [newManifest, ...prev]);
      setActiveManifestId(manifestId);
      setIsCreateManifestOpen(false);
      setActiveTab('courier');
      playSuccessBeep(settings.soundEnabled);
      showToast(
        payload.autoVerify
          ? `Manifest ${manifestId} dibuat & ${selectedOrders.length} paket otomatis terverifikasi.`
          : `Manifest ${manifestId} siap untuk di-scan kurir.`
      );
    },
    [manifests, orders, settings.soundEnabled, showToast]
  );

  const handleCourierScan = useCallback(
    (
      manifestId: string,
      rawCode: string
    ): {
      outcome: 'success' | 'duplicate' | 'error';
      message: string;
      trackingNumber?: string;
      courier?: string;
      recipientName?: string;
      paymentType?: PaymentType;
      codAmount?: number;
    } => {
      const parsed = parseScannedBarcodeInput(rawCode);
      const code = parsed.trackingNumber;
      const manifest = manifests.find((m) => m.id === manifestId);
      if (!manifest) {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Manifest tidak ditemukan.' };
      }
      if (manifest.status === 'completed') {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Manifest sudah selesai dan terkunci.' };
      }

      const normalizedKey = normalizeTrackingKey(code);
      const manifestOrders = orders.filter((o) => manifest.orderIds.includes(o.id));
      const matchedOrder = manifestOrders.find(
        (o) =>
          o.trackingNumber.trim().toUpperCase() === code ||
          (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey)
      );

      if (!matchedOrder) {
        playErrorBeep(settings.soundEnabled);
        const elsewhere = orders.find(
          (o) =>
            o.trackingNumber.trim().toUpperCase() === code ||
            (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey)
        );
        let msg = `Resi ${code} (${parsed.detectedCourier}) tidak ditemukan di sistem packing maupun manifest ini!`;
        if (elsewhere) {
          const sameCourierGroup = isCourierCompatible(manifest.courierService, elsewhere.courier);
          msg = sameCourierGroup
            ? `Resi ${code} (${elsewhere.courier} · ${elsewhere.recipientName}) belum dimasukkan ke manifest ${manifest.id}!`
            : `BEDA EKSPEDISI! Resi ${code} adalah paket ${elsewhere.courier} (${elsewhere.recipientName}), sedangkan manifest ${manifest.id} khusus untuk ${manifest.courierService}!`;
        }
        pushLog({ code, mode: 'courier', outcome: 'error', message: msg });
        return {
          outcome: 'error',
          message: msg,
          trackingNumber: code,
          courier: elsewhere?.courier ?? parsed.detectedCourier,
          recipientName: elsewhere?.recipientName ?? parsed.recipientName,
          paymentType: elsewhere ? getOrderPaymentType(elsewhere) : parsed.paymentType,
          codAmount: elsewhere?.codAmount ?? parsed.codAmount,
        };
      }

      const payType = getOrderPaymentType(matchedOrder);
      const payLabel =
        payType === 'cod'
          ? matchedOrder.codAmount > 0
            ? `COD Rp ${matchedOrder.codAmount.toLocaleString('id-ID')}`
            : 'COD'
          : 'Non-COD';

      if (manifest.scannedTrackingNumbers.includes(matchedOrder.trackingNumber)) {
        playDuplicateBeep(settings.soundEnabled);
        const msg = `Scan ganda: ${matchedOrder.trackingNumber} · ${matchedOrder.courier} · ${matchedOrder.recipientName} (${payLabel}).`;
        pushLog({ code, mode: 'courier', outcome: 'duplicate', message: msg });
        return {
          outcome: 'duplicate',
          message: msg,
          trackingNumber: matchedOrder.trackingNumber,
          courier: matchedOrder.courier,
          recipientName: matchedOrder.recipientName,
          paymentType: payType,
          codAmount: matchedOrder.codAmount,
        };
      }

      const nowIso = new Date().toISOString();
      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId
            ? {
                ...m,
                scannedTrackingNumbers: [...m.scannedTrackingNumbers, matchedOrder.trackingNumber],
              }
            : m
        )
      );

      setOrders((prev) =>
        prev.map((o) =>
          o.id === matchedOrder.id
            ? {
                ...o,
                status: 'handed_over',
                courierName: manifest.courierPersonName,
                handedOverAt: nowIso,
              }
            : o
        )
      );

      playSuccessBeep(settings.soundEnabled);
      const msg = `Terverifikasi: ${matchedOrder.trackingNumber} · ${matchedOrder.courier} · ${matchedOrder.recipientName} · ${payLabel}.`;
      pushLog({ code, mode: 'courier', outcome: 'success', message: msg });
      return {
        outcome: 'success',
        message: msg,
        trackingNumber: matchedOrder.trackingNumber,
        courier: matchedOrder.courier,
        recipientName: matchedOrder.recipientName,
        paymentType: payType,
        codAmount: matchedOrder.codAmount,
      };
    },
    [manifests, orders, settings.soundEnabled, pushLog]
  );

  const handleVerifyAllInManifest = useCallback(
    (manifestId: string) => {
      const manifest = manifests.find((m) => m.id === manifestId);
      if (!manifest || manifest.status === 'completed') return;
      const manifestOrders = orders.filter((o) => manifest.orderIds.includes(o.id));
      const allTracking = Array.from(
        new Set([
          ...manifest.scannedTrackingNumbers,
          ...manifestOrders.map((o) => o.trackingNumber),
        ])
      );
      const nowIso = new Date().toISOString();
      const orderIdSet = new Set(manifest.orderIds);

      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId ? { ...m, scannedTrackingNumbers: allTracking } : m
        )
      );
      setOrders((prev) =>
        prev.map((o) =>
          orderIdSet.has(o.id)
            ? {
                ...o,
                status: 'handed_over',
                courierName: manifest.courierPersonName,
                handedOverAt: o.handedOverAt ?? nowIso,
              }
            : o
        )
      );
      playSuccessBeep(settings.soundEnabled);
      showToast(`Seluruh ${manifestOrders.length} paket pada ${manifestId} telah diverifikasi.`);
    },
    [manifests, orders, settings.soundEnabled, showToast]
  );

  const autoVerifyManifestOrders = useCallback(
    (manifestId: string, courierPersonOverride?: string) => {
      const target = manifests.find((m) => m.id === manifestId);
      if (!target || target.status === 'completed') return;
      const manifestOrders = orders.filter((o) => target.orderIds.includes(o.id));
      if (manifestOrders.length === 0) return;

      const missingTracking = manifestOrders
        .map((o) => o.trackingNumber)
        .filter((t) => !target.scannedTrackingNumbers.includes(t));
      const hasUnmarkedOrders = manifestOrders.some((o) => o.status !== 'handed_over');
      if (missingTracking.length === 0 && !hasUnmarkedOrders) return;

      const allTracking = Array.from(
        new Set([...target.scannedTrackingNumbers, ...manifestOrders.map((o) => o.trackingNumber)])
      );
      const nowIso = new Date().toISOString();
      const orderIdSet = new Set(target.orderIds);
      const courierName = courierPersonOverride ?? target.courierPersonName;

      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId ? { ...m, scannedTrackingNumbers: allTracking } : m
        )
      );
      setOrders((prev) =>
        prev.map((o) =>
          orderIdSet.has(o.id)
            ? {
                ...o,
                status: 'handed_over',
                courierName: courierName || o.courierName,
                handedOverAt: o.handedOverAt ?? nowIso,
              }
            : o
        )
      );
    },
    [manifests, orders]
  );

  const handleSaveSignature = useCallback(
    (manifestId: string, signatureDataUrl: string | null, role: 'courier' | 'packer' = 'courier') => {
      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId
            ? role === 'packer'
              ? { ...m, packerSignatureDataUrl: signatureDataUrl }
              : { ...m, signatureDataUrl }
            : m
        )
      );
      if (role === 'courier' && signatureDataUrl) {
        autoVerifyManifestOrders(manifestId);
      }
    },
    [autoVerifyManifestOrders]
  );

  const handleSaveCourierFace = useCallback(
    (manifestId: string, photoDataUrl: string | null) => {
      const nowIso = photoDataUrl ? new Date().toISOString() : null;
      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId
            ? {
                ...m,
                courierFacePhotoUrl: photoDataUrl,
                courierFaceVerifiedAt: nowIso,
              }
            : m
        )
      );
      if (photoDataUrl) {
        autoVerifyManifestOrders(manifestId);
        playSuccessBeep(settings.soundEnabled);
        showToast('Verifikasi wajah kurir berhasil & paket otomatis terverifikasi.');
      }
    },
    [autoVerifyManifestOrders, settings.soundEnabled, showToast]
  );

  const handleUpdateManifest = useCallback(
    (
      manifestId: string,
      patch: Partial<
        Pick<
          HandoverManifest,
          'courierService' | 'courierPersonName' | 'courierPhone' | 'vehiclePlate' | 'packerName'
        >
      >
    ) => {
      let targetOrderIds: string[] = [];
      setManifests((prev) =>
        prev.map((m) => {
          if (m.id !== manifestId) return m;
          targetOrderIds = m.orderIds;
          return { ...m, ...patch };
        })
      );
      if (targetOrderIds.length > 0 && (patch.packerName !== undefined || patch.courierPersonName !== undefined)) {
        const orderSet = new Set(targetOrderIds);
        setOrders((prev) =>
          prev.map((o) =>
            orderSet.has(o.id)
              ? {
                  ...o,
                  ...(patch.packerName !== undefined ? { packerName: patch.packerName } : {}),
                  ...(patch.courierPersonName !== undefined ? { courierName: patch.courierPersonName } : {}),
                }
              : o
          )
        );
      }
    },
    []
  );

  const handleDeleteManifest = useCallback(
    (manifestId: string) => {
      setManifests((prev) => {
        const remaining = prev.filter((m) => m.id !== manifestId);
        if (activeManifestId === manifestId) {
          setActiveManifestId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
      setOrders((prev) =>
        prev.map((o) =>
          o.manifestId === manifestId
            ? {
                ...o,
                status: 'packed',
                manifestId: null,
                courierName: '',
                handedOverAt: null,
              }
            : o
        )
      );
      showToast(`Manifest ${manifestId} dihapus.`);
    },
    [activeManifestId, showToast]
  );

  const handleClearAllManifests = useCallback(() => {
    setManifests([]);
    setActiveManifestId(null);
    setOrders((prev) =>
      prev.map((o) => ({
        ...o,
        status: 'packed',
        manifestId: null,
        courierName: '',
        handedOverAt: null,
      }))
    );
    showToast('Semua manifest dihapus dan paket siap dibuatkan manifest ulang.');
  }, [showToast]);

  const handleClearManifestCourierData = useCallback(() => {
    setManifests((prev) =>
      prev.map((m) => ({
        ...m,
        courierPersonName: '',
        courierPhone: '',
        vehiclePlate: '',
      }))
    );
    setOrders((prev) => prev.map((o) => ({ ...o, courierName: '' })));
    showToast('Semua data nama kurir pada manifest dikosongkan.');
  }, [showToast]);

  const handleCompleteManifest = useCallback(
    (manifestId: string) => {
      const nowIso = new Date().toISOString();
      const target = manifests.find((m) => m.id === manifestId);
      const targetOrderIds = new Set(target?.orderIds ?? []);
      const allTracking = target
        ? Array.from(
            new Set([
              ...target.scannedTrackingNumbers,
              ...orders.filter((o) => targetOrderIds.has(o.id)).map((o) => o.trackingNumber),
            ])
          )
        : [];

      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId
            ? {
                ...m,
                status: 'completed',
                completedAt: nowIso,
                scannedTrackingNumbers: allTracking,
              }
            : m
        )
      );
      if (targetOrderIds.size > 0) {
        setOrders((prev) =>
          prev.map((o) =>
            targetOrderIds.has(o.id)
              ? {
                  ...o,
                  status: 'handed_over',
                  courierName: target?.courierPersonName || o.courierName,
                  handedOverAt: o.handedOverAt ?? nowIso,
                }
              : o
          )
        );
      }
      playSuccessBeep(settings.soundEnabled);
      showToast(`Manifest ${manifestId} resmi diserahkan & seluruh paket otomatis terverifikasi.`);
    },
    [manifests, orders, settings.soundEnabled, showToast]
  );

  const handleReopenManifest = useCallback(
    (manifestId: string) => {
      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId
            ? {
                ...m,
                status: 'open',
                completedAt: null,
              }
            : m
        )
      );
      showToast(`Manifest ${manifestId} dibuka kembali agar dapat diverifikasi atau diedit.`);
    },
    [showToast]
  );

  const handleExportManifestJson = useCallback(
    (manifest: HandoverManifest) => {
      const relatedOrders = orders.filter((o) => manifest.orderIds.includes(o.id));
      const payload = {
        format: 'packsheet_manifest_v1',
        exportedAt: new Date().toISOString(),
        manifest,
        orders: relatedOrders,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${manifest.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`File ${manifest.id}.json diunduh untuk perangkat kurir.`);
    },
    [orders, showToast]
  );

  const handleImportManifestJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as {
          format?: string;
          manifest?: HandoverManifest;
          orders?: PackedOrder[];
        };
        if (!parsed.manifest || !Array.isArray(parsed.orders)) {
          showToast('File manifest JSON tidak valid.');
          return;
        }

        const importedManifest = parsed.manifest;
        const importedOrders = parsed.orders;

        setOrders((prev) => {
          const byId = new Map(prev.map((o) => [o.id, o]));
          for (const ord of importedOrders) {
            if (!byId.has(ord.id)) {
              byId.set(ord.id, ord);
            }
          }
          return Array.from(byId.values());
        });

        setManifests((prev) => {
          const exists = prev.some((m) => m.id === importedManifest.id);
          if (exists) {
            return prev.map((m) => (m.id === importedManifest.id ? importedManifest : m));
          }
          return [importedManifest, ...prev];
        });

        setActiveManifestId(importedManifest.id);
        setActiveTab('courier');
        playSuccessBeep(settings.soundEnabled);
        showToast(`Manifest ${importedManifest.id} berhasil dimuat (${importedOrders.length} paket).`);
      } catch {
        showToast('Gagal membaca file manifest JSON.');
      }
    },
    [settings.soundEnabled, showToast]
  );

  const handleResetSampleData = useCallback(() => {
    const sample = createSampleData();
    setOrders(sample.orders);
    setManifests(sample.manifests);
    setActiveManifestId(sample.manifests[0]?.id ?? null);
    showToast('Data contoh berhasil dimuat ulang.');
  }, [showToast]);

  if (!authToken || !currentUser) {
    if (authLoadError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
            <Lock className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">{authLoadError}</p>
            <button
              type="button"
              onClick={() => void refreshAuthStatus()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      );
    }
    if (!authStatus) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="text-xs font-medium text-slate-500">Memeriksa sesi login...</div>
        </div>
      );
    }
    return <LoginScreen status={authStatus} onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('packing');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
        >
          PackSheet
        </a>

        <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto text-sm font-medium">
          {(
            [
              { id: 'packing', label: 'Packing Grid' },
              { id: 'courier', label: 'Scan Kurir' },
              { id: 'manifests', label: 'Manifest' },
              { id: 'settings', label: 'Pengaturan' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleLogout()}
            title={`Keluar (${currentUser.displayName})`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleOpenCreateManifest(packedOrdersAvailable.map((o) => o.id))
            }
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Serah Terima
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="no-print flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {toastMsg && (
          <div className="mb-3 border border-slate-300 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md flex items-center justify-between">
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-slate-300 hover:text-white ml-4"
            >
              Tutup
            </button>
          </div>
        )}

        {activeTab === 'packing' && (
          <ExcelPackingGrid
            orders={orders}
            couriers={allCouriers}
            autoFocusScanner={settings.autoFocusScanner}
            recentLogs={recentLogs}
            onScanBarcode={handlePackingScan}
            onAddBlankRow={handleAddBlankRow}
            onUpdateOrder={handleUpdateOrder}
            onBulkImportOrders={handleBulkImportOrders}
            onDeleteOrders={handleDeleteOrders}
            onClearAllOrders={handleClearAllOrders}
            onOpenCamera={() => setCameraMode('packing')}
            onStartHandoverFromSelection={(ids) => handleOpenCreateManifest(ids)}
            onStartHandoverForCourier={(courierFilter) =>
              handleOpenCreateManifest(
                packedOrdersAvailable
                  .filter((o) => isCourierCompatible(courierFilter, o.courier))
                  .map((o) => o.id),
                courierFilter
              )
            }
            onSaveCouriers={handleSaveCouriers}
          />
        )}

        {activeTab === 'courier' && (
          <CourierHandoverView
            manifests={manifests}
            orders={orders}
            activeManifestId={activeManifestId}
            onSelectManifest={setActiveManifestId}
            onCourierScan={handleCourierScan}
            onVerifyAllInManifest={handleVerifyAllInManifest}
            onSaveSignature={handleSaveSignature}
            onUpdateManifest={handleUpdateManifest}
            onCompleteManifest={handleCompleteManifest}
            onReopenManifest={handleReopenManifest}
            onOpenBarcodeCameraForCourier={() => setCameraMode('courier-barcode')}
            onOpenCameraForCourier={() => setCameraMode('courier-face')}
            onPrintManifest={setPrintableManifest}
            onImportManifestJson={handleImportManifestJson}
            onExportManifestJson={handleExportManifestJson}
            onRequestNewManifest={() =>
              handleOpenCreateManifest(packedOrdersAvailable.map((o) => o.id))
            }
          />
        )}

        {activeTab === 'manifests' && (
          <ManifestHistoryView
            manifests={manifests}
            orders={orders}
            couriers={allCouriers}
            onOpenCourierScan={(id) => {
              setActiveManifestId(id);
              setActiveTab('courier');
            }}
            onPrintManifest={setPrintableManifest}
            onExportManifestJson={handleExportManifestJson}
            onCreateManifest={() =>
              handleOpenCreateManifest(packedOrdersAvailable.map((o) => o.id))
            }
            onUpdateManifest={handleUpdateManifest}
            onDeleteManifest={handleDeleteManifest}
            onClearAllManifests={handleClearAllManifests}
            onClearManifestCourierData={handleClearManifestCourierData}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            couriers={allCouriers}
            authToken={authToken}
            currentUser={currentUser}
            onSessionUpdated={handleAuthenticated}
            onLogout={() => void handleLogout()}
            onSaveCouriers={handleSaveCouriers}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onResetSampleData={handleResetSampleData}
            onDownloadBackup={() => downloadFullBackupJson(orders, manifests)}
          />
        )}
      </main>

      {/* Create Courier Manifest Modal */}
      {isCreateManifestOpen && (
        <CreateManifestModal
          isOpen={isCreateManifestOpen}
          packedOrders={packedOrdersAvailable}
          couriers={allCouriers}
          initialSelectedIds={manifestInitialIds}
          initialCourierFilter={manifestInitialCourier}
          defaultPackerName={settings.defaultPackerName}
          onClose={() => setIsCreateManifestOpen(false)}
          onConfirm={handleConfirmCreateManifest}
        />
      )}

      {/* Packing & Courier Barcode Camera Modal */}
      {(() => {
        const targetManifest =
          manifests.find((m) => m.id === activeManifestId) ??
          manifests.find((m) => m.status === 'open') ??
          manifests[0] ??
          null;
        return (
          <>
            <CameraScannerModal
              isOpen={cameraMode === 'packing' || cameraMode === 'courier-barcode'}
              title={
                cameraMode === 'courier-barcode'
                  ? 'Kamera Scan Barcode Kurir'
                  : 'Kamera Scan Packing Pesanan'
              }
              subtitle={
                cameraMode === 'courier-barcode'
                  ? 'Pindai barcode resi pada paket untuk verifikasi serah terima kurir.'
                  : 'Pindai barcode resi pada paket yang sudah selesai di-packing.'
              }
              onScan={(code) => {
                if (cameraMode === 'packing') {
                  const res = handlePackingScan(code);
                  return {
                    outcome: res.outcome,
                    message: res.message,
                    trackingNumber: res.trackingNumber,
                    courier: res.courier,
                    recipientName: res.recipientName,
                    paymentType: res.paymentType,
                    codAmount: res.codAmount,
                  };
                }
                if (cameraMode === 'courier-barcode') {
                  if (!targetManifest) {
                    return {
                      outcome: 'error',
                      message: 'Belum ada manifest aktif. Buat manifest serah terima terlebih dahulu.',
                    };
                  }
                  const res = handleCourierScan(targetManifest.id, code);
                  showToast(res.message);
                  return {
                    outcome: res.outcome,
                    message: res.message,
                    trackingNumber: res.trackingNumber,
                    courier: res.courier,
                    recipientName: res.recipientName,
                    paymentType: res.paymentType,
                    codAmount: res.codAmount,
                  };
                }
              }}
              onClose={() => setCameraMode(null)}
            />

            {/* Courier Face Scan Modal for Package Handover */}
            <CourierFaceScanModal
              isOpen={cameraMode === 'courier-face' && targetManifest !== null}
              manifestId={targetManifest?.id ?? ''}
              courierService={targetManifest?.courierService ?? ''}
              courierPersonName={targetManifest?.courierPersonName ?? ''}
              onCaptureFace={(photoDataUrl) => {
                if (targetManifest) {
                  handleSaveCourierFace(targetManifest.id, photoDataUrl);
                }
              }}
              onClose={() => setCameraMode(null)}
            />
          </>
        );
      })()}

      {/* Printable A4 Manifest Modal */}
      <PrintableManifestModal
        manifest={printableManifest}
        orders={orders}
        warehouseName={settings.warehouseName}
        onClose={() => setPrintableManifest(null)}
      />
    </div>
  );
}
