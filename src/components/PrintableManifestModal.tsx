import { useRef } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { HandoverManifest, PackedOrder, formatTimeShort } from '../types/packing';
import { BarcodeSvg } from './BarcodeSvg';

interface PrintableManifestModalProps {
  manifest: HandoverManifest | null;
  orders: PackedOrder[];
  warehouseName: string;
  onClose: () => void;
}

export function PrintableManifestModal({
  manifest,
  orders,
  warehouseName,
  onClose,
}: PrintableManifestModalProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);

  if (!manifest) return null;

  const manifestOrders = orders.filter((o) => manifest.orderIds.includes(o.id));
  const totalWeightKg = (
    manifestOrders.reduce((sum, o) => sum + (o.weightGrams || 0), 0) / 1000
  ).toFixed(2);

  const handleDownloadHtml = () => {
    const content = sheetRef.current?.innerHTML;
    if (!content) return;
    const htmlDoc = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Surat Jalan ${manifest.id}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .font-mono { font-family: ui-monospace, monospace; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 24px; }
    .border { border: 1px solid #cbd5e1; padding: 16px; border-radius: 6px; }
    @media print { body { margin: 8mm; } }
  </style>
</head>
<body>${content}</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Surat_Jalan_${manifest.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto print:static print:block print:bg-white print:p-0 print:overflow-visible"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden my-4 print:max-w-none print:border-0 print:rounded-none print:shadow-none print:my-0 print:overflow-visible">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 bg-slate-50">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Pratinjau Cetak Surat Jalan &amp; Barcode Serah Terima
            </h3>
            <p className="text-xs text-slate-500">
              Dapat dicetak ke A4, disimpan sebagai PDF, atau diunduh sebagai file Surat Jalan HTML.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh Surat Jalan (.html)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"
              aria-label="Tutup pratinjau"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div ref={sheetRef} className="p-6 sm:p-8 space-y-6 text-slate-900">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-300 pb-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500">{warehouseName}</p>
              <h1 className="text-xl font-bold text-slate-900">
                Berita Acara Serah Terima Paket (Manifest Kurir)
              </h1>
              <div className="text-xs text-slate-600 space-y-0.5 pt-1">
                <p>
                  No. Manifest: <strong className="font-mono text-slate-900">{manifest.id}</strong> ·{' '}
                  Tanggal: <span className="font-mono">{formatTimeShort(manifest.createdAt)}</span>
                </p>
                <p>
                  Ekspedisi: <strong>{manifest.courierService}</strong> · Kurir:{' '}
                  <strong>{manifest.courierPersonName}</strong>{' '}
                  {manifest.vehiclePlate ? `(${manifest.vehiclePlate})` : ''}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <BarcodeSvg value={manifest.id} height={44} width={1.5} fontSize={11} />
            </div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100 text-slate-800">
                <th className="border-r border-slate-300 px-2.5 py-2 text-center w-9">No</th>
                <th className="border-r border-slate-300 px-2.5 py-2 text-left">Barcode Resi</th>
                <th className="border-r border-slate-300 px-2.5 py-2 text-left">Penerima &amp; Isi</th>
                <th className="border-r border-slate-300 px-2.5 py-2 text-right">Qty / Berat</th>
                <th className="px-2.5 py-2 text-center">Status Kurir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 border-b border-slate-400">
              {manifestOrders.map((o, idx) => {
                const verified = manifest.scannedTrackingNumbers.includes(o.trackingNumber);
                return (
                  <tr key={o.id}>
                    <td className="border-r border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-2">
                      <BarcodeSvg value={o.trackingNumber} height={28} width={1.2} fontSize={10} />
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-2">
                      <div className="font-semibold text-slate-900">{o.recipientName}</div>
                      <div className="text-slate-600">{o.itemSummary}</div>
                      <div className="font-mono text-[11px] text-slate-500">Order: {o.orderRef}</div>
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                      {o.qty} koli · {o.weightGrams} gr
                    </td>
                    <td className="px-2.5 py-2 text-center font-medium">
                      {verified ? 'TERVERIFIKASI' : '[   ] Cek Kurir'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="flex flex-wrap items-center justify-between text-xs font-medium text-slate-700">
            <span>Total Paket: {manifestOrders.length} koli</span>
            <span>Total Berat Keseluruhan: {totalWeightKg} kg</span>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div className="border border-slate-300 rounded p-4 flex flex-col items-center justify-between text-center min-h-[140px]">
              <p className="font-semibold text-slate-800">Diserahkan Oleh (Gudang)</p>
              {manifest.packerSignatureDataUrl ? (
                <img
                  src={manifest.packerSignatureDataUrl}
                  alt="Tanda tangan petugas gudang"
                  className="h-16 object-contain my-1"
                />
              ) : (
                <div className="h-14" />
              )}
              <div className="w-full border-t border-slate-300 pt-2 font-medium">
                {manifest.packerName || '________________'}
              </div>
            </div>
            <div className="border border-slate-300 rounded p-4 flex flex-col items-center justify-between text-center min-h-[140px]">
              <p className="font-semibold text-slate-800">Diterima Oleh (Kurir Ekspedisi)</p>
              <div className="flex items-center justify-center gap-3 my-1">
                {manifest.courierFacePhotoUrl && (
                  <img
                    src={manifest.courierFacePhotoUrl}
                    alt="Foto wajah kurir"
                    className="h-14 w-14 rounded object-cover border border-slate-300"
                  />
                )}
                {manifest.signatureDataUrl ? (
                  <img
                    src={manifest.signatureDataUrl}
                    alt="Tanda tangan kurir"
                    className="h-16 object-contain"
                  />
                ) : (
                  !manifest.courierFacePhotoUrl && <div className="h-14" />
                )}
              </div>
              <div className="w-full border-t border-slate-300 pt-2 font-medium">
                {manifest.courierPersonName || '________________'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
