import React, { useMemo, useState } from 'react';
import { AlertTriangle, PackageCheck, Search, X } from 'lucide-react';
import {
  CourierCode,
  MANIFEST_GROUP_JNE,
  MANIFEST_GROUP_SHOPEE,
  PackedOrder,
  getCourierTheme,
  getOrderPaymentType,
  isCourierCompatible,
} from '../types/packing';

interface CreateManifestModalProps {
  isOpen: boolean;
  packedOrders: PackedOrder[];
  couriers: string[];
  initialSelectedIds: string[];
  initialCourierFilter?: string;
  defaultPackerName: string;
  onClose: () => void;
  onConfirm: (payload: {
    orderIds: string[];
    courierService: CourierCode | 'Semua Ekspedisi';
    courierPersonName: string;
    courierPhone: string;
    vehiclePlate: string;
    packerName: string;
    autoVerify?: boolean;
  }) => void;
}

export function CreateManifestModal({
  isOpen,
  packedOrders,
  couriers,
  initialSelectedIds,
  initialCourierFilter,
  defaultPackerName,
  onClose,
  onConfirm,
}: CreateManifestModalProps) {
  const courierChoices = couriers;
  const [courierService, setCourierService] = useState<CourierCode | 'Semua Ekspedisi'>(() => {
    if (initialCourierFilter) return initialCourierFilter;
    const selected = packedOrders.filter((o) => initialSelectedIds.includes(o.id));
    if (selected.length > 0) {
      const groups = new Set(selected.map((o) => getCourierTheme(o.courier).group));
      if (groups.size === 1) {
        const onlyGroup = Array.from(groups)[0];
        if (onlyGroup === 'Shopee') return MANIFEST_GROUP_SHOPEE;
        if (onlyGroup === 'JNE') return MANIFEST_GROUP_JNE;
        return selected[0].courier;
      }
    }
    return 'Semua Ekspedisi';
  });
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(() => {
    if (initialCourierFilter) {
      return new Set(
        packedOrders
          .filter((o) => isCourierCompatible(initialCourierFilter, o.courier))
          .map((o) => o.id)
      );
    }
    if (initialSelectedIds.length > 0) return new Set(initialSelectedIds);
    return new Set(packedOrders.map((o) => o.id));
  });
  const [courierPersonName, setCourierPersonName] = useState('');
  const [courierPhone, setCourierPhone] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [packerName, setPackerName] = useState(defaultPackerName === 'Admin Gudang' ? '' : defaultPackerName);
  const [autoVerify, setAutoVerify] = useState(true);
  const [orderSearch, setOrderSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const visibleOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return packedOrders.filter((o) => {
      if (!isCourierCompatible(courierService, o.courier)) return false;
      if (!q) return true;
      return (
        o.trackingNumber.toLowerCase().includes(q) ||
        o.recipientName.toLowerCase().includes(q) ||
        o.orderRef.toLowerCase().includes(q) ||
        o.itemSummary.toLowerCase().includes(q)
      );
    });
  }, [packedOrders, courierService, orderSearch]);

  const activeCount = useMemo(
    () => visibleOrders.filter((o) => selectedOrderIds.has(o.id)).length,
    [visibleOrders, selectedOrderIds]
  );

  const hasMixedGroups = useMemo(() => {
    const selectedVisible = visibleOrders.filter((o) => selectedOrderIds.has(o.id));
    const groups = new Set(selectedVisible.map((o) => getCourierTheme(o.courier).group));
    return groups.size > 1;
  }, [visibleOrders, selectedOrderIds]);

  if (!isOpen) return null;

  const handleCourierFilterChange = (val: CourierCode | 'Semua Ekspedisi') => {
    setCourierService(val);
    const matching = packedOrders.filter((o) => isCourierCompatible(val, o.courier));
    setSelectedOrderIds(new Set(matching.map((o) => o.id)));
  };

  const toggleId = (id: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenIds = visibleOrders
      .filter((o) => selectedOrderIds.has(o.id))
      .map((o) => o.id);

    if (chosenIds.length === 0) {
      setFormError('Pilih minimal 1 pesanan yang sudah di-packing untuk diserahkan ke kurir.');
      return;
    }

    onConfirm({
      orderIds: chosenIds,
      courierService,
      courierPersonName: courierPersonName.trim(),
      courierPhone: courierPhone.trim(),
      vehiclePlate: vehiclePlate.trim().toUpperCase(),
      packerName: packerName.trim(),
      autoVerify,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-manifest-title"
    >
      <div className="w-full max-w-2xl border border-slate-200 bg-white rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <PackageCheck className="h-5 w-5 text-blue-700 shrink-0" />
            <div>
              <h2 id="create-manifest-title" className="text-base font-semibold text-slate-900">
                Buat Manifest Serah Terima Kurir
              </h2>
              <p className="text-xs text-slate-500">
                Kelompokkan paket yang sudah di-packing agar siap di-scan oleh kurir penjemput.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col overflow-hidden">
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ekspedisi Tujuan
                </label>
                <select
                  value={courierService}
                  onChange={(e) =>
                    handleCourierFilterChange(e.target.value as CourierCode | 'Semua Ekspedisi')
                  }
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Semua Ekspedisi">Semua Ekspedisi (Campuran)</option>
                  {courierChoices.some((c) => getCourierTheme(c).group === 'Shopee') && (
                    <option value={MANIFEST_GROUP_SHOPEE}>{MANIFEST_GROUP_SHOPEE}</option>
                  )}
                  {courierChoices.some((c) => getCourierTheme(c).group === 'JNE') && (
                    <option value={MANIFEST_GROUP_JNE}>{MANIFEST_GROUP_JNE}</option>
                  )}
                  {courierChoices.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Kurir Penjemput (Opsional)
                </label>
                <input
                  type="text"
                  value={courierPersonName}
                  onChange={(e) => setCourierPersonName(e.target.value)}
                  placeholder="Kosongkan jika diisi nanti"
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  No. HP Kurir (Opsional)
                </label>
                <input
                  type="text"
                  value={courierPhone}
                  onChange={(e) => setCourierPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Plat Kendaraan / Armada (Opsional)
                </label>
                <input
                  type="text"
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  placeholder="Contoh: B 9182 UYT"
                  className="w-full h-9 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Petugas Gudang / Yang Menyerahkan (Opsional — bisa diisi setelah scan &amp; TTD)
                </label>
                <input
                  type="text"
                  value={packerName}
                  onChange={(e) => setPackerName(e.target.value)}
                  placeholder="Kosongkan untuk diisi setelah selesai scan & tanda tangan"
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Daftar Paket Sudah Packing ({activeCount} dipilih dari {visibleOrders.length})
                </span>
                {visibleOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allInViewSelected = visibleOrders.every((o) =>
                        selectedOrderIds.has(o.id)
                      );
                      if (allInViewSelected) {
                        setSelectedOrderIds(new Set());
                      } else {
                        setSelectedOrderIds(new Set(visibleOrders.map((o) => o.id)));
                      }
                    }}
                    className="text-blue-700 hover:underline font-medium"
                  >
                    {visibleOrders.every((o) => selectedOrderIds.has(o.id))
                      ? 'Batalkan Semua'
                      : 'Pilih Semua'}
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Cari no. resi, pesanan, atau nama penerima..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="border border-slate-200 rounded-md max-h-52 overflow-y-auto divide-y divide-slate-200">
                {visibleOrders.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Tidak ada paket berstatus &quot;Sudah Packing&quot; untuk ekspedisi ini.
                  </div>
                ) : (
                  visibleOrders.map((order) => (
                    <label
                      key={order.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.has(order.id)}
                          onChange={() => toggleId(order.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span className="font-mono font-medium text-slate-900 shrink-0">
                          {order.trackingNumber}
                        </span>
                        {(() => {
                          const theme = getCourierTheme(order.courier);
                          return (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 ${theme.cellBg} ${theme.text}`}
                            >
                              {order.courier} <span className="font-mono opacity-75">· {theme.codePrefix}</span>
                            </span>
                          );
                        })()}
                        <span className="text-slate-700 truncate">{order.recipientName}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            getOrderPaymentType(order) === 'cod' ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          {getOrderPaymentType(order) === 'cod' ? 'COD' : 'Non-COD'}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {order.weightGrams} gr
                        </span>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </div>

            {hasMixedGroups && (
              <div className="flex items-start gap-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Paket yang dipilih berasal dari ekspedisi berbeda. Disarankan membuat manifest terpisah per ekspedisi (misal JNE sendiri dan Shopee sendiri) agar tidak tertukar saat scan kurir.
                </span>
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200 rounded-md px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoVerify}
                onChange={(e) => setAutoVerify(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>
                <strong className="text-emerald-900">Otomatis verifikasi paket yang diserahkan ke kurir</strong>
                <span className="block text-[11px] text-emerald-700 mt-0.5">
                  Semua paket terpilih langsung ditandai Terverifikasi &amp; Diserahkan ke Kurir.
                </span>
              </span>
            </label>

            {formError && (
              <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                {formError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
            >
              Buat Manifest &amp; Buka Scan Kurir
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
