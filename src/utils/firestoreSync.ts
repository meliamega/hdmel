import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AppSettings,
  COURIER_OPTIONS,
  HandoverManifest,
  PackedOrder,
  getOrderPaymentType,
} from '../types/packing';
import { DEFAULT_SETTINGS } from './storage';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function clampStr(val: string | null | undefined, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampOptionalStr(val: string | null | undefined, maxLen: number): string | null {
  if (typeof val !== 'string' || val.length === 0) return null;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

function clampNumber(val: unknown, maxVal: number, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(0, Math.min(maxVal, n));
}

export function sanitizeDocId(rawId: string, fallbackPrefix = 'item'): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned && SAFE_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function serializeOrderData(order: PackedOrder, uid: string) {
  const safeId = sanitizeDocId(order.id, 'ord');
  const paymentType = getOrderPaymentType(order);
  const status: PackedOrder['status'] =
    order.status === 'unpacked' ||
    order.status === 'queued_for_courier' ||
    order.status === 'handed_over'
      ? order.status
      : 'packed';

  return {
    id: safeId,
    ownerId: uid,
    trackingNumber: clampStr(order.trackingNumber, 128, 'UNKNOWN'),
    orderRef: clampStr(order.orderRef, 64, ''),
    courier: clampStr(order.courier, 100, 'Lainnya'),
    recipientName: clampStr(order.recipientName, 120, ''),
    itemSummary: clampStr(order.itemSummary, 300, ''),
    qty: clampNumber(order.qty, 100000, 1),
    weightGrams: clampNumber(order.weightGrams, 10000000, 0),
    codAmount: clampNumber(order.codAmount, 1000000000, 0),
    paymentType,
    status,
    packedAt: clampStr(order.packedAt, 64, new Date().toISOString()),
    packerName: clampStr(order.packerName, 100, ''),
    manifestId: order.manifestId ? sanitizeDocId(order.manifestId, 'MNF') : null,
    courierName: clampStr(order.courierName, 120, ''),
    handedOverAt: clampOptionalStr(order.handedOverAt, 64),
    notes: clampStr(order.notes, 500, ''),
  };
}

function serializeManifestData(manifest: HandoverManifest, uid: string) {
  const safeId = sanitizeDocId(manifest.id, 'MNF');
  const orderIds = Array.isArray(manifest.orderIds)
    ? manifest.orderIds.filter((s) => typeof s === 'string').map((s) => clampStr(s, 128)).slice(0, 500)
    : [];
  const scannedTrackingNumbers = Array.isArray(manifest.scannedTrackingNumbers)
    ? manifest.scannedTrackingNumbers
        .filter((s) => typeof s === 'string')
        .map((s) => clampStr(s, 128))
        .slice(0, 500)
    : [];

  return {
    id: safeId,
    ownerId: uid,
    createdAtIso: clampStr(manifest.createdAt, 64, new Date().toISOString()),
    courierService: clampStr(manifest.courierService, 100, 'Semua Ekspedisi'),
    courierPersonName: clampStr(manifest.courierPersonName, 120, ''),
    courierPhone: clampStr(manifest.courierPhone, 40, ''),
    vehiclePlate: clampStr(manifest.vehiclePlate, 32, ''),
    packerName: clampStr(manifest.packerName, 100, ''),
    orderIds,
    scannedTrackingNumbers,
    status: manifest.status === 'completed' ? ('completed' as const) : ('open' as const),
    completedAt: clampOptionalStr(manifest.completedAt, 64),
    signatureDataUrl: clampOptionalStr(manifest.signatureDataUrl, 250000),
    packerSignatureDataUrl: clampOptionalStr(manifest.packerSignatureDataUrl, 250000),
    courierFacePhotoUrl: clampOptionalStr(manifest.courierFacePhotoUrl, 250000),
    courierFaceVerifiedAt: clampOptionalStr(manifest.courierFaceVerifiedAt, 64),
  };
}

function serializeSettingsData(settings: AppSettings, uid: string) {
  const couriers = Array.isArray(settings.couriers)
    ? settings.couriers.filter((s) => typeof s === 'string').map((s) => clampStr(s, 128)).slice(0, 100)
    : [...COURIER_OPTIONS];
  const customCouriers = Array.isArray(settings.customCouriers)
    ? settings.customCouriers.filter((s) => typeof s === 'string').map((s) => clampStr(s, 128)).slice(0, 100)
    : [];

  return {
    ownerId: uid,
    defaultPackerName: clampStr(settings.defaultPackerName, 100, ''),
    warehouseName: clampStr(settings.warehouseName, 120, DEFAULT_SETTINGS.warehouseName),
    soundEnabled: Boolean(settings.soundEnabled),
    autoDetectCourier: Boolean(settings.autoDetectCourier),
    autoFocusScanner: Boolean(settings.autoFocusScanner),
    customCouriers,
    couriers,
  };
}

export async function ensureUserWorkspace(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const nowIso = new Date().toISOString();
  const payload = {
    uid: user.uid,
    email: clampStr(user.email, 254, 'user@packsheet.local'),
    displayName: clampStr(user.displayName || user.email?.split('@')[0], 120, 'Pengguna PackSheet'),
    photoUrl: clampOptionalStr(user.photoURL, 512),
    lastLoginAt: nowIso,
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: payload.displayName,
        email: payload.email,
        photoUrl: payload.photoUrl,
        lastLoginAt: payload.lastLoginAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserOrders(
  uid: string,
  onOrders: (orders: PackedOrder[], fromSnapshot: boolean) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}/orders`;
  const q = query(
    collection(db, 'users', uid, 'orders'),
    where('ownerId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: PackedOrder[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          trackingNumber: String(data.trackingNumber ?? ''),
          orderRef: String(data.orderRef ?? ''),
          courier: String(data.courier ?? 'Lainnya'),
          recipientName: String(data.recipientName ?? ''),
          itemSummary: String(data.itemSummary ?? ''),
          qty: Number(data.qty ?? 1),
          weightGrams: Number(data.weightGrams ?? 0),
          codAmount: Number(data.codAmount ?? 0),
          paymentType: data.paymentType === 'cod' ? 'cod' : 'non_cod',
          status:
            data.status === 'unpacked' ||
            data.status === 'queued_for_courier' ||
            data.status === 'handed_over'
              ? data.status
              : 'packed',
          packedAt: String(data.packedAt ?? new Date().toISOString()),
          packerName: String(data.packerName ?? ''),
          manifestId: typeof data.manifestId === 'string' ? data.manifestId : null,
          courierName: String(data.courierName ?? ''),
          handedOverAt: typeof data.handedOverAt === 'string' ? data.handedOverAt : null,
          notes: String(data.notes ?? ''),
        };
      });
      list.sort((a, b) => b.packedAt.localeCompare(a.packedAt));
      onOrders(list, true);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
          return;
        }
        throw wrapped;
      }
    }
  );
}

export function subscribeUserManifests(
  uid: string,
  onManifests: (manifests: HandoverManifest[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}/manifests`;
  const q = query(
    collection(db, 'users', uid, 'manifests'),
    where('ownerId', '==', uid),
    limit(300)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: HandoverManifest[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          createdAt: String(data.createdAtIso ?? new Date().toISOString()),
          courierService: String(data.courierService ?? 'Semua Ekspedisi'),
          courierPersonName: String(data.courierPersonName ?? ''),
          courierPhone: String(data.courierPhone ?? ''),
          vehiclePlate: String(data.vehiclePlate ?? ''),
          packerName: String(data.packerName ?? ''),
          orderIds: Array.isArray(data.orderIds) ? data.orderIds.map(String) : [],
          scannedTrackingNumbers: Array.isArray(data.scannedTrackingNumbers)
            ? data.scannedTrackingNumbers.map(String)
            : [],
          status: data.status === 'completed' ? 'completed' : 'open',
          completedAt: typeof data.completedAt === 'string' ? data.completedAt : null,
          signatureDataUrl:
            typeof data.signatureDataUrl === 'string' ? data.signatureDataUrl : null,
          packerSignatureDataUrl:
            typeof data.packerSignatureDataUrl === 'string' ? data.packerSignatureDataUrl : null,
          courierFacePhotoUrl:
            typeof data.courierFacePhotoUrl === 'string' ? data.courierFacePhotoUrl : null,
          courierFaceVerifiedAt:
            typeof data.courierFaceVerifiedAt === 'string' ? data.courierFaceVerifiedAt : null,
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onManifests(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
          return;
        }
        throw wrapped;
      }
    }
  );
}

export function subscribeUserSettings(
  uid: string,
  onSettings: (settings: AppSettings | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}/settings`;
  const q = query(
    collection(db, 'users', uid, 'settings'),
    where('ownerId', '==', uid),
    limit(1)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onSettings(null);
        return;
      }
      const data = snapshot.docs[0].data();
      onSettings({
        defaultPackerName: String(data.defaultPackerName ?? ''),
        warehouseName: String(data.warehouseName ?? DEFAULT_SETTINGS.warehouseName),
        soundEnabled: Boolean(data.soundEnabled ?? true),
        autoDetectCourier: Boolean(data.autoDetectCourier ?? true),
        autoFocusScanner: Boolean(data.autoFocusScanner ?? true),
        customCouriers: Array.isArray(data.customCouriers) ? data.customCouriers.map(String) : [],
        couriers: Array.isArray(data.couriers) ? data.couriers.map(String) : [...COURIER_OPTIONS],
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
          return;
        }
        throw wrapped;
      }
    }
  );
}

const ORDER_DETAILS_KEYS = new Set([
  'packedAt',
  'trackingNumber',
  'orderRef',
  'courier',
  'recipientName',
  'itemSummary',
  'qty',
  'weightGrams',
  'codAmount',
  'paymentType',
  'packerName',
  'notes',
]);

const ORDER_PACKING_TOGGLE_KEYS = new Set([
  'status',
  'packedAt',
  'recipientName',
  'itemSummary',
  'weightGrams',
  'codAmount',
  'paymentType',
  'packerName',
]);

const ORDER_HANDOVER_KEYS = new Set([
  'status',
  'manifestId',
  'courierName',
  'handedOverAt',
  'packerName',
]);

export async function syncOrdersDelta(
  uid: string,
  nextOrders: PackedOrder[],
  lastSyncedMap: Map<string, string>
): Promise<void> {
  const currentById = new Map<string, ReturnType<typeof serializeOrderData>>();
  for (const ord of nextOrders) {
    const serialized = serializeOrderData(ord, uid);
    currentById.set(serialized.id, serialized);
  }

  // Creates & Deletes via chunks of <= 400
  const creates: Array<{ id: string; data: ReturnType<typeof serializeOrderData> }> = [];
  const deletes: string[] = [];
  const updates: Array<{
    id: string;
    prev: Record<string, unknown>;
    next: ReturnType<typeof serializeOrderData>;
  }> = [];

  for (const [id, data] of currentById.entries()) {
    const nextJson = JSON.stringify(data);
    const prevJson = lastSyncedMap.get(id);
    if (!prevJson) {
      creates.push({ id, data });
    } else if (prevJson !== nextJson) {
      updates.push({ id, prev: JSON.parse(prevJson) as Record<string, unknown>, next: data });
    }
  }

  for (const prevId of lastSyncedMap.keys()) {
    if (!currentById.has(prevId)) {
      deletes.push(prevId);
    }
  }

  // Batch creates & deletes
  if (creates.length > 0 || deletes.length > 0) {
    const ops: Array<
      | { kind: 'create'; id: string; data: ReturnType<typeof serializeOrderData> }
      | { kind: 'delete'; id: string }
    > = [
      ...creates.map((c) => ({ kind: 'create' as const, id: c.id, data: c.data })),
      ...deletes.map((id) => ({ kind: 'delete' as const, id })),
    ];

    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'users', uid, 'orders', op.id);
        if (op.kind === 'create') {
          batch.set(ref, {
            ...op.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(ref);
        }
      }
      try {
        await batch.commit();
        for (const op of chunk) {
          if (op.kind === 'create') {
            lastSyncedMap.set(op.id, JSON.stringify(op.data));
          } else {
            lastSyncedMap.delete(op.id);
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/orders`);
      }
    }
  }

  // Targeted action-aligned updates
  for (const item of updates) {
    const ref = doc(db, 'users', uid, 'orders', item.id);
    const path = `users/${uid}/orders/${item.id}`;
    const changedKeys = (Object.keys(item.next) as Array<keyof typeof item.next>).filter(
      (k) => JSON.stringify(item.prev[k]) !== JSON.stringify(item.next[k])
    );
    if (changedKeys.length === 0) continue;

    const detailsKeys = changedKeys.filter((k) => ORDER_DETAILS_KEYS.has(k));
    const handoverKeys = changedKeys.filter((k) => ORDER_HANDOVER_KEYS.has(k));
    const onlyDetails = changedKeys.every((k) => ORDER_DETAILS_KEYS.has(k));
    const onlyHandover = changedKeys.every((k) => ORDER_HANDOVER_KEYS.has(k));
    const prevStatus = item.prev.status;
    const isPackingToggle =
      (prevStatus === 'unpacked' || prevStatus === 'packed') &&
      (item.next.status === 'unpacked' || item.next.status === 'packed') &&
      changedKeys.every((k) => ORDER_PACKING_TOGGLE_KEYS.has(k));

    try {
      if (onlyDetails || onlyHandover || isPackingToggle) {
        const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        for (const k of changedKeys) {
          patch[k] = item.next[k];
        }
        await updateDoc(ref, patch);
      } else {
        if (detailsKeys.length > 0) {
          const patchA: Record<string, unknown> = { updatedAt: serverTimestamp() };
          for (const k of detailsKeys) patchA[k] = item.next[k];
          await updateDoc(ref, patchA);
        }
        if (handoverKeys.length > 0) {
          const patchB: Record<string, unknown> = { updatedAt: serverTimestamp() };
          for (const k of handoverKeys) patchB[k] = item.next[k];
          await updateDoc(ref, patchB);
        }
      }
      lastSyncedMap.set(item.id, JSON.stringify(item.next));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

const MANIFEST_INFO_KEYS = new Set([
  'courierService',
  'courierPersonName',
  'courierPhone',
  'vehiclePlate',
  'packerName',
]);

const MANIFEST_VERIFICATION_KEYS = new Set([
  'scannedTrackingNumbers',
  'signatureDataUrl',
  'packerSignatureDataUrl',
  'courierFacePhotoUrl',
  'courierFaceVerifiedAt',
  'orderIds',
]);

export async function syncManifestsDelta(
  uid: string,
  nextManifests: HandoverManifest[],
  lastSyncedMap: Map<string, string>
): Promise<void> {
  const currentById = new Map<string, ReturnType<typeof serializeManifestData>>();
  for (const m of nextManifests) {
    const serialized = serializeManifestData(m, uid);
    currentById.set(serialized.id, serialized);
  }

  for (const prevId of Array.from(lastSyncedMap.keys())) {
    if (!currentById.has(prevId)) {
      const path = `users/${uid}/manifests/${prevId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'manifests', prevId));
        lastSyncedMap.delete(prevId);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  }

  for (const [id, data] of currentById.entries()) {
    const nextJson = JSON.stringify(data);
    const prevJson = lastSyncedMap.get(id);
    const path = `users/${uid}/manifests/${id}`;
    const ref = doc(db, 'users', uid, 'manifests', id);

    if (!prevJson) {
      try {
        await setDoc(ref, {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        lastSyncedMap.set(id, nextJson);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      continue;
    }

    if (prevJson === nextJson) continue;
    const prev = JSON.parse(prevJson) as ReturnType<typeof serializeManifestData>;

    try {
      if (prev.status === 'open' && data.status === 'completed') {
        await updateDoc(ref, {
          status: 'completed',
          completedAt: data.completedAt ?? new Date().toISOString(),
          scannedTrackingNumbers: data.scannedTrackingNumbers,
          updatedAt: serverTimestamp(),
        });
      } else if (prev.status === 'completed' && data.status === 'open') {
        await updateDoc(ref, {
          status: 'open',
          completedAt: null,
          updatedAt: serverTimestamp(),
        });
      } else {
        const changedKeys = (Object.keys(data) as Array<keyof typeof data>).filter(
          (k) => JSON.stringify(prev[k]) !== JSON.stringify(data[k])
        );
        const infoKeys = changedKeys.filter((k) => MANIFEST_INFO_KEYS.has(k));
        const verifyKeys = changedKeys.filter((k) => MANIFEST_VERIFICATION_KEYS.has(k));

        if (infoKeys.length > 0) {
          const patchInfo: Record<string, unknown> = { updatedAt: serverTimestamp() };
          for (const k of infoKeys) patchInfo[k] = data[k];
          await updateDoc(ref, patchInfo);
        }
        if (verifyKeys.length > 0) {
          const patchVerify: Record<string, unknown> = { updatedAt: serverTimestamp() };
          for (const k of verifyKeys) patchVerify[k] = data[k];
          await updateDoc(ref, patchVerify);
        }
      }
      lastSyncedMap.set(id, nextJson);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

const SETTINGS_PREF_KEYS = new Set([
  'defaultPackerName',
  'warehouseName',
  'soundEnabled',
  'autoDetectCourier',
  'autoFocusScanner',
]);

const SETTINGS_COURIER_KEYS = new Set(['customCouriers', 'couriers']);

export async function syncSettingsToFirestore(
  uid: string,
  nextSettings: AppSettings,
  lastSyncedJsonRef: { current: string | null }
): Promise<void> {
  const data = serializeSettingsData(nextSettings, uid);
  const nextJson = JSON.stringify(data);
  if (lastSyncedJsonRef.current === nextJson) return;

  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');

  try {
    if (!lastSyncedJsonRef.current) {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        lastSyncedJsonRef.current = nextJson;
        return;
      }
    }

    const prev = lastSyncedJsonRef.current
      ? (JSON.parse(lastSyncedJsonRef.current) as ReturnType<typeof serializeSettingsData>)
      : null;

    if (!prev) {
      await updateDoc(ref, {
        defaultPackerName: data.defaultPackerName,
        warehouseName: data.warehouseName,
        soundEnabled: data.soundEnabled,
        autoDetectCourier: data.autoDetectCourier,
        autoFocusScanner: data.autoFocusScanner,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(ref, {
        customCouriers: data.customCouriers,
        couriers: data.couriers,
        updatedAt: serverTimestamp(),
      });
      lastSyncedJsonRef.current = nextJson;
      return;
    }

    const changedKeys = (Object.keys(data) as Array<keyof typeof data>).filter(
      (k) => JSON.stringify(prev[k]) !== JSON.stringify(data[k])
    );
    const prefKeys = changedKeys.filter((k) => SETTINGS_PREF_KEYS.has(k));
    const courierKeys = changedKeys.filter((k) => SETTINGS_COURIER_KEYS.has(k));

    if (prefKeys.length > 0) {
      const patchPref: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of prefKeys) patchPref[k] = data[k];
      await updateDoc(ref, patchPref);
    }
    if (courierKeys.length > 0) {
      const patchCourier: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of courierKeys) patchCourier[k] = data[k];
      await updateDoc(ref, patchCourier);
    }

    lastSyncedJsonRef.current = nextJson;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function indexOrdersByJson(orders: PackedOrder[], uid: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const ord of orders) {
    const serialized = serializeOrderData(ord, uid);
    map.set(serialized.id, JSON.stringify(serialized));
  }
  return map;
}

export function indexManifestsByJson(manifests: HandoverManifest[], uid: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of manifests) {
    const serialized = serializeManifestData(m, uid);
    map.set(serialized.id, JSON.stringify(serialized));
  }
  return map;
}

export function serializeSettingsJson(settings: AppSettings, uid: string): string {
  return JSON.stringify(serializeSettingsData(settings, uid));
}
