export type OrderStatus = 'unpacked' | 'packed' | 'queued_for_courier' | 'handed_over';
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
  { courier: 'J&T Cargo', primaryCode: '866 / 570711', aliases: ['8...', '5707', '200', 'JTC', 'JNTC'] },
  { courier: 'J&T Express', primaryCode: 'JY25 / JP', aliases: ['JY', 'JX', 'JT', 'JD', '888...', 'JNT'] },
  { courier: 'SPX Express', primaryCode: 'SPXID', aliases: ['SPX', 'SPXSTD', 'SPXECO', 'SPXHMT', 'ID2', 'SHP'] },
  { courier: 'Lazada Express', primaryCode: 'LXAD', aliases: ['LEX', 'LZD', 'LAZ', 'LGS', 'MPDS'] },
  { courier: 'SiCepat', primaryCode: '006', aliases: ['001–009', '00...', 'SC', 'SICEPAT'] },
  { courier: 'Anteraja', primaryCode: '1000', aliases: ['10...', 'ANT', 'ANTER'] },
  { courier: 'AnterinAja', primaryCode: 'ANTERIN', aliases: [] },
  { courier: 'JNE', primaryCode: 'JNE / 01', aliases: ['TLJR', 'CM', 'CGK', '02–09'] },
  { courier: 'JNE YES', primaryCode: 'YES', aliases: ['JNEYES'] },
  { courier: 'ID Express', primaryCode: 'IDE', aliases: ['IDN', 'IDS', 'IDX'] },
  { courier: 'Ninja Xpress', primaryCode: 'NJV', aliases: ['NLID', 'NINJA', 'NV', 'SHPNV'] },
  { courier: 'Pos Indonesia', primaryCode: 'POS', aliases: ['P...', 'Q...', '16...'] },
  { courier: 'TIKI', primaryCode: 'TIKI / 030', aliases: ['03...', '66...'] },
  { courier: 'Lion Parcel', primaryCode: '11LP', aliases: ['99LP', 'LION', 'LP'] },
  { courier: 'Wahana', primaryCode: 'WHN', aliases: ['WAHANA', 'AFK/BKS'] },
  { courier: 'Sentral Cargo', primaryCode: 'SCG', aliases: ['SENTRAL', 'SNT'] },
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
    (lower.includes('j&t') || lower.includes('jnt') || lower.includes('jt') || lower.includes('j7')) &&
    lower.includes('cargo')
  ) {
    return {
      group: 'J&T Cargo',
      codePrefix: '866 / 570711',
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
  weightGrams?: number;
  itemSummary?: string;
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

function detectCourierByKeyword(upperRaw: string): CourierCode | null {
  if (!upperRaw) return null;
  if (upperRaw.includes('J&T CARGO') || upperRaw.includes('JNT CARGO') || upperRaw.includes('JTCARGO')) {
    return 'J&T Cargo';
  }
  if (upperRaw.includes('SENTRAL CARGO') || upperRaw.includes('SENTRAL')) {
    return 'Sentral Cargo';
  }
  if (upperRaw.includes('BARAKA')) return 'Barakah';
  if (upperRaw.includes('J&T') || upperRaw.includes('JNT EXPRESS')) return 'J&T Express';
  if (
    upperRaw.includes('SPXSTD') ||
    ((upperRaw.includes('SHOPEE') || upperRaw.includes('SHOPPE')) && upperRaw.includes('STD'))
  ) {
    return 'Shopee STD';
  }
  if (
    upperRaw.includes('SPXECO') ||
    ((upperRaw.includes('SHOPEE') || upperRaw.includes('SHOPPE')) && upperRaw.includes('ECO'))
  ) {
    return 'Shopee ECO';
  }
  if (
    upperRaw.includes('SPXHMT') ||
    ((upperRaw.includes('SHOPEE') || upperRaw.includes('SHOPPE')) && upperRaw.includes('HEMAT'))
  ) {
    return 'Shopee Hemat';
  }
  if (upperRaw.includes('SHOPEE') || upperRaw.includes('SHOPPE') || upperRaw.includes('SPX')) {
    return 'SPX Express';
  }
  if (upperRaw.includes('LAZADA') || upperRaw.includes('LXAD')) return 'Lazada Express';
  if (upperRaw.includes('SICEPAT') || upperRaw.includes('SI CEPAT')) return 'SiCepat';
  if (upperRaw.includes('ANTERIN')) return 'AnterinAja';
  if (upperRaw.includes('ANTERAJA') || upperRaw.includes('ANTER AJA')) return 'Anteraja';
  if (upperRaw.includes('JNE YES') || upperRaw.includes('JNEYES')) return 'JNE YES';
  if (upperRaw.includes('JNE')) return 'JNE';
  if (upperRaw.includes('ID EXPRESS') || upperRaw.includes('IDEXPRESS')) return 'ID Express';
  if (upperRaw.includes('NINJA')) return 'Ninja Xpress';
  if (upperRaw.includes('POS INDONESIA')) return 'Pos Indonesia';
  if (upperRaw.includes('TIKI')) return 'TIKI';
  if (upperRaw.includes('LION PARCEL') || upperRaw.includes('LION')) return 'Lion Parcel';
  if (upperRaw.includes('WAHANA')) return 'Wahana';
  if (upperRaw.includes('GOSEND') || upperRaw.includes('GOJEK')) return 'GoSend';
  if (upperRaw.includes('GRAB')) return 'GrabInstan';
  if (upperRaw.includes('SAMEDAY') || upperRaw.includes('SAME DAY')) return 'SameDay';
  if (upperRaw.includes('INSTAN')) return 'Instan';
  if (upperRaw.includes('CARGO')) return 'J&T Cargo';
  return null;
}

export function detectCourierFromTracking(rawCode: string, contextHint?: string): CourierCode {
  const normalized = normalizeScannedCode(rawCode).toUpperCase();
  const code = normalized.replace(/[^A-Z0-9-]/g, '');
  if (!code) return 'Lainnya';

  const compact = code.replace(/-/g, '');

  // 0. Check explicit courier keyword in raw payload/context first when unmistakable
  const contextCourier = detectCourierByKeyword(
    `${normalized} ${(contextHint ?? '').toUpperCase()}`
  );
  if (contextCourier && (contextCourier === 'J&T Cargo' || !/^\d/.test(compact))) {
    return contextCourier;
  }

  // 1. Shopee (SPXID, SPXSTD, SPXECO, SPXHMT, SPX, ID2, SHP, SP...)
  if (compact.startsWith('SPXSTD')) return 'Shopee STD';
  if (compact.startsWith('SPXECO')) return 'Shopee ECO';
  if (compact.startsWith('SPXHMT') || compact.startsWith('SPXHEMAT')) return 'Shopee Hemat';
  if (
    compact.startsWith('SPXID') ||
    compact.startsWith('SPX') ||
    compact.startsWith('SHOPEE') ||
    compact.startsWith('SHOPPE') ||
    compact.startsWith('ID2') ||
    /^ID\d{8,}[A-Z0-9]*$/.test(compact) ||
    (compact.startsWith('SHP') && !compact.startsWith('SHPNV')) ||
    /^SP\d{6,}/.test(compact)
  ) {
    return 'SPX Express';
  }

  // 2. Lazada Express (LXAD, LEX, LZD, LAZ, LGS, MPDS, LZX)
  if (
    compact.startsWith('LXAD') ||
    compact.startsWith('LX') ||
    compact.startsWith('LEX') ||
    compact.startsWith('LZD') ||
    compact.startsWith('LAZ') ||
    compact.startsWith('LGS') ||
    compact.startsWith('MPDS') ||
    compact.startsWith('LZX') ||
    compact.startsWith('NLXP')
  ) {
    return 'Lazada Express';
  }

  // 3. J&T Cargo (570711, 5707, 200, JTC, JNTC, 866..., 8... except 10+ digit 888...)
  //    Checked BEFORE J&T Express so 866/8 cargo codes never fall through or misclassify.
  if (
    compact.startsWith('570711') ||
    compact.startsWith('5707') ||
    compact.startsWith('570') ||
    compact.startsWith('JTC') ||
    compact.startsWith('JNTC') ||
    compact.startsWith('CRG') ||
    compact.startsWith('200') ||
    compact.startsWith('201') ||
    compact.startsWith('202') ||
    compact.startsWith('866') ||
    (/^8\d*$/.test(compact) && !/^888\d{7,}$/.test(compact)) ||
    /^86\d+/.test(compact) ||
    /^80\d+/.test(compact) ||
    /^8[0-79][A-Z0-9]{2,}$/.test(compact)
  ) {
    return 'J&T Cargo';
  }

  // 4. J&T Express (JY25, JY, JP, JX, JT, JD, JNT, EZ, 888...)
  if (
    compact.startsWith('JY25') ||
    compact.startsWith('JY') ||
    compact.startsWith('JP') ||
    compact.startsWith('JX') ||
    compact.startsWith('JT') ||
    compact.startsWith('JD') ||
    compact.startsWith('JNT') ||
    compact.startsWith('EZ') ||
    /^888\d{7,}$/.test(compact)
  ) {
    return 'J&T Express';
  }

  // 5. Sentral Cargo (SCG, SENTRAL, SNT) — checked BEFORE SiCepat (SC)
  if (
    compact.startsWith('SCG') ||
    compact.startsWith('SENTRAL') ||
    compact.startsWith('SNT')
  ) {
    return 'Sentral Cargo';
  }

  // 6. SiCepat (006, 001–009, 00..., SC, SICEPAT, SI...)
  if (
    compact.startsWith('006') ||
    /^00[0-9]/.test(compact) ||
    compact.startsWith('SC') ||
    compact.startsWith('SICEPAT') ||
    /^SI\d{4,}/.test(compact)
  ) {
    return 'SiCepat';
  }

  // 7. AnterinAja vs Anteraja — check ANTERIN before ANT
  if (compact.startsWith('ANTERIN')) return 'AnterinAja';
  if (
    compact.startsWith('1000') ||
    /^10\d{5,}$/.test(compact) ||
    compact.startsWith('ANT') ||
    compact.startsWith('ANTER')
  ) {
    return 'Anteraja';
  }

  // 8. TIKI (check 030 / 03 before general JNE)
  if (
    compact.startsWith('TIKI') ||
    compact.startsWith('030') ||
    /^03\d{7,}$/.test(compact) ||
    /^66\d{6,}$/.test(compact)
  ) {
    return 'TIKI';
  }

  // 9. JNE & JNE YES
  if (compact.startsWith('JNEYES') || compact.startsWith('YES')) return 'JNE YES';
  if (
    compact.startsWith('JNE') ||
    compact.startsWith('TLJR') ||
    compact.startsWith('TLJ') ||
    compact.startsWith('CM') ||
    compact.startsWith('CGK') ||
    compact.startsWith('SOC') ||
    compact.startsWith('BDO') ||
    compact.startsWith('SUB') ||
    compact.startsWith('DPS') ||
    compact.startsWith('JOG') ||
    compact.startsWith('MDN') ||
    compact.startsWith('SMG') ||
    compact.startsWith('PLM') ||
    compact.startsWith('BTH') ||
    compact.startsWith('PKU') ||
    compact.startsWith('BPN') ||
    compact.startsWith('UPG') ||
    /^0[124-9]\d{4,}$/.test(compact) ||
    compact.startsWith('01') ||
    compact.startsWith('02') ||
    /^54\d{6,}$/.test(compact)
  ) {
    return 'JNE';
  }

  // 10. ID Express
  if (
    compact.startsWith('IDE') ||
    compact.startsWith('IDN') ||
    compact.startsWith('IDS') ||
    compact.startsWith('IDX') ||
    compact.startsWith('IDEXPRESS')
  ) {
    return 'ID Express';
  }

  // 11. Ninja Xpress
  if (
    compact.startsWith('NJV') ||
    compact.startsWith('NLID') ||
    compact.startsWith('NINJA') ||
    compact.startsWith('SHPNV') ||
    /^NV[A-Z0-9]{4,}$/.test(compact) ||
    /^N[A-Z]{2}\d{5,}$/.test(compact)
  ) {
    return 'Ninja Xpress';
  }

  // 12. Pos Indonesia
  if (
    compact.startsWith('POS') ||
    compact.startsWith('QPOS') ||
    /^[PQ]\d{6,}$/.test(compact) ||
    /^1[4-9]\d{7,}$/.test(compact)
  ) {
    return 'Pos Indonesia';
  }

  // 13. Lion Parcel
  if (
    compact.startsWith('LION') ||
    compact.startsWith('11LP') ||
    compact.startsWith('99LP') ||
    /^\d{2}LP[A-Z0-9]*$/.test(compact) ||
    /^LP\d{5,}$/.test(compact)
  ) {
    return 'Lion Parcel';
  }

  // 14. Wahana
  if (
    compact.startsWith('WHN') ||
    compact.startsWith('WAHANA') ||
    /^[A-Z]{3}\d{5,7}$/.test(compact)
  ) {
    return 'Wahana';
  }

  // 15. Barakah & Instan/SameDay
  if (compact.startsWith('BRK') || compact.startsWith('BARAKA')) return 'Barakah';
  if (compact.startsWith('GOSEND') || code.startsWith('GK-') || /^GK\d+/.test(compact)) {
    return 'GoSend';
  }
  if (compact.startsWith('GRAB') || compact.startsWith('GRB')) return 'GrabInstan';
  if (compact.startsWith('INSTAN')) return 'Instan';
  if (compact.startsWith('SAMEDAY')) return 'SameDay';

  if (contextCourier) return contextCourier;

  // 16. Comprehensive fallback classification so valid resi never fall into "Lainnya"
  if (/^8/.test(compact)) return 'J&T Cargo';
  if (/^7\d+$/.test(compact)) return 'J&T Express';
  if (/^2\d+$/.test(compact)) return 'J&T Cargo';
  if (/^5\d+$/.test(compact)) return 'J&T Cargo';
  if (/^6\d+$/.test(compact)) return 'TIKI';
  if (/^9\d+$/.test(compact)) return 'Lion Parcel';
  if (/^1\d+$/.test(compact)) return 'Anteraja';
  if (/^[034]\d+$/.test(compact)) return 'JNE';
  if (/^ID/.test(compact)) return 'ID Express';
  if (/^J/.test(compact)) return 'J&T Express';
  if (/^S/.test(compact)) return 'SPX Express';
  if (/^L/.test(compact)) return 'Lazada Express';
  if (/^N/.test(compact)) return 'Ninja Xpress';
  if (/^A/.test(compact)) return 'Anteraja';
  if (/^T/.test(compact)) return 'JNE';
  if (/^W/.test(compact)) return 'Wahana';
  if (/^B/.test(compact)) return 'Barakah';
  if (/^G/.test(compact)) return 'GoSend';

  return 'JNE';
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

export function parseWeightToGrams(
  raw: unknown,
  assumeKgUnit = false
): number | undefined {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return undefined;
    const grams = assumeKgUnit
      ? Math.round(raw * 1000)
      : !Number.isInteger(raw) && raw <= 50
        ? Math.round(raw * 1000)
        : Math.round(raw);
    return grams >= 1 && grams <= 500_000 ? grams : undefined;
  }

  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const unitMatch = trimmed.match(
    /(?:^|[\s:=])(\d+(?:[.,]\d+)?)\s*(kg|kilogram|kilo|gr|gram|grams|g)\b/i
  );
  if (unitMatch) {
    const numStr = unitMatch[1];
    const unit = unitMatch[2].toLowerCase();
    const isKg = unit.startsWith('k');
    if (isKg) {
      const normalizedKg = numStr.replace(',', '.');
      const val = Number.parseFloat(normalizedKg);
      if (Number.isFinite(val) && val > 0) {
        const grams = Math.round(val * 1000);
        return grams >= 1 && grams <= 500_000 ? grams : undefined;
      }
    } else {
      const normalizedGr = /^\d{1,3}(?:\.\d{3})+$/.test(numStr)
        ? numStr.replace(/\./g, '')
        : numStr.replace(',', '.');
      const val = Number.parseFloat(normalizedGr);
      if (Number.isFinite(val) && val > 0) {
        const grams = Math.round(val);
        return grams >= 1 && grams <= 500_000 ? grams : undefined;
      }
    }
  }

  // Unitless numeric value (from explicit weight field / parameter)
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
    const hasDecimal = /[.,]/.test(trimmed);
    const isThousandsDot = /^\d{1,3}(?:\.\d{3})+$/.test(trimmed);
    const val = isThousandsDot
      ? Number.parseFloat(trimmed.replace(/\./g, ''))
      : Number.parseFloat(trimmed.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return undefined;
    const grams =
      assumeKgUnit || (hasDecimal && !isThousandsDot && val <= 50)
        ? Math.round(val * 1000)
        : Math.round(val);
    return grams >= 1 && grams <= 500_000 ? grams : undefined;
  }

  return undefined;
}

function cleanCustomerName(raw: string): string | undefined {
  const cleaned = raw
    .replace(
      /^(?:NAMA\s*PELANGGAN|NAMA\s*PENERIMA|PELANGGAN|PENERIMA|CUSTOMER|BUYER|RECIPIENT|PEMBELI|KEPADA|TUJUAN|NAMA|TO)\s*[:=]\s*/i,
      ''
    )
    .replace(/\b(?:BERAT|WEIGHT|WT)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:kg|kilogram|kilo|gr|gram|grams|g)\b/gi, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|kilogram|kilo|gr|gram|grams|g)\b/gi, '')
    .replace(/\b(NON[-\s_]?COD|NONCOD|COD|DFOD|RP\.?\s*[\d.,]+)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-|:;,\s]+|[-|:;,\s]+$/g, '')
    .trim();
  if (!cleaned || cleaned.length < 2) return undefined;
  // Ignore pure tracking-like tokens or pure numeric strings
  if (/^\d+$/.test(cleaned)) return undefined;
  return cleaned;
}

