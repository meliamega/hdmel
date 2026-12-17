import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import {
  AppSettings,
  COURIER_OPTIONS,
  CourierCode,
  HandoverManifest,
  PackedOrder,
  PaymentType,
  ScanLogEntry,
  detectCourierFromTracking,
  formatWeightLabel,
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
import {
  signInWithGoogle,
  signOutFirebase,
  subscribeFirebaseAuth,
} from './lib/firebase';
import {
  ensureUserWorkspace,
  indexManifestsByJson,
  indexOrdersByJson,
  serializeSettingsJson,
  subscribeUserManifests,
  subscribeUserOrders,
  subscribeUserSettings,
  syncManifestsDelta,
  syncOrdersDelta,
  syncSettingsToFirestore,
} from './utils/firestoreSync';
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

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [workspaceReadyUid, setWorkspaceReadyUid] = useState<string | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('packing');
  const [orders, setOrders] = useState<PackedOrder[]>(() => loadOrders());
  const [manifests, setManifests] = useState<HandoverManifest[]>(() => loadManifests());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [recentLogs, setRecentLogs] = useState<ScanLogEntry[]>([]);

  const [activeManifestId, setActiveManifestId] = useState<string | null>(
    () => manifests.find((m) => m.status === 'open')?.id ?? manifests[0]?.id ?? null
  );

  const [isCreateManifestOpen, setIsCreateManifestOpen] = useState(false);
  const [manifestInitialIds, setManifestInitialIds] = useState<string[]>([]);
  const [manifestInitialCourier, setManifestInitialCourier] = useState<string | undefined>(undefined);
  const [cameraMode, setCameraMode] = useState<'packing' | 'courier-barcode' | 'courier-face' | null>(null);
  const [printableManifest, setPrintableManifest] = useState<HandoverManifest | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [packingLockMode, setPackingLockMode] = useState<string>('auto');
  const [autoLockedCourier, setAutoLockedCourier] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
      if (!user) {
        setWorkspaceReadyUid(null);
      }
    });
    return unsubscribe;
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    setAuthLoadError(null);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthLoadError('Tidak dapat terhubung ke server autentikasi lokal.');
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

  const ordersRef = useRef<PackedOrder[]>(orders);
  ordersRef.current = orders;
  const manifestsRef = useRef<HandoverManifest[]>(manifests);
  manifestsRef.current = manifests;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const syncedOrdersMapRef = useRef<Map<string, string>>(new Map());
  const syncedManifestsMapRef = useRef<Map<string, string>>(new Map());
  const syncedSettingsJsonRef = useRef<string | null>(null);
  const initialOrdersHydratedRef = useRef(false);
  const initialManifestsHydratedRef = useRef(false);
  const initialSettingsHydratedRef = useRef(false);

  const handleLogout = useCallback(async () => {
    const token = authToken;
    const hasFirebase = Boolean(firebaseUser);
    setAuthToken(null);
    setCurrentUser(null);
    setWorkspaceReadyUid(null);
    setCameraMode(null);
    setIsCreateManifestOpen(false);
    setPrintableManifest(null);
    syncedOrdersMapRef.current = new Map();
    syncedManifestsMapRef.current = new Map();
    syncedSettingsJsonRef.current = null;
    initialOrdersHydratedRef.current = false;
    initialManifestsHydratedRef.current = false;
    initialSettingsHydratedRef.current = false;

    if (token) {
      await logoutSession(token);
    }
    if (hasFirebase) {
      await signOutFirebase();
    }
    void refreshAuthStatus();
  }, [authToken, firebaseUser, refreshAuthStatus]);

  // Firestore Workspace Initialization & Live Subscriptions
  const firebaseUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!firebaseAuthReady || !firebaseUser || !firebaseUid) {
      return;
    }

    let cancelled = false;
    let unsubOrders: (() => void) | null = null;
    let unsubManifests: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;

    syncedOrdersMapRef.current = new Map();
    syncedManifestsMapRef.current = new Map();
    syncedSettingsJsonRef.current = null;
    initialOrdersHydratedRef.current = false;
    initialManifestsHydratedRef.current = false;
    initialSettingsHydratedRef.current = false;

    const handleSyncFailure = (err: unknown) => {
      if (cancelled) return;
      setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
    };

    void (async () => {
      try {
        await ensureUserWorkspace(firebaseUser);
        if (cancelled) return;
        setWorkspaceReadyUid(firebaseUid);

        unsubOrders = subscribeUserOrders(
          firebaseUid,
          (cloudOrders) => {
            if (cancelled) return;
            if (!initialOrdersHydratedRef.current) {
              initialOrdersHydratedRef.current = true;
              if (cloudOrders.length > 0) {
                syncedOrdersMapRef.current = indexOrdersByJson(cloudOrders, firebaseUid);
                ordersRef.current = cloudOrders;
                setOrders(cloudOrders);
                saveOrders(cloudOrders);
              } else if (ordersRef.current.length > 0) {
                void syncOrdersDelta(
                  firebaseUid,
                  ordersRef.current,
                  syncedOrdersMapRef.current
                ).catch(handleSyncFailure);
              }
            } else {
              syncedOrdersMapRef.current = indexOrdersByJson(cloudOrders, firebaseUid);
              ordersRef.current = cloudOrders;
              setOrders(cloudOrders);
              saveOrders(cloudOrders);
            }
          },
          handleSyncFailure
        );

        unsubManifests = subscribeUserManifests(
          firebaseUid,
          (cloudManifests) => {
            if (cancelled) return;
            if (!initialManifestsHydratedRef.current) {
              initialManifestsHydratedRef.current = true;
              if (cloudManifests.length > 0) {
                syncedManifestsMapRef.current = indexManifestsByJson(cloudManifests, firebaseUid);
                manifestsRef.current = cloudManifests;
                setManifests(cloudManifests);
                saveManifests(cloudManifests);
                setActiveManifestId((prev) => {
                  if (prev && cloudManifests.some((m) => m.id === prev)) return prev;
                  return (
                    cloudManifests.find((m) => m.status === 'open')?.id ??
                    cloudManifests[0]?.id ??
                    null
                  );
                });
              } else if (manifestsRef.current.length > 0) {
                void syncManifestsDelta(
                  firebaseUid,
                  manifestsRef.current,
                  syncedManifestsMapRef.current
                ).catch(handleSyncFailure);
              }
            } else {
              syncedManifestsMapRef.current = indexManifestsByJson(cloudManifests, firebaseUid);
              manifestsRef.current = cloudManifests;
              setManifests(cloudManifests);
              saveManifests(cloudManifests);
            }
          },
          handleSyncFailure
        );

        unsubSettings = subscribeUserSettings(
          firebaseUid,
          (cloudSettings) => {
            if (cancelled) return;
            if (!initialSettingsHydratedRef.current) {
              initialSettingsHydratedRef.current = true;
              if (cloudSettings) {
                syncedSettingsJsonRef.current = serializeSettingsJson(cloudSettings, firebaseUid);
                settingsRef.current = cloudSettings;
                setSettings(cloudSettings);
                saveSettings(cloudSettings);
              } else {
                void syncSettingsToFirestore(
                  firebaseUid,
                  settingsRef.current,
                  syncedSettingsJsonRef
                ).catch(handleSyncFailure);
              }
            } else if (cloudSettings) {
              syncedSettingsJsonRef.current = serializeSettingsJson(cloudSettings, firebaseUid);
              settingsRef.current = cloudSettings;
              setSettings(cloudSettings);
              saveSettings(cloudSettings);
            }
          },
          handleSyncFailure
        );
      } catch (err) {
        handleSyncFailure(err);
      }
    })();

    return () => {
      cancelled = true;
      unsubOrders?.();
      unsubManifests?.();
      unsubSettings?.();
    };
  }, [firebaseAuthReady, firebaseUser, firebaseUid]);

  const ordersMountedRef = useRef(false);
  const manifestsMountedRef = useRef(false);
  const settingsMountedRef = useRef(false);
  const ordersDirtyRef = useRef(false);
  const manifestsDirtyRef = useRef(false);

  useEffect(() => {
    if (!ordersMountedRef.current) {
      ordersMountedRef.current = true;
      return;
    }
    ordersDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      ordersDirtyRef.current = false;
      saveOrders(ordersRef.current);
      if (
        firebaseUid &&
        workspaceReadyUid === firebaseUid &&
        initialOrdersHydratedRef.current
      ) {
        void syncOrdersDelta(
          firebaseUid,
          ordersRef.current,
          syncedOrdersMapRef.current
        ).catch((err) => {
          setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
        });
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [orders, firebaseUid, workspaceReadyUid]);

  useEffect(() => {
    if (!manifestsMountedRef.current) {
      manifestsMountedRef.current = true;
      return;
    }
    manifestsDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      manifestsDirtyRef.current = false;
      saveManifests(manifestsRef.current);
      if (
        firebaseUid &&
        workspaceReadyUid === firebaseUid &&
        initialManifestsHydratedRef.current
      ) {
        void syncManifestsDelta(
          firebaseUid,
          manifestsRef.current,
          syncedManifestsMapRef.current
        ).catch((err) => {
          setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
        });
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [manifests, firebaseUid, workspaceReadyUid]);

  useEffect(() => {
    const flushPendingSaves = () => {
      if (ordersDirtyRef.current) {
        ordersDirtyRef.current = false;
        saveOrders(ordersRef.current);
      }
      if (manifestsDirtyRef.current) {
        manifestsDirtyRef.current = false;
        saveManifests(manifestsRef.current);
      }
    };
    window.addEventListener('beforeunload', flushPendingSaves);
    window.addEventListener('pagehide', flushPendingSaves);
    return () => {
      window.removeEventListener('beforeunload', flushPendingSaves);
      window.removeEventListener('pagehide', flushPendingSaves);
      flushPendingSaves();
    };
  }, []);

  useEffect(() => {
    saveSettings(settings);
    if (!settingsMountedRef.current) {
      settingsMountedRef.current = true;
      return;
    }
    if (
      !firebaseUid ||
      workspaceReadyUid !== firebaseUid ||
      !initialSettingsHydratedRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void syncSettingsToFirestore(
        firebaseUid,
        settingsRef.current,
        syncedSettingsJsonRef
      ).catch((err) => {
        setFatalFirestoreError(err instanceof Error ? err : new Error(String(err)));
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [settings, firebaseUid, workspaceReadyUid]);

  const handleConnectGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const handleDisconnectGoogle = useCallback(async () => {
    if (!authToken || !currentUser) {
      await handleLogout();
      return;
    }
    setWorkspaceReadyUid(null);
    syncedOrdersMapRef.current = new Map();
    syncedManifestsMapRef.current = new Map();
    syncedSettingsJsonRef.current = null;
    initialOrdersHydratedRef.current = false;
    initialManifestsHydratedRef.current = false;
    initialSettingsHydratedRef.current = false;
    await signOutFirebase();
  }, [authToken, currentUser, handleLogout]);

  const handleSyncCloudNow = useCallback(async () => {
    if (!firebaseUser) return;
    setIsSyncingCloud(true);
    try {
      await ensureUserWorkspace(firebaseUser);
      await syncOrdersDelta(firebaseUser.uid, ordersRef.current, syncedOrdersMapRef.current);
      await syncManifestsDelta(
        firebaseUser.uid,
        manifestsRef.current,
        syncedManifestsMapRef.current
      );
      await syncSettingsToFirestore(
        firebaseUser.uid,
        settingsRef.current,
        syncedSettingsJsonRef
      );
    } finally {
      setIsSyncingCloud(false);
    }
  }, [firebaseUser]);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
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

  const activeLockedPackingCourier = useMemo(() => {
    if (packingLockMode === 'off') return null;
    if (packingLockMode === 'auto') return autoLockedCourier;
    return packingLockMode;
  }, [packingLockMode, autoLockedCourier]);

  const packingLockModeRef = useRef<string>(packingLockMode);
  packingLockModeRef.current = packingLockMode;
  const activeLockedPackingCourierRef = useRef<string | null>(activeLockedPackingCourier);
  activeLockedPackingCourierRef.current = activeLockedPackingCourier;

  const handlePackingScan = useCallback(
    (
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
    ): {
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
      needsLabelEnrichment?: boolean;
    } => {
      const parsed = parseScannedBarcodeInput(rawCode);
      const code = parsed.trackingNumber;
      if (!code) {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Kode barcode kosong atau tidak terbaca. Coba lagi.' };
      }

      const fallbackCourier = allCouriers[0] || 'Lainnya';
      let courier: CourierCode = settings.autoDetectCourier
        ? parsed.detectedCourier
        : fallbackCourier;
      if (allCouriers.length > 0 && !allCouriers.includes(courier)) {
        const detectedGroup = getCourierTheme(courier).group;
        const matchedOwnerCourier = allCouriers.find(
          (c) => getCourierTheme(c).group === detectedGroup
        );
        if (matchedOwnerCourier) {
          courier = matchedOwnerCourier;
        } else if (!settings.autoDetectCourier || courier === 'Lainnya') {
          courier = fallbackCourier;
        }
      }

      const recipientName =
        parsed.recipientName || scanDefaults?.recipientName?.trim() || 'Pelanggan';
      const detectedWeight =
        parsed.weightGrams && parsed.weightGrams > 0
          ? parsed.weightGrams
          : scanDefaults?.weightGrams && scanDefaults.weightGrams > 0
            ? scanDefaults.weightGrams
            : undefined;
      const weightGrams =
        detectedWeight ??
        (scanDefaults?.defaultWeightGrams && scanDefaults.defaultWeightGrams > 0
          ? Math.round(scanDefaults.defaultWeightGrams)
          : 500);
      const itemSummary =
        parsed.itemSummary || scanDefaults?.itemSummary?.trim() || 'Paket Sudah Packing';
      const paymentType: PaymentType =
        parsed.paymentType ??
        scanDefaults?.paymentType ??
        ((parsed.codAmount ?? scanDefaults?.codAmount ?? 0) > 0 ? 'cod' : 'non_cod');
      const codAmount =
        parsed.codAmount ?? (paymentType === 'cod' ? scanDefaults?.codAmount ?? 0 : 0);

      if (scanDefaults?.switchLockToScanned) {
        if (packingLockModeRef.current === 'auto' || packingLockModeRef.current === 'off') {
          packingLockModeRef.current = 'auto';
          setPackingLockMode('auto');
          setAutoLockedCourier(courier);
        } else {
          packingLockModeRef.current = courier;
          setPackingLockMode(courier);
        }
        activeLockedPackingCourierRef.current = courier;
      }

      const lockedTarget = scanDefaults?.bypassCourierLock
        ? null
        : activeLockedPackingCourierRef.current;

      if (lockedTarget) {
        const isMismatch =
          packingLockModeRef.current === 'auto'
            ? getCourierTheme(lockedTarget).group !== getCourierTheme(courier).group
            : lockedTarget !== courier;

        if (isMismatch) {
          playErrorBeep(settings.soundEnabled);
          const msg = `Beda kode ekspedisi! Scan terkunci ke ${lockedTarget}, sedangkan resi ${code} adalah ${courier} — tidak bisa langsung masuk. Coba lagi.`;
          pushLog({ code, mode: 'packing', outcome: 'error', message: msg });
          return {
            outcome: 'error',
            message: msg,
            trackingNumber: code,
            courier,
            expectedCourier: lockedTarget,
            rejectedDifferentCourier: true,
            recipientName,
            weightGrams,
            paymentType,
            codAmount,
          };
        }
      }

      const currentOrders = ordersRef.current;
      const normalizedKey = normalizeTrackingKey(code);
      const existingIdx = currentOrders.findIndex(
        (o) =>
          o.trackingNumber.toUpperCase() === code ||
          (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey)
      );

      if (existingIdx >= 0) {
        const existing = currentOrders[existingIdx];
        if (existing.status === 'unpacked') {
          const nowIso = new Date().toISOString();
          const updatedOrder: PackedOrder = {
            ...existing,
            status: 'packed',
            packedAt: nowIso,
            packerName: existing.packerName || settings.defaultPackerName,
            recipientName:
              existing.recipientName && existing.recipientName !== 'Pelanggan' && existing.recipientName !== 'Nama Penerima'
                ? existing.recipientName
                : recipientName,
            weightGrams:
              detectedWeight !== undefined ? detectedWeight : existing.weightGrams || weightGrams,
            itemSummary:
              existing.itemSummary && existing.itemSummary !== 'Isi Paket' && existing.itemSummary !== 'Paket Reguler'
                ? existing.itemSummary
                : itemSummary,
            paymentType: existing.codAmount > 0 ? 'cod' : paymentType,
            codAmount: existing.codAmount > 0 ? existing.codAmount : codAmount,
          };

          ordersRef.current = currentOrders.map((o) => (o.id === existing.id ? updatedOrder : o));
          setOrders((prev) => prev.map((o) => (o.id === existing.id ? updatedOrder : o)));

          if (
            packingLockModeRef.current === 'auto' &&
            !activeLockedPackingCourierRef.current &&
            !scanDefaults?.bypassCourierLock
          ) {
            activeLockedPackingCourierRef.current = existing.courier;
            setAutoLockedCourier(existing.courier);
          }

          playSuccessBeep(settings.soundEnabled);
          const updatedPayType = getOrderPaymentType(updatedOrder);
          const payLabel =
            updatedPayType === 'cod'
              ? updatedOrder.codAmount > 0
                ? `COD Rp ${updatedOrder.codAmount.toLocaleString('id-ID')}`
                : 'COD'
              : 'Non-COD';
          const message = `Berhasil di-packing: ${updatedOrder.trackingNumber} · ${updatedOrder.courier} · ${updatedOrder.recipientName} · ${formatWeightLabel(updatedOrder.weightGrams)} · ${payLabel}.`;
          pushLog({ code, mode: 'packing', outcome: 'success', message });
          return {
            outcome: 'success',
            message,
            orderId: updatedOrder.id,
            trackingNumber: updatedOrder.trackingNumber,
            courier: updatedOrder.courier,
            recipientName: updatedOrder.recipientName,
            weightGrams: updatedOrder.weightGrams,
            paymentType: updatedPayType,
            codAmount: updatedOrder.codAmount,
            needsLabelEnrichment:
              (!parsed.recipientName &&
                (updatedOrder.recipientName === 'Pelanggan' ||
                  updatedOrder.recipientName === 'Nama Penerima')) ||
              detectedWeight === undefined,
          };
        }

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
              : 'Sudah di-packing';
        const message = `Terdata (#${existingIdx + 1}): ${code} · ${existing.courier} · ${existing.recipientName} · ${formatWeightLabel(existing.weightGrams)} · ${payLabel} (${statusText}).`;
        pushLog({ code, mode: 'packing', outcome: 'duplicate', message });
        return {
          outcome: 'duplicate',
          message,
          orderId: existing.id,
          trackingNumber: existing.trackingNumber,
          courier: existing.courier,
          recipientName: existing.recipientName,
          weightGrams: existing.weightGrams,
          paymentType: existingPayType,
          codAmount: existing.codAmount,
        };
      }

      const newId = createId('ord');
      const nowIso = new Date().toISOString();

      const newOrder: PackedOrder = {
        id: newId,
        trackingNumber: code,
        orderRef: `#${Date.now().toString().slice(-6)}`,
        courier,
        recipientName,
        itemSummary,
        qty: 1,
        weightGrams,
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

      ordersRef.current = [newOrder, ...currentOrders];
      setOrders((prev) => [newOrder, ...prev]);

      if (
        packingLockModeRef.current === 'auto' &&
        !activeLockedPackingCourierRef.current &&
        !scanDefaults?.bypassCourierLock
      ) {
        activeLockedPackingCourierRef.current = courier;
        setAutoLockedCourier(courier);
      }

      playSuccessBeep(settings.soundEnabled);
      const payLabel =
        paymentType === 'cod'
          ? codAmount > 0
            ? `COD Rp ${codAmount.toLocaleString('id-ID')}`
            : 'COD'
          : 'Non-COD';
      const message = `Tercatat: ${code} · ${courier} · ${recipientName} · ${formatWeightLabel(weightGrams)} · ${payLabel}.`;
      pushLog({ code, mode: 'packing', outcome: 'success', message });
      return {
        outcome: 'success',
        message,
        orderId: newId,
        trackingNumber: code,
        courier,
        recipientName,
        weightGrams,
        paymentType,
        codAmount,
        needsLabelEnrichment: !parsed.recipientName || detectedWeight === undefined,
      };
    },
    [allCouriers, settings.autoDetectCourier, settings.defaultPackerName, settings.soundEnabled, pushLog]
  );

  const handleAddBlankRow = useCallback(
    (count = 1) => {
      const safeCount = Math.max(1, Math.min(25, Math.round(count)));
      const baseTime = Date.now();
      const defaultCourier =
        activeLockedPackingCourierRef.current || allCouriers[0] || 'Lainnya';
      const newRows: PackedOrder[] = [];
      for (let i = 0; i < safeCount; i += 1) {
        const num = ordersRef.current.length + safeCount - i;
        const ts = new Date(baseTime - i * 1000).toISOString();
        newRows.push({
          id: createId('ord'),
          trackingNumber: `RESI-${String(num).padStart(4, '0')}`,
          orderRef: `#${String(baseTime + i).slice(-6)}`,
          courier: defaultCourier,
          recipientName: 'Nama Penerima',
          itemSummary: 'Isi Paket',
          qty: 1,
          weightGrams: 500,
          codAmount: 0,
          paymentType: 'non_cod',
          status: 'unpacked',
          packedAt: ts,
          packerName: settings.defaultPackerName,
          manifestId: null,
          courierName: '',
          handedOverAt: null,
          notes: '',
        });
      }
      setOrders((prev) => [...newRows, ...prev]);
    },
    [allCouriers, settings.defaultPackerName]
  );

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
          status: row.status === 'unpacked' ? 'unpacked' : 'packed',
          packedAt: row.packedAt || nowIso,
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
    setAutoLockedCourier(null);
    activeLockedPackingCourierRef.current = null;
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
      weightGrams?: number;
      paymentType?: PaymentType;
      codAmount?: number;
    } => {
      const currentManifests = manifestsRef.current;
      const currentOrders = ordersRef.current;
      const parsed = parseScannedBarcodeInput(rawCode);
      const code = parsed.trackingNumber;
      if (!code) {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Kode barcode kosong atau tidak terbaca. Coba lagi.' };
      }
      const manifest = currentManifests.find((m) => m.id === manifestId);
      if (!manifest) {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Manifest tidak ditemukan.' };
      }
      if (manifest.status === 'completed') {
        playErrorBeep(settings.soundEnabled);
        return { outcome: 'error', message: 'Manifest sudah selesai dan terkunci.' };
      }

      const normalizedKey = normalizeTrackingKey(code);
      const manifestOrderIdSet = new Set(manifest.orderIds);
      const matchedOrder = currentOrders.find(
        (o) =>
          manifestOrderIdSet.has(o.id) &&
          (o.trackingNumber.trim().toUpperCase() === code ||
            (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey))
      );

      if (!matchedOrder) {
        playErrorBeep(settings.soundEnabled);
        const elsewhere = currentOrders.find(
          (o) =>
            o.trackingNumber.trim().toUpperCase() === code ||
            (normalizedKey.length >= 4 && normalizeTrackingKey(o.trackingNumber) === normalizedKey)
        );
        const detectedMatchesManifest = isCourierCompatible(
          manifest.courierService,
          parsed.detectedCourier
        );
        let msg = detectedMatchesManifest
          ? `Resi ${code} (${parsed.detectedCourier}) tidak ditemukan di sistem packing maupun manifest ini! Coba lagi.`
          : `BEDA KODE EKSPEDISI! Resi ${code} terdeteksi ${parsed.detectedCourier}, tidak bisa langsung masuk ke manifest ${manifest.courierService}! Coba lagi.`;
        if (elsewhere) {
          const sameCourierGroup = isCourierCompatible(manifest.courierService, elsewhere.courier);
          msg = sameCourierGroup
            ? `Resi ${code} (${elsewhere.courier} · ${elsewhere.recipientName}) belum dimasukkan ke manifest ${manifest.id}! Coba lagi.`
            : `BEDA KODE EKSPEDISI! Resi ${code} adalah paket ${elsewhere.courier} (${elsewhere.recipientName}), tidak bisa langsung masuk ke manifest ${manifest.courierService}! Coba lagi.`;
        }
        pushLog({ code, mode: 'courier', outcome: 'error', message: msg });
        return {
          outcome: 'error',
          message: msg,
          trackingNumber: code,
          courier: elsewhere?.courier ?? parsed.detectedCourier,
          recipientName: elsewhere?.recipientName ?? parsed.recipientName,
          weightGrams: elsewhere?.weightGrams ?? parsed.weightGrams,
          paymentType: elsewhere ? getOrderPaymentType(elsewhere) : parsed.paymentType,
          codAmount: elsewhere?.codAmount ?? parsed.codAmount,
        };
      }

      if (
        manifest.courierService !== 'Semua Ekspedisi' &&
        !isCourierCompatible(manifest.courierService, matchedOrder.courier)
      ) {
        playErrorBeep(settings.soundEnabled);
        const msg = `BEDA KODE EKSPEDISI! Resi ${matchedOrder.trackingNumber} adalah ${matchedOrder.courier}, tidak bisa langsung masuk ke manifest ${manifest.courierService}. Coba lagi.`;
        pushLog({ code, mode: 'courier', outcome: 'error', message: msg });
        return {
          outcome: 'error',
          message: msg,
          trackingNumber: matchedOrder.trackingNumber,
          courier: matchedOrder.courier,
          recipientName: matchedOrder.recipientName,
          weightGrams: matchedOrder.weightGrams,
          paymentType: getOrderPaymentType(matchedOrder),
          codAmount: matchedOrder.codAmount,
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
        const msg = `Scan ganda: ${matchedOrder.trackingNumber} · ${matchedOrder.courier} · ${matchedOrder.recipientName} · ${formatWeightLabel(matchedOrder.weightGrams)} (${payLabel}).`;
        pushLog({ code, mode: 'courier', outcome: 'duplicate', message: msg });
        return {
          outcome: 'duplicate',
          message: msg,
          trackingNumber: matchedOrder.trackingNumber,
          courier: matchedOrder.courier,
          recipientName: matchedOrder.recipientName,
          weightGrams: matchedOrder.weightGrams,
          paymentType: payType,
          codAmount: matchedOrder.codAmount,
        };
      }

      const nowIso = new Date().toISOString();
      manifestsRef.current = currentManifests.map((m) =>
        m.id === manifestId
          ? {
              ...m,
              scannedTrackingNumbers: [...m.scannedTrackingNumbers, matchedOrder.trackingNumber],
            }
          : m
      );
      ordersRef.current = currentOrders.map((o) =>
        o.id === matchedOrder.id
          ? {
              ...o,
              status: 'handed_over',
              courierName: manifest.courierPersonName,
              handedOverAt: nowIso,
            }
          : o
      );

      setManifests((prev) =>
        prev.map((m) =>
          m.id === manifestId && !m.scannedTrackingNumbers.includes(matchedOrder.trackingNumber)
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
      const msg = `Terverifikasi: ${matchedOrder.trackingNumber} · ${matchedOrder.courier} · ${matchedOrder.recipientName} · ${formatWeightLabel(matchedOrder.weightGrams)} · ${payLabel}.`;
      pushLog({ code, mode: 'courier', outcome: 'success', message: msg });
      return {
        outcome: 'success',
        message: msg,
        trackingNumber: matchedOrder.trackingNumber,
        courier: matchedOrder.courier,
        recipientName: matchedOrder.recipientName,
        weightGrams: matchedOrder.weightGrams,
        paymentType: payType,
        codAmount: matchedOrder.codAmount,
      };
    },
    [settings.soundEnabled, pushLog]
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

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const isAuthenticated = Boolean((authToken && currentUser) || firebaseUser);

  if (!isAuthenticated) {
    if (!firebaseAuthReady || (!authStatus && !authLoadError)) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="text-xs font-medium text-slate-500">Memeriksa sesi login...</div>
        </div>
      );
    }
    return (
      <LoginScreen
        status={authStatus}
        onAuthenticated={handleAuthenticated}
        onGoogleAuthenticated={() => setActiveTab('packing')}
      />
    );
  }

  const activeUserLabel =
    currentUser?.displayName ?? firebaseUser?.displayName ?? firebaseUser?.email ?? 'Akun';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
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

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void handleLogout()}
            title={`Keluar (${activeUserLabel})`}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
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
            soundEnabled={settings.soundEnabled}
            packingLockMode={packingLockMode}
            activeLockedCourier={activeLockedPackingCourier}
            onChangePackingLockMode={(mode) => {
              setPackingLockMode(mode);
              if (mode === 'auto' || mode === 'off') {
                setAutoLockedCourier(null);
              }
            }}
            onResetAutoLock={() => setAutoLockedCourier(null)}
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
            soundEnabled={settings.soundEnabled}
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
            firebaseUser={firebaseUser}
            isSyncingCloud={isSyncingCloud}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            onSyncCloudNow={handleSyncCloudNow}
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
              lockNotice={
                cameraMode === 'packing'
                  ? activeLockedPackingCourier
                    ? `Kunci Ekspedisi: ${activeLockedPackingCourier}`
                    : packingLockMode === 'off'
                      ? 'Mode Campur (Semua Ekspedisi)'
                      : 'Kunci Otomatis: Mengikuti scan pertama'
                  : targetManifest
                    ? `Manifest: ${targetManifest.courierService}`
                    : null
              }
              soundEnabled={settings.soundEnabled}
              onEnrichOrder={cameraMode === 'packing' ? handleUpdateOrder : undefined}
              onScan={(code, scanDefaults) => {
                if (cameraMode === 'packing') {
                  const res = handlePackingScan(code, scanDefaults);
                  return {
                    outcome: res.outcome,
                    message: res.message,
                    orderId: res.orderId,
                    trackingNumber: res.trackingNumber,
                    courier: res.courier,
                    recipientName: res.recipientName,
                    weightGrams: res.weightGrams,
                    paymentType: res.paymentType,
                    codAmount: res.codAmount,
                    needsLabelEnrichment: res.needsLabelEnrichment,
                  };
                }
                if (cameraMode === 'courier-barcode') {
                  if (!targetManifest) {
                    playErrorBeep(settings.soundEnabled);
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
                    weightGrams: res.weightGrams,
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
