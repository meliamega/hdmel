import { CourierCode, PaymentType, detectCourierFromTracking } from '../types/packing';

export interface ScannedLabelVisionResult {
  trackingNumber: string;
  courier: CourierCode | '';
  recipientName: string;
  weightGrams: number;
  paymentType: PaymentType | 'unknown';
  codAmount: number;
  itemSummary: string;
}

export function captureVideoFrameBase64(
  video: HTMLVideoElement,
  maxDim = 960,
  quality = 0.78
): { imageBase64: string; mimeType: 'image/jpeg' } | null {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(vw, vh) > maxDim ? maxDim / Math.max(vw, vh) : 1;
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] ?? '';
  if (!base64) return null;
  return { imageBase64: base64, mimeType: 'image/jpeg' };
}

export async function fileToCompressedBase64(
  file: File,
  maxDim = 1280,
  quality = 0.82
): Promise<{ imageBase64: string; mimeType: 'image/jpeg' }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal memuat foto label resi.'));
      img.src = objectUrl;
    });

    const scale = Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tidak dapat memproses gambar label.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1] ?? '';
    if (!base64) {
      throw new Error('Hasil konversi gambar label kosong.');
    }
    return { imageBase64: base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function analyzeShippingLabelImage(payload: {
  imageBase64: string;
  mimeType: string;
}): Promise<ScannedLabelVisionResult> {
  const res = await fetch('/api/scan-label', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<ScannedLabelVisionResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Gagal membaca label (${res.status}).`);
  }

  const tracking = String(data.trackingNumber ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const rawCourier = String(data.courier ?? '').trim();
  const resolvedCourier = tracking
    ? detectCourierFromTracking(tracking, rawCourier)
    : rawCourier
      ? detectCourierFromTracking(rawCourier, rawCourier)
      : '';

  return {
    trackingNumber: tracking,
    courier: resolvedCourier,
    recipientName: String(data.recipientName ?? '').trim(),
    weightGrams:
      typeof data.weightGrams === 'number' && Number.isFinite(data.weightGrams) && data.weightGrams > 0
        ? Math.round(data.weightGrams)
        : 0,
    paymentType:
      data.paymentType === 'cod' || data.paymentType === 'non_cod'
        ? data.paymentType
        : 'unknown',
    codAmount:
      typeof data.codAmount === 'number' && Number.isFinite(data.codAmount) && data.codAmount > 0
        ? Math.round(data.codAmount)
        : 0,
    itemSummary: String(data.itemSummary ?? '').trim(),
  };
}