export function formatWeightLabel(weightGrams?: number): string {
  if (!weightGrams || !Number.isFinite(weightGrams) || weightGrams <= 0) return '—';
  const rounded = Math.round(weightGrams);
  if (rounded >= 1000) {
    const kg = Number((rounded / 1000).toFixed(2)).toLocaleString('id-ID');
    return `${rounded.toLocaleString('id-ID')} gr (${kg} kg)`;
  }
  return `${rounded.toLocaleString('id-ID')} gr`;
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

  // 1. JSON QR payload (e.g. {"resi":"SPXID123","nama":"Budi","berat":"1.2kg","cod":150000})
  if (normalized.startsWith('{') && normalized.endsWith('}')) {
    try {
      const parsed = JSON.parse(normalized) as Record<string, unknown>;
      const rawResi = String(
        parsed.resi ?? parsed.tracking ?? parsed.trackingNumber ?? parsed.awb ?? parsed.waybill ?? ''
      )
        .trim()
        .toUpperCase();
      const rawNama = String(
        parsed.nama ??
          parsed.name ??
          parsed.penerima ??
          parsed.namaPenerima ??
          parsed.nama_penerima ??
          parsed.pelanggan ??
          parsed.customer ??
          parsed.buyer ??
          parsed.recipient ??
          ''
      ).trim();
      const weightGrams =
        parseWeightToGrams(
          parsed.beratKg ??
            parsed.weightKg ??
            parsed.weight_kg ??
            parsed.totalWeightKg ??
            parsed.grossWeightKg ??
            parsed.kg,
          true
        ) ??
        parseWeightToGrams(
          parsed.berat ??
            parsed.beratPaket ??
            parsed.berat_paket ??
            parsed.bobot ??
            parsed.weight ??
            parsed.totalWeight ??
            parsed.total_weight ??
            parsed.grossWeight ??
            parsed.gross_weight ??
            parsed.beratGram ??
            parsed.berat_gram ??
            parsed.weightGrams ??
            parsed.weight_grams ??
            parsed.wt ??
            parsed.w
        );
      const rawCodVal = parsed.cod ?? parsed.codAmount ?? parsed.tagihan ?? parsed.payment ?? '';
      const codDigits =
        typeof rawCodVal === 'number'
          ? Math.max(0, Math.round(rawCodVal))
          : Number.parseInt(String(rawCodVal).replace(/\D/g, ''), 10) || 0;
      const payToken = parsePaymentToken(String(parsed.payment ?? parsed.metode ?? rawCodVal));
      const paymentType: PaymentType | undefined =
        codDigits > 0 ? 'cod' : payToken.paymentType;

      if (rawResi) {
        const explicitCourier = String(
          parsed.kurir ?? parsed.ekspedisi ?? parsed.courier ?? ''
        ).trim();
        return {
          trackingNumber: rawResi,
          detectedCourier: detectCourierFromTracking(rawResi, explicitCourier),
          recipientName: cleanCustomerName(rawNama),
          weightGrams,
          paymentType,
          codAmount: paymentType === 'cod' ? codDigits : paymentType === 'non_cod' ? 0 : undefined,
        };
      }
    } catch {
      // Fall through to structured/plain parsing
    }
  }

  // 1b. URL QR payload (e.g. https://track.example.com/?awb=SPXID123456&nama=Budi&berat=1.2kg)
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
        const urlNama =
          url.searchParams.get('nama') ??
          url.searchParams.get('penerima') ??
          url.searchParams.get('pelanggan') ??
          url.searchParams.get('customer') ??
          url.searchParams.get('recipient') ??
          url.searchParams.get('name') ??
          '';
        const urlWeight =
          parseWeightToGrams(url.searchParams.get('kg'), true) ??
          parseWeightToGrams(
            url.searchParams.get('berat') ??
              url.searchParams.get('weight') ??
              url.searchParams.get('bobot') ??
              url.searchParams.get('gram')
          );
        return {
          trackingNumber: cleanUrlResi,
          detectedCourier: detectCourierFromTracking(cleanUrlResi, normalized),
          recipientName: cleanCustomerName(urlNama),
          weightGrams: urlWeight,
        };
      }
    } catch {
      // Fall through
    }
  }

  // 2. Delimited label QR/barcode (|, ;, tab, or multi-field commas preserving decimal commas like 1,5kg)
  const splitDelimitedParts = (text: string): string[] => {
    if (text.includes('|') || text.includes(';') || rawInput.includes('\t')) {
      return rawInput
        .replace(/\r?\n/g, '|')
        .split(/[|;\t]/)
        .map((p) => p.trim())
        .filter(Boolean);
    }
    if (text.includes(',')) {
      const out: string[] = [];
      let buf = '';
      for (let idx = 0; idx < text.length; idx += 1) {
        const ch = text[idx];
        const prev = text[idx - 1] ?? '';
        const next = text[idx + 1] ?? '';
        const isDecimalComma = /\d/.test(prev) && /\d/.test(next);
        if (ch === ',' && !isDecimalComma) {
          if (buf.trim()) out.push(buf.trim());
          buf = '';
        } else {
          buf += ch;
        }
      }
      if (buf.trim()) out.push(buf.trim());
      return out;
    }
    return [];
  };

  const delimitedParts = splitDelimitedParts(normalized);
  if (delimitedParts.length >= 2) {
    const tracking = delimitedParts[0]
      .replace(/^(RESI|AWB|NO\.?\s*RESI|TRACKING|WAYBILL)\s*[:=]\s*/i, '')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    let recipientName: string | undefined;
    let weightGrams: number | undefined;
    let paymentType: PaymentType | undefined;
    let codAmount: number | undefined;

    for (let i = 1; i < delimitedParts.length; i += 1) {
      const part = delimitedParts[i];
      const pay = parsePaymentToken(part);
      const maybeExplicitWeight =
        /^(?:BERAT(?:\s*KOTOR)?|WEIGHT|GROSS\s*WEIGHT|BOBOT|WT)\s*[:=]/i.test(part)
          ? parseWeightToGrams(
              part.replace(/^(?:BERAT(?:\s*KOTOR)?|WEIGHT|GROSS\s*WEIGHT|BOBOT|WT)\s*[:=]\s*/i, '')
            )
          : /\d+(?:[.,]\d+)?\s*(kg|kilogram|kilo|gr|gram|grams|g)\b/i.test(part)
            ? parseWeightToGrams(part)
            : undefined;

      if (maybeExplicitWeight !== undefined) {
        weightGrams = maybeExplicitWeight;
      } else if (pay.paymentType) {
        paymentType = pay.paymentType;
        codAmount = pay.codAmount;
      } else if (/^(RP\.?\s*)?\d[\d.,]*$/i.test(part)) {
        const val = Number.parseInt(part.replace(/\D/g, ''), 10) || 0;
        paymentType = val > 0 ? 'cod' : 'non_cod';
        codAmount = val;
      } else if (!recipientName) {
        recipientName = cleanCustomerName(part);
      }
    }

    if (tracking.length >= 5 && /\d/.test(tracking)) {
      return {
        trackingNumber: tracking,
        detectedCourier: detectCourierFromTracking(tracking, normalized),
        recipientName,
        weightGrams,
        paymentType,
        codAmount,
      };
    }
  }

  // 2b. Key-value prefix anywhere in multi-line or structured label text
  //     (e.g. "Resi: SPXID0492817201\nPenerima: Rina Kusuma\nBerat: 1.5 kg")
  const kvMatch = normalized.match(
    /(?:^|\s)(?:RESI|AWB|NO\.?\s*RESI|TRACKING|WAYBILL|NO\.?\s*PENGIRIMAN)\s*[:=]\s*([A-Za-z0-9-]{5,})/i
  );
  if (kvMatch && kvMatch[1]) {
    const tracking = kvMatch[1].toUpperCase();
    const rawLines = rawInput.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let recipientName: string | undefined;
    let weightGrams: number | undefined;

    for (const line of rawLines) {
      if (!recipientName) {
        const nameLineMatch = line.match(
          /^(?:NAMA\s*PELANGGAN|NAMA\s*PENERIMA|PELANGGAN|PENERIMA|CUSTOMER|BUYER|RECIPIENT|KEPADA|TO|NAMA)\s*[:=]\s*(.+)$/i
        );
        if (nameLineMatch?.[1]) {
          recipientName = cleanCustomerName(nameLineMatch[1]);
        }
      }
      if (weightGrams === undefined) {
        const weightLineMatch = line.match(
          /^(?:BERAT(?:\s*KOTOR)?|WEIGHT|GROSS\s*WEIGHT|BOBOT|WT|TOTAL\s*BERAT)\s*[:=]\s*(.+)$/i
        );
        if (weightLineMatch?.[1]) {
          weightGrams = parseWeightToGrams(weightLineMatch[1]);
        }
      }
    }

    if (!recipientName) {
      const inlineNameMatch = normalized.match(
        /(?:NAMA\s*PELANGGAN|NAMA\s*PENERIMA|PELANGGAN|PENERIMA|CUSTOMER|BUYER|RECIPIENT|KEPADA|NAMA)\s*[:=]\s*([A-Za-z0-9 .,'-]{2,45}?)(?=\s+(?:BERAT|WEIGHT|BOBOT|WT|COD|NON[-\s_]?COD|RP|RESI|AWB|ALAMAT|$))/i
      );
      if (inlineNameMatch?.[1]) {
        recipientName = cleanCustomerName(inlineNameMatch[1]);
      }
    }
    if (weightGrams === undefined) {
      weightGrams = parseWeightToGrams(normalized);
    }
    const pay = parsePaymentToken(normalized);

    return {
      trackingNumber: tracking,
      detectedCourier: detectCourierFromTracking(tracking, normalized),
      recipientName,
      weightGrams,
      paymentType: pay.paymentType,
      codAmount: pay.codAmount,
    };
  }

  // 3. Inline tagged barcode (e.g. "SPXID0492817201-800GR", "SPXID0492817201-1.5KG-COD150000", "JY2500123-NONCOD")
  if (!normalized.includes(' ')) {
    let workingInline = normalized;
    let inlineWeightGrams: number | undefined;
    const hyphenWeightMatch = workingInline.match(
      /-(\d+(?:[.,]\d+)?\s*(?:KG|KILOGRAM|KILO|GR|GRAM|GRAMS|G))(?=$|-)/i
    );
    if (hyphenWeightMatch && hyphenWeightMatch.index !== undefined && hyphenWeightMatch.index >= 5) {
      const parsedInlineWeight = parseWeightToGrams(hyphenWeightMatch[1]);
      if (parsedInlineWeight !== undefined) {
        inlineWeightGrams = parsedInlineWeight;
        workingInline =
          workingInline.slice(0, hyphenWeightMatch.index) +
          workingInline.slice(hyphenWeightMatch.index + hyphenWeightMatch[0].length);
      }
    }

    const inlineTagMatch = workingInline.match(
      /^([A-Za-z0-9-]+?)(?:-(NON[-\s_]?COD|NONCOD|COD|DFOD)(?:-(?:RP\.?\s*)?(\d[\d.,]*))?)?$/i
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
        detectedCourier: detectCourierFromTracking(tracking, normalized),
        weightGrams: inlineWeightGrams,
        paymentType,
        codAmount,
      };
    }
  }

  // 4. Space-delimited label text (e.g. "SPXID0492817201 Rina Kusuma 1.2kg COD 150000")
  const spaceTokens = normalized.split(/\s+/).filter(Boolean);
  if (spaceTokens.length >= 2) {
    const resiTokenIdx = spaceTokens.findIndex((tok) => {
      const cleanTok = tok.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (/^\d+(?:[.,]\d+)?(?:KG|KILOGRAM|KILO|GR|GRAM|GRAMS|G)$/i.test(cleanTok)) {
        return false;
      }
      return (
        cleanTok.length >= 6 &&
        /\d/.test(cleanTok) &&
        !/^(NONCOD|COD|DFOD|RP\d+)$/.test(cleanTok)
      );
    });
    if (resiTokenIdx >= 0) {
      const tracking = spaceTokens[resiTokenIdx].toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const rest = spaceTokens.filter((_, idx) => idx !== resiTokenIdx).join(' ').trim();
      const pay = parsePaymentToken(rest);
      const weightGrams = parseWeightToGrams(rest);
      const recipientName = cleanCustomerName(rest);
      return {
        trackingNumber: tracking,
        detectedCourier: detectCourierFromTracking(tracking, normalized),
        recipientName,
        weightGrams,
        paymentType: pay.paymentType,
        codAmount: pay.codAmount,
      };
    }
  }

  const cleanTracking = normalized.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return {
    trackingNumber: cleanTracking,
    detectedCourier: detectCourierFromTracking(cleanTracking, normalized),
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

export function formatPackingDateParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  const date = d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return { date, time };
}

export function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function formatCurrencyId(amount: number): string {
  if (!amount) return '—';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}
