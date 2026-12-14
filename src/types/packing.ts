export type OrderStatus = 'packed' | 'queued_for_courier' | 'handed_over';
export type PaymentType = 'cod' | 'non_cod';

export type CourierCode = string;

export const MANIFEST_GROUP_SHOPEE = 'Semua Shopee (SPX / STD / ECO / Hemat)';
export const MANIFEST_GROUP_JNE = 'Semua JNE (JNE / JNE YES)';

export const COURIER_OPTIONS: string[] = [
  'SPX Express',
  'Shopee STD',
  'Shopee ECO',
  'Shopee Hemat',
  'Lazada Express',
  'J&T Express',
  'J&T Cargo',
  'SiCepat',
  'Anteraja',
  'AnterinAja',
  'JNE',
  'JNE YES',
  'ID Express',
  'Ninja Xpress',
  'Pos Indonesia',
  'TIKI',
  'Lion Parcel',
  'Wahana',
  'Sentral Cargo',
  'Barakah',
  'GoSend',
  'GrabInstan',
  'Instan',
  'SameDay',
  'Lainnya',
];

export interface CourierCodeGuideItem {
  courier: string;
  primaryCode: string;
  aliases: string[];
}

export const COURIER_CODE_GUIDE: CourierCodeGuideItem[] = [
  { courier: 'SPX Express', primaryCode: 'SPXID', aliases: ['SPX', 'SPXSTD', 'SPXECO', 'SPXHMT', 'ID2'] },
  { courier: 'Lazada Express', primaryCode: 'LXAD', aliases: ['LEX', 'LZD'] },
  { courier: 'SiCepat', primaryCode: '006', aliases: ['SC', '001–009'] },
  { courier: 'J&T Cargo', primaryCode: '570711', aliases: ['5707', '200', 'JTC'] },
  { courier: 'J&T Express', primaryCode: 'JY25', aliases: ['JY', 'JP', 'JX', 'JT', 'JD'] },
  { courier: 'Anteraja', primaryCode: '1000', aliases: ['ANT'] },
  { courier: 'AnterinAja', primaryCode: 'ANTERIN', aliases: [] },
  { courier: 'JNE', primaryCode: 'JNE', aliases: ['TLJR', 'CM', '01'] },
  { courier: 'JNE YES', primaryCode: 'YES', aliases: ['JNEYES'] },
  { courier: 'ID Express', primaryCode: 'IDE', aliases: ['IDN', 'IDS', 'IDX'] },
  { courier: 'Ninja Xpress', primaryCode: 'NJV', aliases: ['NLID', 'NINJA', 'NV'] },
  { courier: 'Pos Indonesia', primaryCode: 'POS', aliases: ['P...'] },
  { courier: 'TIKI', primaryCode: 'TIKI', aliases: ['030'] },
  { courier: 'Lion Parcel', primaryCode: '11LP', aliases: ['LION', '99LP'] },
  { courier: 'Wahana', primaryCode: 'WHN', aliases: ['WAHANA'] },
  { courier: 'Sentral Cargo', primaryCode: 'SCG', aliases: ['SENTRAL'] },
  { courier: 'Barakah', primaryCode: 'BRK', aliases: ['BARAKA'] },
];

export interface CourierTheme {
  group: string;
  codePrefix: string;
  cellBg: string;
  text: string;
  border: string;
}

