import { AppSettings, COURIER_OPTIONS, HandoverManifest, PackedOrder } from '../types/packing';

const ORDERS_KEY = 'packsheet_orders_v1';
const MANIFESTS_KEY = 'packsheet_manifests_v1';
const SETTINGS_KEY = 'packsheet_settings_v1';
const SEEDED_FLAG_KEY = 'packsheet_seeded_v1';
const CLEANED_MANIFEST_COURIER_KEY = 'packsheet_manifest_courier_reset_v1';
const COURIERS_SYNC_V2_KEY = 'packsheet_couriers_sync_v2';
const COURIERS_SYNC_V3_KEY = 'packsheet_couriers_sync_v3';

export const DEFAULT_SETTINGS: AppSettings = {
  defaultPackerName: '',
  warehouseName: 'Gudang Utama Jakarta',
  soundEnabled: true,
  autoDetectCourier: true,
  autoFocusScanner: true,
  customCouriers: [],
  couriers: [...COURIER_OPTIONS],
};

export function createSampleData(): {
  orders: PackedOrder[];
  manifests: HandoverManifest[];
} {
  const now = Date.now();
  const min = 60 * 1000;

  const orders: PackedOrder[] = [
    {
      id: 'ord-1',
      trackingNumber: 'SPXID0492817201',
      orderRef: '2612089102A',
      courier: 'SPX Express',
      recipientName: 'Rina Kusuma',
      itemSummary: 'Kemeja Linen Putih (M) x2',
      qty: 1,
      weightGrams: 450,
      paymentType: 'non_cod',
      codAmount: 0,
      status: 'packed',
      packedAt: new Date(now - 38 * min).toISOString(),
      packerName: '',
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: 'Fragile, bubble wrap 2 lapis',
    },
    {
      id: 'ord-2',
      trackingNumber: 'LXAD0948271602',
      orderRef: '2612089103B',
      courier: 'Lazada Express',
      recipientName: 'Ahmad Fauzi',
      itemSummary: 'Celana Chino Cream (32)',
      qty: 1,
      weightGrams: 520,
      paymentType: 'cod',
      codAmount: 185000,
      status: 'packed',
      packedAt: new Date(now - 34 * min).toISOString(),
      packerName: '',
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: 'Paket COD',
    },
    {
      id: 'ord-3',
      trackingNumber: 'JY25088210493',
      orderRef: '2612089104C',
      courier: 'J&T Express',
      recipientName: 'Dewi Lestari',
      itemSummary: 'Cardigan Rajut Sage + Bros',
      qty: 1,
      weightGrams: 380,
      paymentType: 'non_cod',
      codAmount: 0,
      status: 'packed',
      packedAt: new Date(now - 22 * min).toISOString(),
      packerName: '',
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: '',
    },
    {
      id: 'ord-4',
      trackingNumber: '570711904821',
      orderRef: '2612089105D',
      courier: 'J&T Cargo',
      recipientName: 'Hendra Wijaya',
      itemSummary: 'Sepatu Sneakers Canvas (42) x3 Dus',
      qty: 3,
      weightGrams: 4500,
      paymentType: 'non_cod',
      codAmount: 0,
      status: 'packed',
      packedAt: new Date(now - 16 * min).toISOString(),
      packerName: '',
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: 'Kargo berat',
    },
    {
      id: 'ord-5',
      trackingNumber: '006194827310',
      orderRef: '2612089106E',
      courier: 'SiCepat',
      recipientName: 'Nadia Putri',
      itemSummary: 'Tas Selempang Kulit Sintetis',
      qty: 1,
      weightGrams: 600,
      paymentType: 'non_cod',
      codAmount: 0,
      status: 'packed',
      packedAt: new Date(now - 9 * min).toISOString(),
      packerName: '',
      manifestId: null,
      courierName: '',
      handedOverAt: null,
      notes: '',
    },
  ];

  const manifests: HandoverManifest[] = [];

  return { orders, manifests };
}

export function loadOrders(): PackedOrder[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    if (raw) {
      return JSON.parse(raw) as PackedOrder[];
    }
    const seeded = localStorage.getItem(SEEDED_FLAG_KEY);
    if (!seeded) {
      const sample = createSampleData();
      localStorage.setItem(ORDERS_KEY, JSON.stringify(sample.orders));
      localStorage.setItem(MANIFESTS_KEY, JSON.stringify(sample.manifests));
      localStorage.setItem(SEEDED_FLAG_KEY, '1');
      return sample.orders;
    }
    return [];
  } catch {
    return [];
  }
}

export function saveOrders(orders: PackedOrder[]): void {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  } catch {
    // ignore storage quota errors cleanly
  }
}

export function loadManifests(): HandoverManifest[] {
  try {
    const raw = localStorage.getItem(MANIFESTS_KEY);
    const cleanedOnce = localStorage.getItem(CLEANED_MANIFEST_COURIER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HandoverManifest[];
      if (!cleanedOnce) {
        const cleaned = parsed.map((m) => ({
          ...m,
          courierPersonName: '',
          courierPhone: '',
          vehiclePlate: '',
          packerName: '',
        }));
        localStorage.setItem(MANIFESTS_KEY, JSON.stringify(cleaned));
        localStorage.setItem(CLEANED_MANIFEST_COURIER_KEY, '1');
        return cleaned;
      }
      return parsed;
    }
    if (!cleanedOnce) {
      localStorage.setItem(CLEANED_MANIFEST_COURIER_KEY, '1');
    }
    return [];
  } catch {
    return [];
  }
}

export function saveManifests(manifests: HandoverManifest[]): void {
  try {
    localStorage.setItem(MANIFESTS_KEY, JSON.stringify(manifests));
  } catch {
    // ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      let resolvedCouriers = Array.isArray(parsed.couriers)
        ? parsed.couriers
        : Array.from(new Set([...COURIER_OPTIONS, ...(parsed.customCouriers ?? [])]));

      if (!localStorage.getItem(COURIERS_SYNC_V2_KEY)) {
        if (resolvedCouriers.length > 0) {
          const existingLower = new Set(resolvedCouriers.map((c) => c.toLowerCase()));
          const additions = [
            'SPX Express',
            'Lazada Express',
            'J&T Express',
            'J&T Cargo',
            'SiCepat',
            'Anteraja',
            'Ninja Xpress',
          ].filter((c) => !existingLower.has(c.toLowerCase()));
          if (additions.length > 0) {
            resolvedCouriers = [...resolvedCouriers, ...additions];
          }
        }
        localStorage.setItem(COURIERS_SYNC_V2_KEY, '1');
      }

      if (!localStorage.getItem(COURIERS_SYNC_V3_KEY)) {
        if (resolvedCouriers.length > 0) {
          const existingLower = new Set(resolvedCouriers.map((c) => c.toLowerCase()));
          const additions = ['TIKI', 'Lion Parcel', 'Wahana'].filter(
            (c) => !existingLower.has(c.toLowerCase())
          );
          if (additions.length > 0) {
            resolvedCouriers = [...resolvedCouriers, ...additions];
          }
        }
        localStorage.setItem(COURIERS_SYNC_V3_KEY, '1');
      }

      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        couriers: resolvedCouriers,
      };
    }
    localStorage.setItem(COURIERS_SYNC_V2_KEY, '1');
    localStorage.setItem(COURIERS_SYNC_V3_KEY, '1');
    return DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
