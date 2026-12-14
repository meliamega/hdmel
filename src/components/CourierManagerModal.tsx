import React, { useState } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2, Truck, X } from 'lucide-react';
import { COURIER_OPTIONS, getCourierTheme } from '../types/packing';

interface CourierManagerModalProps {
  isOpen: boolean;
  couriers: string[];
  onSaveCouriers: (
    nextCouriers: string[],
    renameMap?: { from: string; to: string }
  ) => void;
  onClose: () => void;
}

export function CourierManagerModal({
  isOpen,
  couriers,
  onSaveCouriers,
  onClose,
}: CourierManagerModalProps) {
  const [newName, setNewName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulkMode, setShowBulkMode] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');

  if (!isOpen) return null;

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    const exists = couriers.some((c) => c.toLowerCase() === cleaned.toLowerCase());
    if (!exists) {
      onSaveCouriers([...couriers, cleaned]);
    }
    setNewName('');
  };

  const handleSaveEdit = (index: number) => {
    const oldName = couriers[index];
    const nextName = editDraft.trim();
    if (!nextName || nextName === oldName) {
      setEditingIndex(null);
      return;
    }
    const duplicate = couriers.some(
      (c, i) => i !== index && c.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      setEditingIndex(null);
      return;
    }
    const nextList = couriers.map((c, i) => (i === index ? nextName : c));
    onSaveCouriers(nextList, { from: oldName, to: nextName });
    setEditingIndex(null);
  };

  const handleDelete = (index: number) => {
    const nextList = couriers.filter((_, i) => i !== index);
    onSaveCouriers(nextList);
    if (editingIndex === index) setEditingIndex(null);
  };

  const handleClearAndRecreate = () => {
    onSaveCouriers([]);
    setEditingIndex(null);
    setShowBulkMode(true);
  };

  const handleApplyBulk = (replaceExisting: boolean) => {
    const items = bulkText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) return;

    const base = replaceExisting ? [] : [...couriers];
    const seen = new Set(base.map((c) => c.toLowerCase()));
    const merged = [...base];
    for (const item of items) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        merged.push(item);
      }
    }
    onSaveCouriers(merged);
    setBulkText('');
    setShowBulkMode(false);
  };

  const handleRestoreDefaults = () => {
    onSaveCouriers([...COURIER_OPTIONS]);
    setEditingIndex(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="courier-manager-title"
    >
      <div className="w-full max-w-xl border border-slate-200 bg-white rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Truck className="h-5 w-5 text-blue-700 shrink-0" />
            <div>
              <h2 id="courier-manager-title" className="text-base font-semibold text-slate-900">
                Kelola &amp; Buat Ulang Nama Kurir (Pemilik)
              </h2>
              <p className="text-xs text-slate-500">
                Ubah, hapus, kosongkan, atau buat daftar ekspedisi/kurir sesuai kebutuhan toko Anda.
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

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Quick Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClearAndRecreate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kosongkan Semua &amp; Buat Ulang
              </button>
              <button
                type="button"
                onClick={() => setShowBulkMode((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                {showBulkMode ? 'Tutup Input Massal' : 'Buat Banyak Sekaligus'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Bawaan
            </button>
          </div>

          {/* Bulk Add / Recreate Panel */}
          {showBulkMode && (
            <div className="border border-blue-200 bg-blue-50/40 rounded-md p-3.5 space-y-2.5">
              <label className="block text-xs font-medium text-slate-800">
                Ketik atau tempel daftar nama kurir baru (pisahkan dengan baris baru atau koma):
              </label>
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Contoh:\nShopee\nJ&T\nJNE\nKurir Toko'}
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyBulk(false)}
                  disabled={!bulkText.trim()}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
                >
                  Tambahkan ke Daftar
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyBulk(true)}
                  disabled={!bulkText.trim()}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-40"
                >
                  Ganti Semua dengan Daftar Ini
                </button>
              </div>
            </div>
          )}

          {/* Add Single Courier */}
          <form onSubmit={handleAddSingle} className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ketik nama kurir baru (contoh: Kurir Toko / SPX / J&T)..."
              className="flex-1 h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah
            </button>
          </form>

          {/* Editable List of All Couriers */}
          <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
            {couriers.length === 0 ? (
              <div className="p-6 text-center text-slate-500 space-y-1">
                <p className="font-medium text-slate-700">Daftar nama kurir masih kosong.</p>
                <p>Silakan ketik nama kurir di kolom di atas untuk membuat ulang daftar Anda.</p>
              </div>
            ) : (
              couriers.map((courier, idx) => {
                const theme = getCourierTheme(courier);
                const isEditing = editingIndex === idx;
                return (
                  <div
                    key={`${courier}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 hover:bg-slate-50"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          autoFocus
                          type="text"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEdit(idx);
                            } else if (e.key === 'Escape') {
                              setEditingIndex(null);
                            }
                          }}
                          className="flex-1 h-7 px-2 text-xs bg-white border border-blue-600 rounded outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(idx)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                        >
                          <Check className="h-3 w-3" />
                          Simpan
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] text-slate-400 w-5 tabular-nums">
                            {idx + 1}.
                          </span>
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 border ${theme.cellBg} ${theme.border}`}
                            aria-hidden="true"
                          />
                          <span className={`font-semibold truncate ${theme.text}`}>
                            {courier}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {theme.codePrefix}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingIndex(idx);
                              setEditDraft(courier);
                            }}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700"
                          >
                            <Pencil className="h-3 w-3" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(idx)}
                            className="inline-flex items-center gap-1 text-rose-700 hover:underline"
                          >
                            <Trash2 className="h-3 w-3" />
                            Hapus
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-xs text-slate-500">
            Total <strong className="text-slate-800 font-mono">{couriers.length}</strong> nama kurir aktif
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