export function getCourierTheme(courier: string): CourierTheme {
  const lower = courier.toLowerCase();

  if (lower.includes('shopee') || lower.includes('shoppe') || lower.includes('spx')) {
    const codePrefix = lower.includes('std')
      ? 'SPXSTD'
      : lower.includes('eco')
        ? 'SPXECO'
        : lower.includes('hemat')
          ? 'SPXHMT'
          : 'SPXID';
    return {
      group: 'Shopee',
      codePrefix,
      cellBg: 'bg-orange-50',
      text: 'text-orange-800',
      border: 'border-orange-300',
    };
  }

  if (lower.includes('lazada') || lower.includes('lex') || lower.includes('lxad')) {
    return {
      group: 'Lazada',
      codePrefix: 'LXAD',
      cellBg: 'bg-fuchsia-50',
      text: 'text-fuchsia-800',
      border: 'border-fuchsia-300',
    };
  }

  // J&T Cargo must be checked BEFORE J&T Express so they remain completely separate
  if (
    (lower.includes('j&t') || lower.includes('jnt') || lower.includes('j7')) &&
    lower.includes('cargo')
  ) {
    return {
      group: 'J&T Cargo',
      codePrefix: '570711',
      cellBg: 'bg-amber-50',
      text: 'text-amber-900',
      border: 'border-amber-300',
    };
  }

  if (lower.includes('j&t') || lower.includes('jnt')) {
    return {
      group: 'J&T Express',
      codePrefix: 'JY25',
      cellBg: 'bg-rose-50',
      text: 'text-rose-800',
      border: 'border-rose-300',
    };
  }

  if (lower.includes('sicepat') || lower.includes('si cepat')) {
    return {
      group: 'SiCepat',
      codePrefix: '006',
      cellBg: 'bg-purple-50',
      text: 'text-purple-800',
      border: 'border-purple-300',
    };
  }

  // AnterinAja vs Anteraja kept distinct
  if (lower.includes('anterin')) {
    return {
      group: 'AnterinAja',
      codePrefix: 'ANTERIN',
      cellBg: 'bg-lime-50',
      text: 'text-lime-800',
      border: 'border-lime-300',
    };
  }

  if (lower.includes('anteraja') || lower.includes('anter aja')) {
    return {
      group: 'Anteraja',
      codePrefix: '1000',
      cellBg: 'bg-cyan-50',
      text: 'text-cyan-800',
      border: 'border-cyan-300',
    };
  }

  if (lower.includes('jne')) {
    return {
      group: 'JNE',
      codePrefix: lower.includes('yes') ? 'YES' : 'JNE',
      cellBg: 'bg-blue-50',
      text: 'text-blue-800',
      border: 'border-blue-300',
    };
  }

  if (lower.includes('id express') || lower === 'ide') {
    return {
      group: 'ID Express',
      codePrefix: 'IDE',
      cellBg: 'bg-emerald-50',
      text: 'text-emerald-800',
      border: 'border-emerald-300',
    };
  }

  if (lower.includes('ninja')) {
    return {
      group: 'Ninja Xpress',
      codePrefix: 'NJV',
      cellBg: 'bg-red-50',
      text: 'text-red-800',
      border: 'border-red-300',
    };
  }

  if (lower.includes('pos')) {
    return {
      group: 'Pos Indonesia',
      codePrefix: 'POS',
      cellBg: 'bg-yellow-50',
      text: 'text-yellow-900',
      border: 'border-yellow-300',
    };
  }

  if (lower.includes('tiki')) {
    return {
      group: 'TIKI',
      codePrefix: 'TIKI',
      cellBg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-300',
    };
  }

  if (lower.includes('lion')) {
    return {
      group: 'Lion Parcel',
      codePrefix: '11LP',
      cellBg: 'bg-rose-50',
      text: 'text-rose-900',
      border: 'border-rose-300',
    };
  }

  if (lower.includes('wahana')) {
    return {
      group: 'Wahana',
      codePrefix: 'WHN',
      cellBg: 'bg-indigo-50',
      text: 'text-indigo-900',
      border: 'border-indigo-300',
    };
  }

  if (
    lower.includes('instan') ||
    lower.includes('gosend') ||
    lower.includes('grab') ||
    lower.includes('sameday')
  ) {
    const codePrefix = lower.includes('gosend')
      ? 'GOSEND'
      : lower.includes('grab')
        ? 'GRAB'
        : lower.includes('sameday')
          ? 'SAMEDAY'
          : 'INSTAN';
    return {
      group: 'Instan / SameDay',
      codePrefix,
      cellBg: 'bg-teal-50',
      text: 'text-teal-800',
      border: 'border-teal-300',
    };
  }

  if (lower.includes('sentral')) {
    return {
      group: 'Sentral Cargo',
      codePrefix: 'SCG',
      cellBg: 'bg-stone-100',
      text: 'text-stone-800',
      border: 'border-stone-300',
    };
  }

  if (lower.includes('barak')) {
    return {
      group: 'Barakah',
      codePrefix: 'BRK',
      cellBg: 'bg-zinc-100',
      text: 'text-zinc-800',
      border: 'border-zinc-300',
    };
  }

  if (lower.includes('cargo')) {
    return {
      group: 'Kargo Lain',
      codePrefix: 'CARGO',
      cellBg: 'bg-amber-50',
      text: 'text-amber-800',
      border: 'border-amber-300',
    };
  }

  if (lower === 'lainnya' || lower.includes('semua ekspedisi')) {
    return {
      group: 'Umum',
      codePrefix: 'UMUM',
      cellBg: 'bg-slate-100',
      text: 'text-slate-700',
      border: 'border-slate-300',
    };
  }

  return {
    group: courier,
    codePrefix: courier.slice(0, 4).toUpperCase(),
    cellBg: 'bg-indigo-50',
    text: 'text-indigo-800',
    border: 'border-indigo-300',
  };
}

