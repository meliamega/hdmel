import * as XLSX from 'xlsx';
import {
  COURIER_OPTIONS,
  CourierCode,
  HandoverManifest,
  PackedOrder,
  detectCourierFromTracking,
  getOrderPaymentType,
  parseWeightToGrams,
} from '../types/packing';

const STATUS_LABEL: Record<PackedOrder['status'], string> = {
  unpacked: 'Belum di-packing',
  packed: 'Sudah di-packing',
  queued_for_courier: 'Siap Scan Kurir',
  handed_over: 'Diserahkan ke Kurir',
};

export function exportOrdersToXlsx(orders: PackedOrder[], filenamePrefix = 'PackSheet_Pesanan'): void {
  const rows = orders.map((o, idx) => ({
    No: idx + 1,
    Tanggal: o.packedAt ? new Date(o.packedAt).toLocaleString('id-ID') : '',
    'No. Resi / Barcode': o.trackingNumber,
    'No. Pesanan': o.orderRef,
    Ekspedisi: o.courier,
    'Keterangan Packing': STATUS_LABEL[o.status],
    Qty: o.qty,
    'Berat (gr)': o.weightGrams,
    Penerima: o.recipientName,
    'Isi Paket': o.itemSummary,
    Pembayaran: getOrderPaymentType(o) === 'cod' ? 'COD' : 'Non-COD',
    'COD (Rp)': o.codAmount,
    'No. Manifest': o.manifestId ?? '',
    'Nama Kurir': o.courierName,
    'Waktu Serah Terima': o.handedOverAt ? new Date(o.handedOverAt).toLocaleString('id-ID') : '',
    'Admin Packing': o.packerName,
    Catatan: o.notes,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 20 },
    { wch: 22 },
    { wch: 16 },
    { wch: 15 },
    { wch: 20 },
    { wch: 6 },
    { wch: 11 },
    { wch: 20 },
    { wch: 26 },
    { wch: 11 },
    { wch: 13 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Pesanan Packing');
  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${filenamePrefix}_${dateStamp}.xlsx`);
}

export function exportManifestToXlsx(manifest: HandoverManifest, orders: PackedOrder[]): void {
  const manifestOrders = orders.filter((o) => manifest.orderIds.includes(o.id));
  const rows = manifestOrders.map((o, idx) => {
    const scannedByCourier = manifest.scannedTrackingNumbers.includes(o.trackingNumber);
    return {
      No: idx + 1,
      'No. Manifest': manifest.id,
      'No. Resi / Barcode': o.trackingNumber,
      'No. Pesanan': o.orderRef,
      Ekspedisi: o.courier,
      Penerima: o.recipientName,
      'Isi Paket': o.itemSummary,
      Qty: o.qty,
      'Berat (gr)': o.weightGrams,
      'COD (Rp)': o.codAmount,
      'Verifikasi Scan Kurir': scannedByCourier ? 'TERVERIFIKASI' : 'BELUM SCAN',
      'Nama Kurir': manifest.courierPersonName || o.courierName,
      'Waktu Serah Terima': o.handedOverAt ? new Date(o.handedOverAt).toLocaleString('id-ID') : '',
      Catatan: o.notes,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 26 },
    { wch: 6 },
    { wch: 11 },
    { wch: 13 },
    { wch: 22 },
    { wch: 18 },
    { wch: 20 },
    { wch: 24 },
  ];

  const totalGrams = manifestOrders.reduce((acc, o) => acc + (o.weightGrams || 0), 0);
  const summaryRows = [
    { Keterangan: 'No. Manifest', Nilai: manifest.id },
    { Keterangan: 'Ekspedisi', Nilai: manifest.courierService },
    { Keterangan: 'Nama Kurir', Nilai: manifest.courierPersonName },
    { Keterangan: 'No. HP Kurir', Nilai: manifest.courierPhone || '-' },
    { Keterangan: 'Plat Armada', Nilai: manifest.vehiclePlate || '-' },
    { Keterangan: 'Petugas Gudang', Nilai: manifest.packerName },
    { Keterangan: 'Total Paket', Nilai: manifestOrders.length },
    { Keterangan: 'Paket Ter-scan Kurir', Nilai: manifest.scannedTrackingNumbers.length },
    { Keterangan: 'Total Berat (kg)', Nilai: Number((totalGrams / 1000).toFixed(2)) },
    { Keterangan: 'Status Serah Terima', Nilai: manifest.status === 'completed' ? 'Selesai Diserahkan' : 'Menunggu Scan' },
    { Keterangan: 'Waktu Dibuat', Nilai: manifest.createdAt ? new Date(manifest.createdAt).toLocaleString('id-ID') : '' },
    { Keterangan: 'Waktu Selesai', Nilai: manifest.completedAt ? new Date(manifest.completedAt).toLocaleString('id-ID') : '-' },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 24 }, { wch: 32 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daftar Paket');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan Manifest');
  XLSX.writeFile(workbook, `SerahTerima_${manifest.id}.xlsx`);
}

export function exportHandedOverOrdersToXlsx(orders: PackedOrder[]): void {
  const handedOver = orders.filter((o) => o.status === 'handed_over');
  const rows = handedOver.map((o, idx) => ({
    No: idx + 1,
    'No. Resi / Barcode': o.trackingNumber,
    'No. Pesanan': o.orderRef,
    Ekspedisi: o.courier,
    Penerima: o.recipientName,
    'Isi Paket': o.itemSummary,
    Qty: o.qty,
    'Berat (gr)': o.weightGrams,
    'COD (Rp)': o.codAmount,
    'No. Manifest': o.manifestId ?? '',
    'Nama Kurir': o.courierName,
    'Waktu Serah Terima': o.handedOverAt ? new Date(o.handedOverAt).toLocaleString('id-ID') : '',
    'Admin Packing': o.packerName,
    Catatan: o.notes,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 22 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 26 },
    { wch: 6 },
    { wch: 11 },
    { wch: 13 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sudah Diserahkan');
  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `PackSheet_Diserahkan_${dateStamp}.xlsx`);
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeCourier(raw: unknown, trackingNumber: string): CourierCode {
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'lainnya' || lower === 'other' || lower === '-') {
      return detectCourierFromTracking(trackingNumber);
    }
    if (lower.includes('jne yes') || lower.includes('jneyes')) return 'JNE YES';
    if (lower.includes('jne')) return 'JNE';
    if ((lower.includes('j&t') || lower.includes('jnt') || lower.includes('jt')) && lower.includes('cargo')) {
      return 'J&T Cargo';
    }
    if (lower.includes('j&t') || lower.includes('jnt')) return 'J&T Express';
    if ((lower.includes('shopee') || lower.includes('shoppe') || lower.includes('spx')) && lower.includes('std')) {
      return 'Shopee STD';
    }
    if ((lower.includes('shopee') || lower.includes('shoppe') || lower.includes('spx')) && lower.includes('eco')) {
      return 'Shopee ECO';
    }
    if ((lower.includes('shopee') || lower.includes('shoppe') || lower.includes('spx')) && lower.includes('hemat')) {
      return 'Shopee Hemat';
    }
    if (lower.includes('shopee') || lower.includes('shoppe') || lower.includes('spx')) return 'SPX Express';
    if (lower.includes('lazada') || lower.includes('lex') || lower.includes('lxad')) return 'Lazada Express';
    if (lower.includes('gosend') || lower.includes('gojek')) return 'GoSend';
    if (lower.includes('grab')) return 'GrabInstan';
    if (lower.includes('sameday') || lower.includes('same day')) return 'SameDay';
    if (lower.includes('instan')) return 'Instan';
    if (lower.includes('anterin')) return 'AnterinAja';
    if (lower.includes('anter')) return 'Anteraja';
    if (lower.includes('barak')) return 'Barakah';
    if (lower.includes('sentral') || lower.includes('sentaral')) return 'Sentral Cargo';
    if (lower.includes('sicepat') || lower.includes('si cepat')) return 'SiCepat';
    if (lower.includes('id express') || lower === 'ide') return 'ID Express';
    if (lower.includes('ninja')) return 'Ninja Xpress';
    if (lower.includes('tiki')) return 'TIKI';
    if (lower.includes('lion')) return 'Lion Parcel';
    if (lower.includes('wahana')) return 'Wahana';
    if (lower.includes('pos')) return 'Pos Indonesia';
    const exactMatch = COURIER_OPTIONS.find((c) => c.toLowerCase() === lower);
    if (exactMatch) return exactMatch;
    return trimmed;
  }
  return detectCourierFromTracking(trackingNumber);
}

export async function parseImportedSpreadsheet(file: File): Promise<Partial<PackedOrder>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const parsed: Partial<PackedOrder>[] = [];

  for (const row of rawRows) {
    const entries = Object.entries(row);
    const findColWithHeader = (candidates: string[]): { value: string; header: string } => {
      for (const [k, v] of entries) {
        const nk = normalizeHeader(k);
        if (candidates.some((cand) => nk.includes(cand))) {
          return { value: String(v ?? '').trim(), header: nk };
        }
      }
      return { value: '', header: '' };
    };

    const findCol = (candidates: string[]): string => findColWithHeader(candidates).value;

    const dateRaw = findCol(['tanggal', 'waktu', 'date', 'created']);
    const trackingNumber = findCol(['resi', 'tracking', 'awb', 'barcode', 'waybill']);
    const orderRef = findCol(['pesanan', 'order', 'invoice', 'trx']);
    const recipientName = findCol(['penerima', 'pembeli', 'customer', 'nama', 'recipient']);
    const itemSummary = findCol(['isi', 'produk', 'barang', 'item', 'sku']);
    const courierRaw = findCol(['ekspedisi', 'kurir', 'jasa', 'courier', 'shipping']);
    const statusRaw = findCol(['keterangan', 'status']);
    const weightMatch = findColWithHeader(['berat', 'weight', 'bobot']);
    const weightRaw = weightMatch.value;
    const isKgWeightHeader = /\b(kg|kilogram|kilo)\b/i.test(weightMatch.header);
    const qtyRaw = findCol(['qty', 'jumlah', 'koli']);
    const codRaw = findCol(['cod', 'tagihan']);
    const paymentRaw = findCol(['pembayaran', 'metode', 'payment', 'bayar']);
    const notes = findCol(['catatan', 'note', 'keteranganpaket']);

    if (!trackingNumber && !orderRef) continue;

    const cleanResi = trackingNumber || orderRef;
    const codAmount = Math.max(0, Number.parseInt(codRaw.replace(/\D/g, ''), 10) || 0);
    const payCheck = `${paymentRaw} ${codRaw}`.toLowerCase();
    const isNonCodExplicit =
      payCheck.includes('non') ||
      payCheck.includes('transfer') ||
      payCheck.includes('lunas') ||
      payCheck.includes('shopeepay') ||
      payCheck.includes('tidak');
    const isCodExplicit =
      codAmount > 0 ||
      (!isNonCodExplicit &&
        (payCheck.includes('cod') ||
          payCheck.includes('bayar di tempat') ||
          payCheck.trim() === 'ya'));

    const statusLower = statusRaw.toLowerCase();
    const isUnpacked =
      statusLower.includes('belum') || statusLower.includes('unpacked');
    let parsedPackedAt: string | undefined;
    if (dateRaw) {
      const d = new Date(dateRaw);
      if (!Number.isNaN(d.getTime())) {
        parsedPackedAt = d.toISOString();
      }
    }

    parsed.push({
      trackingNumber: cleanResi.toUpperCase(),
      orderRef: orderRef || '-',
      courier: normalizeCourier(courierRaw, cleanResi),
      status: isUnpacked ? 'unpacked' : 'packed',
      packedAt: parsedPackedAt,
      recipientName: recipientName || 'Pelanggan',
      itemSummary: itemSummary || 'Paket Reguler',
      qty: Math.max(1, Number.parseInt(qtyRaw, 10) || 1),
      weightGrams:
        parseWeightToGrams(weightRaw, isKgWeightHeader) ??
        (Math.max(0, Number.parseInt(weightRaw.replace(/\D/g, ''), 10) || 500)),
      codAmount,
      paymentType: isCodExplicit ? 'cod' : 'non_cod',
      notes,
    });
  }

  return parsed;
}

export function parsePastedExcelRows(clipboardText: string): Partial<PackedOrder>[] {
  const lines = clipboardText
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) return [];

  const parsed: Partial<PackedOrder>[] = [];
  for (const line of lines) {
    const cols = line.includes('\t') ? line.split('\t') : line.split(',');
    const first = (cols[0] ?? '').trim();
    if (!first) continue;

    // Skip obvious header row if pasted from Excel
    const lowerFirst = first.toLowerCase();
    if (
      lowerFirst === 'no' ||
      lowerFirst === 'no.' ||
      lowerFirst === 'tanggal' ||
      lowerFirst === 'no. resi' ||
      lowerFirst === 'resi' ||
      lowerFirst === 'tracking'
    ) {
      continue;
    }

    // If col 0 looks like a row number (1, 2, 3...) and col 1 exists, shift by 1
    const isIndexFirst = /^\d{1,3}$/.test(first) && cols.length >= 2;
    const offset = isIndexFirst ? 1 : 0;

    // Detect whether col[offset] is a date (new layout) vs tracking number (legacy layout)
    const firstVal = (cols[offset] ?? '').trim();
    const looksLikeDate =
      /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(firstVal) ||
      /^\d{4}-\d{2}-\d{2}/.test(firstVal) ||
      /^\d{1,2}\s+[A-Za-z]{3}/.test(firstVal);

    if (looksLikeDate && cols[offset + 1]) {
      const trackingNumber = (cols[offset + 1] ?? '').trim().toUpperCase();
      if (!trackingNumber) continue;

      const orderRef = (cols[offset + 2] ?? '').trim() || '-';
      const courierRaw = (cols[offset + 3] ?? '').trim();
      const statusRaw = (cols[offset + 4] ?? '').trim().toLowerCase();
      const qty = Math.max(1, Number.parseInt((cols[offset + 5] ?? '').trim(), 10) || 1);
      const weightColRaw = (cols[offset + 6] ?? '').trim();
      const weightGrams =
        parseWeightToGrams(weightColRaw) ??
        Math.max(0, Number.parseInt((weightColRaw || '500').replace(/\D/g, ''), 10) || 500);
      const recipientName = (cols[offset + 7] ?? '').trim() || 'Pelanggan';
      const itemSummary = (cols[offset + 8] ?? '').trim() || 'Paket Reguler';
      const codColRaw = (cols[offset + 9] ?? '').trim();
      const codAmount = Math.max(0, Number.parseInt(codColRaw.replace(/\D/g, ''), 10) || 0);
      const codColLower = codColRaw.toLowerCase();
      const isCod =
        codAmount > 0 || (!codColLower.includes('non') && codColLower.includes('cod'));

      parsed.push({
        trackingNumber,
        orderRef,
        courier: normalizeCourier(courierRaw, trackingNumber),
        status: statusRaw.includes('belum') || statusRaw.includes('unpacked') ? 'unpacked' : 'packed',
        recipientName,
        itemSummary,
        qty,
        weightGrams,
        codAmount,
        paymentType: isCod ? 'cod' : 'non_cod',
        notes: (cols[offset + 12] ?? '').trim(),
      });
      continue;
    }

    const trackingNumber = firstVal.toUpperCase();
    if (!trackingNumber) continue;

    const orderRef = (cols[offset + 1] ?? '').trim() || '-';
    const courierRaw = (cols[offset + 2] ?? '').trim();
    const recipientName = (cols[offset + 3] ?? '').trim() || 'Pelanggan';
    const itemSummary = (cols[offset + 4] ?? '').trim() || 'Paket Reguler';
    const qty = Math.max(1, Number.parseInt((cols[offset + 5] ?? '').trim(), 10) || 1);
    const weightColRaw = (cols[offset + 6] ?? '').trim();
    const weightGrams =
      parseWeightToGrams(weightColRaw) ??
      Math.max(0, Number.parseInt((weightColRaw || '500').replace(/\D/g, ''), 10) || 500);
    const codColRaw = (cols[offset + 7] ?? '').trim();
    const codAmount = Math.max(0, Number.parseInt(codColRaw.replace(/\D/g, ''), 10) || 0);
    const codColLower = codColRaw.toLowerCase();
    const isCod =
      codAmount > 0 ||
      (!codColLower.includes('non') && codColLower.includes('cod'));

    parsed.push({
      trackingNumber,
      orderRef,
      courier: normalizeCourier(courierRaw, trackingNumber),
      recipientName,
      itemSummary,
      qty,
      weightGrams,
      codAmount,
      paymentType: isCod ? 'cod' : 'non_cod',
      notes: '',
    });
  }

  return parsed;
}

export async function copyOrdersAsTsv(orders: PackedOrder[]): Promise<void> {
  const header = [
    'No',
    'Tanggal',
    'No. Resi',
    'No. Pesanan',
    'Ekspedisi',
    'Keterangan Packing',
    'Qty',
    'Berat (gr)',
    'Penerima',
    'Isi Paket',
    'COD / Non-COD',
    'No. Manifest',
    'Kurir',
    'Catatan',
  ].join('\t');

  const lines = orders.map((o, idx) =>
    [
      idx + 1,
      o.packedAt ? new Date(o.packedAt).toLocaleString('id-ID') : '',
      o.trackingNumber,
      o.orderRef,
      o.courier,
      STATUS_LABEL[o.status],
      o.qty,
      o.weightGrams,
      o.recipientName,
      o.itemSummary,
      getOrderPaymentType(o) === 'cod' ? (o.codAmount > 0 ? o.codAmount : 'COD') : 'Non-COD',
      o.manifestId ?? '',
      o.courierName,
      o.notes,
    ].join('\t')
  );

  await navigator.clipboard.writeText([header, ...lines].join('\n'));
}

export function exportOrdersToCsv(orders: PackedOrder[], filenamePrefix = 'PackSheet_Pesanan'): void {
  const headers = [
    'No',
    'Tanggal',
    'No. Resi / Barcode',
    'No. Pesanan',
    'Ekspedisi',
    'Keterangan Packing',
    'Qty',
    'Berat (gr)',
    'Penerima',
    'Isi Paket',
    'COD (Rp)',
    'Admin Packing',
    'No. Manifest',
    'Nama Kurir',
    'Waktu Serah Terima',
    'Catatan',
  ];

  const escapeCsv = (val: unknown): string => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...orders.map((o, idx) =>
      [
        idx + 1,
        o.packedAt ? new Date(o.packedAt).toLocaleString('id-ID') : '',
        o.trackingNumber,
        o.orderRef,
        o.courier,
        STATUS_LABEL[o.status],
        o.qty,
        o.weightGrams,
        o.recipientName,
        o.itemSummary,
        o.codAmount,
        o.packerName,
        o.manifestId ?? '',
        o.courierName,
        o.handedOverAt ? new Date(o.handedOverAt).toLocaleString('id-ID') : '',
        o.notes,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  // UTF-8 BOM so Microsoft Excel reads Indonesian characters and columns cleanly
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${filenamePrefix}_${dateStamp}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadImportTemplateXlsx(): void {
  const todayLabel = new Date().toISOString().slice(0, 10);
  const sampleRows = [
    {
      Tanggal: todayLabel,
      'No. Resi': 'SPXID0492817299',
      'No. Pesanan': '2612089111A',
      Ekspedisi: 'SPX Express',
      'Keterangan Packing': 'Sudah di-packing',
      Qty: 1,
      'Berat (gr)': 350,
      Penerima: 'Siti Rahmawati',
      'Isi Paket': 'Blouse Katun Putih (L)',
      'COD (Rp)': 0,
      Catatan: 'Contoh baris sudah packing',
    },
    {
      Tanggal: todayLabel,
      'No. Resi': 'JP8821049399',
      'No. Pesanan': '2612089112B',
      Ekspedisi: 'J&T Express',
      'Keterangan Packing': 'Belum di-packing',
      Qty: 1,
      'Berat (gr)': 850,
      Penerima: 'Budi Hartono',
      'Isi Paket': 'Jaket Denim Navy (XL)',
      'COD (Rp)': 245000,
      Catatan: 'Paket COD siap packing',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 22 },
    { wch: 16 },
    { wch: 15 },
    { wch: 20 },
    { wch: 6 },
    { wch: 11 },
    { wch: 20 },
    { wch: 26 },
    { wch: 13 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Impor');
  XLSX.writeFile(workbook, 'Template_Impor_PackSheet.xlsx');
}

export function downloadFullBackupJson(orders: PackedOrder[], manifests: HandoverManifest[]): void {
  const payload = {
    app: 'PackSheet',
    exportedAt: new Date().toISOString(),
    orders,
    manifests,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `PackSheet_Backup_${dateStamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadSvgElementAsFile(svgEl: SVGSVGElement, filename: string): void {
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgEl);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadSvgElementAsPng(svgEl: SVGSVGElement, filename: string): void {
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgEl);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const width = (svgEl.viewBox.baseVal.width || svgEl.getBoundingClientRect().width || 300) * scale;
    const height = (svgEl.viewBox.baseVal.height || svgEl.getBoundingClientRect().height || 100) * scale;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(240, Math.round(width + 32));
    canvas.height = Math.max(100, Math.round(height + 32));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 16, 16, canvas.width - 32, canvas.height - 32);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${filename}.png`;
      a.click();
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
