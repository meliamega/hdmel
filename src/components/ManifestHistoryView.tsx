import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eraser,
  FileDown,
  FileSpreadsheet,
  Pencil,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CourierCode,
  HandoverManifest,
  PackedOrder,
  formatTimeShort,
  getCourierTheme,
} from '../types/packing';
import { exportHandedOverOrdersToXlsx, exportManifestToXlsx } from '../utils/excel';

interface ManifestHistoryViewProps {
  manifests: HandoverManifest[];
  orders: PackedOrder[];
  couriers: string[];
  onOpenCourierScan: (manifestId: string) => void;
  onPrintManifest: (manifest: HandoverManifest) => void;
  onExportManifestJson: (manifest: HandoverManifest) => void;
  onCreateManifest: () => void;
  onUpdateManifest: (
    manifestId: string,
    patch: Partial<
      Pick<
        HandoverManifest,
        'courierService' | 'courierPersonName' | 'courierPhone' | 'vehiclePlate' | 'packerName'
      >
    >
  ) => void;
  onDeleteManifest: (manifestId: string) => void;
  onClearAllManifests: () => void;
  onClearManifestCourierData: () => void;
}

export function ManifestHistoryView({
  manifests,
  orders,
  couriers,
  onOpenCourierScan,
  onPrintManifest,
  onExportManifestJson,
  onCreateManifest,
  onUpdateManifest,
  onDeleteManifest,
  onClearAllManifests,
  onClearManifestCourierData,
}: ManifestHistoryViewProps) {
  const ordersById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const handedOverCount = useMemo(
    () => orders.reduce((acc, o) => acc + (o.status === 'handed_over' ? 1 : 0), 0),
    [orders]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [editingManifest, setEditingManifest] = useState<HandoverManifest | null>(null);
  const [editService, setEditService] = useState('');
  const [editPerson, setEditPerson] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPlate, setEditPlate] = useState('');

  const filteredManifests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return manifests;
    return manifests.filter((m) => {
      if (
        m.id.toLowerCase().includes(q) ||
        m.courierService.toLowerCase().includes(q) ||
        m.courierPersonName.toLowerCase().includes(q) ||
        m.vehiclePlate.toLowerCase().includes(q) ||
        m.packerName.toLowerCase().includes(q)
      ) {
        return true;
      }
      for (const orderId of m.orderIds) {
        const o = ordersById.get(orderId);
        if (
          o &&
          (o.trackingNumber.toLowerCase().includes(q) ||
            o.recipientName.toLowerCase().includes(q) ||
            o.orderRef.toLowerCase().includes(q))
        ) {
          return true;
        }
      }
      return false;
    });
  }, [manifests, ordersById, searchQuery]);

  const openEditModal = (m: HandoverManifest) => {
    setEditingManifest(m);
    setEditService(m.courierService);
    setEditPerson(m.courierPersonName);
    setEditPhone(m.courierPhone);
    setEditPlate(m.vehiclePlate);
  };

  const handleSaveCourierEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingManifest) return;
    onUpdateManifest(editingManifest.id, {
      courierService: editService as CourierCode,
      courierPersonName: editPerson.trim(),
      courierPhone: editPhone.trim(),
      vehiclePlate: editPlate.trim().toUpperCase(),
    });
    setEditingManifest(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Riwayat Manifest Serah Terima Kurir</h2>
          <p className="text-xs text-slate-500">
            Kelola surat jalan, kosongkan atau buat ulang data kurir, serta buka halaman Scan &amp; Tanda Tangan serah terima.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {manifests.length > 0 && (
            <>
              <button
                type="button"
                onClick={onClearManifestCourierData}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                title="Hilangkan semua nama kurir, no HP, dan armada pada daftar manifest agar bisa diisi ulang"
              >
                <Eraser className="h-3.5 w-3.5" />
                Kosongkan Data Kurir
              </button>
              <button
                type="button"
                onClick={onClearAllManifests}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors whitespace-nowrap"
                title="Hapus semua manifest dan kembalikan paket untuk dibuat ulang"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Semua Manifest
              </button>
            </>
          )}
          <button
            type="button"
            disabled={handedOverCount === 0}
            onClick={() => exportHandedOverOrdersToXlsx(orders)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Simpan Semua Diserahkan ({handedOverCount}) .xlsx
          </button>
          <button
            type="button"
            onClick={onCreateManifest}
            className="h-9 px-4 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            + Buat Manifest Baru
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="border border-slate-200 bg-white rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari no. manifest, ekspedisi, nama kurir, plat armada, atau no. resi..."
            className="w-full h-9 pl-9 pr-8 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
          Menampilkan {filteredManifests.length} / {manifests.length} manifest
        </span>
      </div>

      <div className="border border-slate-300 bg-white rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="bg-slate-100 border-b border-slate-300 text-xs font-semibold text-slate-700">
              <tr>
                <th className="border-r border-slate-300 px-3.5 py-2.5">No. Manifest</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5">Waktu Dibuat</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5">Ekspedisi</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5">Nama Kurir</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5">Armada</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5 text-right">Ter-scan / Total</th>
                <th className="border-r border-slate-300 px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredManifests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-xs text-slate-500">
                    {searchQuery
                      ? `Tidak ada manifest yang cocok dengan pencarian "${searchQuery}".`
                      : 'Belum ada manifest serah terima. Klik "+ Buat Manifest Baru" untuk membuat manifest Anda sendiri.'}
                  </td>
                </tr>
              ) : (
                filteredManifests.map((m) => {
                  const total = m.orderIds.length;
                  let scanned = 0;
                  if (m.status === 'completed') {
                    scanned = total;
                  } else {
                    const scannedSet = new Set(m.scannedTrackingNumbers);
                    for (const orderId of m.orderIds) {
                      const o = ordersById.get(orderId);
                      if (o && (o.status === 'handed_over' || scannedSet.has(o.trackingNumber))) {
                        scanned += 1;
                      }
                    }
                  }
                  return (
                    <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                      <td className="border-r border-slate-200 px-3.5 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {m.id}
                      </td>
                      <td className="border-r border-slate-200 px-3.5 py-2.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatTimeShort(m.createdAt)}
                      </td>
                      {(() => {
                        const theme = getCourierTheme(m.courierService);
                        return (
                          <td
                            className={`border-r border-slate-200 px-3.5 py-2.5 font-medium whitespace-nowrap ${theme.cellBg} ${theme.text}`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span>{m.courierService}</span>
                              <span className="font-mono text-[11px] opacity-75">
                                {theme.codePrefix}
                              </span>
                            </div>
                          </td>
                        );
                      })()}
                      <td className="border-r border-slate-200 px-3.5 py-2.5 whitespace-nowrap">
                        {m.courierPersonName ? (
                          <span className="text-slate-800">{m.courierPersonName}</span>
                        ) : (
                          <span className="text-slate-400 italic text-xs">Belum diisi</span>
                        )}
                      </td>
                      <td className="border-r border-slate-200 px-3.5 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {m.vehiclePlate || '—'}
                      </td>
                      <td className="border-r border-slate-200 px-3.5 py-2.5 font-mono text-xs text-right tabular-nums text-slate-900 whitespace-nowrap">
                        {scanned} / {total} paket
                      </td>
                      <td
                        className={`border-r border-slate-200 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap ${
                          m.status === 'completed'
                            ? 'bg-emerald-50/70 text-emerald-800'
                            : 'bg-amber-50/70 text-amber-800'
                        }`}
                      >
                        {m.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                            Selesai
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-amber-700" />
                            Aktif (Scan Kurir)
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenCourierScan(m.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded hover:bg-blue-100 transition-colors"
                          >
                            Scan &amp; TTD
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
                            title="Ubah / Buat Ulang Data Kurir"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Kurir
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintManifest(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
                            title="Cetak Surat Jalan"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportManifestToXlsx(m, orders)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors"
                            title="Simpan file serah terima sebagai Excel (.xlsx)"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            Excel
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportManifestJson(m)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
                            title="Ekspor file manifest .json untuk perangkat kurir"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteManifest(m.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded hover:bg-rose-50 transition-colors"
                            title="Hapus manifest ini"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit / Recreate Courier Info Modal */}
      {editingManifest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Isi / Buat Ulang Data Kurir
                </h3>
                <p className="text-xs text-slate-500 font-mono">{editingManifest.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingManifest(null)}
                className="text-slate-400 hover:text-slate-800"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCourierEdit} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ekspedisi / Kurir
                </label>
                <select
                  value={editService}
                  onChange={(e) => setEditService(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Semua Ekspedisi">Semua Ekspedisi</option>
                  {!couriers.includes(editService) && editService !== 'Semua Ekspedisi' && (
                    <option value={editService}>{editService}</option>
                  )}
                  {couriers.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Kurir Penjemput
                </label>
                <input
                  type="text"
                  value={editPerson}
                  onChange={(e) => setEditPerson(e.target.value)}
                  placeholder="Ketik nama kurir..."
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    No. HP Kurir
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="08xx-xxxx"
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Plat Armada
                  </label>
                  <input
                    type="text"
                    value={editPlate}
                    onChange={(e) => setEditPlate(e.target.value)}
                    placeholder="B 1234 XYZ"
                    className="w-full h-9 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingManifest(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Simpan Data Kurir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