export function isCourierCompatible(manifestService: string, orderCourier: string): boolean {
  if (manifestService === 'Semua Ekspedisi') return true;
  if (manifestService === MANIFEST_GROUP_SHOPEE) {
    const l = orderCourier.toLowerCase();
    return l.includes('shopee') || l.includes('shoppe') || l.includes('spx');
  }
  if (manifestService === MANIFEST_GROUP_JNE) {
    return orderCourier.toLowerCase().includes('jne');
  }
  return orderCourier === manifestService;
}

export interface PackedOrder {
  id: string;
  trackingNumber: string;
  orderRef: string;
  courier: CourierCode;
  recipientName: string;
  itemSummary: string;
  qty: number;
  weightGrams: number;
  codAmount: number;
  paymentType?: PaymentType;
  status: OrderStatus;
  packedAt: string;
  packerName: string;
  manifestId: string | null;
  courierName: string;
  handedOverAt: string | null;
  notes: string;
}

export function getOrderPaymentType(order: Pick<PackedOrder, 'paymentType' | 'codAmount'>): PaymentType {
  if (order.paymentType === 'cod' || order.codAmount > 0) return 'cod';
  return 'non_cod';
}

export interface HandoverManifest {
  id: string;
  createdAt: string;
  courierService: CourierCode | 'Semua Ekspedisi';
  courierPersonName: string;
  courierPhone: string;
  vehiclePlate: string;
  packerName: string;
  orderIds: string[];
  scannedTrackingNumbers: string[];
  status: 'open' | 'completed';
  completedAt: string | null;
  signatureDataUrl: string | null;
  packerSignatureDataUrl?: string | null;
  courierFacePhotoUrl?: string | null;
  courierFaceVerifiedAt?: string | null;
}

export interface AppSettings {
  defaultPackerName: string;
  warehouseName: string;
  soundEnabled: boolean;
  autoDetectCourier: boolean;
  autoFocusScanner: boolean;
  customCouriers: string[];
  couriers?: string[];
}

export interface ScanLogEntry {
  id: string;
  timestamp: string;
  code: string;
  mode: 'packing' | 'courier';
  outcome: 'success' | 'duplicate' | 'error';
  message: string;
}

export interface ParsedBarcodePayload {
  trackingNumber: string;
  detectedCourier: CourierCode;
  recipientName?: string;
  paymentType?: PaymentType;
  codAmount?: number;
}

export function normalizeScannedCode(rawCode: string): string {
  // Strip common USB/Bluetooth scanner AIM symbology identifiers (e.g. ]C1, ]E0, ]Q3)
  // and Code 39 start/stop asterisks.
  return rawCode
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^\][A-Za-z0-9]{2}/, '')
    .trim()
    .replace(/^\*+|\*+$/g, '')
    .trim();
}

export function detectCourierFromTracking(rawCode: string): CourierCode {
  const code = normalizeScannedCode(rawCode).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!code) return 'Lainnya';

  // Shopee (SPXID, SPXSTD, SPXECO, SPXHMT, SPX, ID2)
  if (code.startsWith('SPXSTD')) return 'Shopee STD';
  if (code.startsWith('SPXECO')) return 'Shopee ECO';
  if (code.startsWith('SPXHMT') || code.startsWith('SPXHEMAT')) return 'Shopee Hemat';
  if (code.startsWith('SPXID') || code.startsWith('SPX') || code.startsWith('ID2')) {
    return 'SPX Express';
  }

  // Lazada (LXAD, LEX, LZD)
  if (code.startsWith('LXAD') || code.startsWith('LEX') || code.startsWith('LZD')) {
    return 'Lazada Express';
  }

  // J&T Cargo (570711, 5707, 200, JTC) — checked BEFORE J&T Express
  if (
    code.startsWith('570711') ||
    code.startsWith('5707') ||
    code.startsWith('JTC') ||
    code.startsWith('200')
  ) {
    return 'J&T Cargo';
  }

  // J&T Express (JY25, JY, JP, JX, JT, JD, 888...)
  if (
    code.startsWith('JY25') ||
    code.startsWith('JY') ||
    code.startsWith('JP') ||
    code.startsWith('JX') ||
    code.startsWith('JT') ||
    code.startsWith('JD') ||
    /^888\d{7,}$/.test(code)
  ) {
    return 'J&T Express';
  }

  // Sentral Cargo (SCG, SENTRAL) — checked BEFORE SiCepat (SC)
  if (code.startsWith('SCG') || code.startsWith('SENTRAL')) {
    return 'Sentral Cargo';
  }

  // SiCepat (006, 00..., SC, SICEPAT)
  if (
    code.startsWith('006') ||
    code.startsWith('SC') ||
    code.startsWith('SICEPAT') ||
    /^00\d{6,}$/.test(code)
  ) {
    return 'SiCepat';
  }

  // AnterinAja vs Anteraja — check ANTERIN before ANT
  if (code.startsWith('ANTERIN')) return 'AnterinAja';
  if (code.startsWith('1000') || code.startsWith('ANT')) return 'Anteraja';

  // JNE & JNE YES
  if (code.startsWith('JNEYES') || code.startsWith('YES')) return 'JNE YES';
  if (
    code.startsWith('JNE') ||
    code.startsWith('TLJR') ||
    code.startsWith('CM') ||
    /^01\d{6,}$/.test(code) ||
    code.startsWith('01')
  ) {
    return 'JNE';
  }

  // Other major Indonesian couriers
  if (
    code.startsWith('IDE') ||
    code.startsWith('IDN') ||
    code.startsWith('IDS') ||
    code.startsWith('IDX')
  ) {
    return 'ID Express';
  }
  if (
    code.startsWith('NJV') ||
    code.startsWith('NLID') ||
    code.startsWith('NINJA') ||
    /^NV[A-Z0-9]{6,}$/.test(code)
  ) {
    return 'Ninja Xpress';
  }
  if (code.startsWith('POS') || /^[PQ]\d{9,}$/.test(code)) return 'Pos Indonesia';
  if (code.startsWith('TIKI') || /^030\d{7,}$/.test(code)) return 'TIKI';
  if (code.startsWith('LION') || code.startsWith('11LP') || code.startsWith('99LP')) {
    return 'Lion Parcel';
  }
  if (code.startsWith('WHN') || code.startsWith('WAHANA')) return 'Wahana';
  if (code.startsWith('BRK') || code.startsWith('BARAKA')) return 'Barakah';
  if (code.startsWith('GOSEND') || code.startsWith('GK-')) return 'GoSend';
  if (code.startsWith('GRAB')) return 'GrabInstan';
  if (code.startsWith('INSTAN')) return 'Instan';
  if (code.startsWith('SAMEDAY')) return 'SameDay';

  return 'Lainnya';
}

function parsePaymentToken(token: string): { paymentType?: PaymentType; codAmount?: number } {
  const clean = token.trim().toUpperCase();
  if (!clean) return {};
  if (/(NON[-\s_]?COD|NONCOD|TRANSFER|LUNAS|PREPAID|CASHLESS)/.test(clean)) {
    return { paymentType: 'non_cod', codAmount: 0 };
  }
  if (/\b(COD|DFOD)\b/.test(clean) || clean.startsWith('COD')) {
    const digits = clean.replace(/\D/g, '');
    const amount = digits ? Number.parseInt(digits, 10) : 0;
    return { paymentType: 'cod', codAmount: Number.isFinite(amount) ? amount : 0 };
  }
  return {};
}

export function normalizeTrackingKey(tracking: string): string {
  return normalizeScannedCode(tracking)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function parseScannedBarcodeInput(rawInput: string): ParsedBarcodePayload {
  const normalized = normalizeScannedCode(rawInput);
  if (!normalized) {
    return { trackingNumber: '', detectedCourier: 'Lainnya' };
  }

  // 1. JSON QR payload (e.g. {"resi":"SPXID123","nama":"Budi","cod":150000})
  if (normalized.startsWith('{') && normalized.endsWith('}')) {
    try {
      const parsed = JSON.parse(normalized) as Record<string, unknown>;
      const rawResi = String(
        parsed.resi ?? parsed.tracking ?? parsed.trackingNumber ?? parsed.awb ?? parsed.waybill ?? ''
      )
        .trim()
        .toUpperCase();
      const rawNama = String(
        parsed.nama ?? parsed.name ?? parsed.penerima ?? parsed.recipient ?? ''
      ).trim();
      const rawCodVal = parsed.cod ?? parsed.codAmount ?? parsed.tagihan ?? parsed.payment ?? '';
      const codDigits =
        typeof rawCodVal === 'number'
          ? Math.max(0, Math.round(rawCodVal))
          : Number.parseInt(String(rawCodVal).replace(/\D/g, ''), 10) || 0;
      const payToken = parsePaymentToken(String(parsed.payment ?? parsed.metode ?? rawCodVal));
      const paymentType: PaymentType | undefined =
        codDigits > 0 ? 'cod' : payToken.paymentType;

      if (rawResi) {
        return {
          trackingNumber: rawResi,
          detectedCourier: detectCourierFromTracking(rawResi),
          recipientName: rawNama || undefined,
          paymentType,
          codAmount: paymentType === 'cod' ? codDigits : paymentType === 'non_cod' ? 0 : undefined,
        };
      }
    } catch {
      // Fall through to structured/plain parsing
    }
  }

  // 1b. URL QR payload (e.g. https://track.example.com/?awb=SPXID123456)
  if (/^https?:\/\//i.test(normalized)) {
    try {
      const url = new URL(normalized);
      const paramResi =
        url.searchParams.get('resi') ??
        url.searchParams.get('awb') ??
        url.searchParams.get('tracking') ??
        url.searchParams.get('waybill') ??
        url.searchParams.get('no_resi') ??
        url.searchParams.get('cn') ??
        '';
      const candidate =
        paramResi.trim() ||
        url.pathname
          .split('/')
          .filter(Boolean)
          .pop() ||
        '';
      const cleanUrlResi = candidate.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (cleanUrlResi.length >= 5) {
        return {
          trackingNumber: cleanUrlResi,
          detectedCourier: detectCourierFromTracking(cleanUrlResi),
        };
      }
    } catch {
      // Fall through
    }
  }

  // 2. Delimited label QR/barcode (e.g. "SPXID0492817201|Rina Kusuma|COD 150000")
  if (normalized.includes('|') || normalized.includes(';')) {
    const parts = normalized
      .split(/[|;]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const tracking = parts[0]
        .replace(/^(RESI|AWB|NO\.?\s*RESI|TRACKING|WAYBILL)\s*[:=]\s*/i, '')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '');
      let recipientName: string | undefined;
      let paymentType: PaymentType | undefined;
      let codAmount: number | undefined;

      for (let i = 1; i < parts.length; i += 1) {
        const part = parts[i];
        const pay = parsePaymentToken(part);
        if (pay.paymentType) {
          paymentType = pay.paymentType;
          codAmount = pay.codAmount;
        } else if (/^(RP\.?\s*)?\d[\d.,]*$/i.test(part)) {
          const val = Number.parseInt(part.replace(/\D/g, ''), 10) || 0;
          paymentType = val > 0 ? 'cod' : 'non_cod';
          codAmount = val;
        } else if (!recipientName) {
          recipientName = part.replace(/^(NAMA|PENERIMA)\s*[:=]\s*/i, '').trim();
        }
      }

      if (tracking) {
        return {
          trackingNumber: tracking,
          detectedCourier: detectCourierFromTracking(tracking),
          recipientName: recipientName || undefined,
          paymentType,
          codAmount,
        };
      }
    }
  }

  // 2b. Key-value prefix (e.g. "AWB: SPXID0492817201" or "Resi=JY2500123")
  const kvMatch = normalized.match(
    /^(?:RESI|AWB|NO\.?\s*RESI|TRACKING|WAYBILL)\s*[:=]\s*([A-Za-z0-9-]+)/i
  );
  if (kvMatch && kvMatch[1]) {
    const tracking = kvMatch[1].toUpperCase();
    return {
      trackingNumber: tracking,
      detectedCourier: detectCourierFromTracking(tracking),
    };
  }

  // 3. Inline tagged barcode (e.g. "SPXID0492817201 COD 125000" or "JY2500123-NONCOD")
  const inlineTagMatch = normalized.match(
    /^([A-Za-z0-9-]+?)(?:[-\s]+(NON[-\s_]?COD|NONCOD|COD|DFOD)(?:[-\s]+(?:RP\.?\s*)?(\d[\d.,]*))?)?$/i
  );
  if (inlineTagMatch && inlineTagMatch[1]) {
    const tracking = inlineTagMatch[1].toUpperCase();
    const tag = inlineTagMatch[2]?.toUpperCase();
    const amountRaw = inlineTagMatch[3];
    let paymentType: PaymentType | undefined;
    let codAmount: number | undefined;
    if (tag) {
      if (tag.includes('NON')) {
        paymentType = 'non_cod';
        codAmount = 0;
      } else {
        paymentType = 'cod';
        codAmount = amountRaw ? Number.parseInt(amountRaw.replace(/\D/g, ''), 10) || 0 : 0;
      }
    }
    return {
      trackingNumber: tracking,
      detectedCourier: detectCourierFromTracking(tracking),
      paymentType,
      codAmount,
    };
  }

  const cleanTracking = normalized.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return {
    trackingNumber: cleanTracking,
    detectedCourier: detectCourierFromTracking(cleanTracking),
  };
}

export function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCurrencyId(amount: number): string {
  if (!amount) return '—';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}
