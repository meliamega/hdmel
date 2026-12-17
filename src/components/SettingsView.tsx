import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { AppSettings, COURIER_OPTIONS, getCourierTheme } from '../types/packing';
import { playErrorBeep, playSuccessBeep } from '../utils/audio';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  AuthRole,
  AuthSessionResponse,
  AuthUser,
  changeOwnPassword,
  createStaffUser,
  deleteStaffUser,
  evaluatePasswordStrength,
  fetchUsers,
} from '../utils/authApi';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  couriers: string[];
  authToken: string | null;
  currentUser: AuthUser | null;
  firebaseUser: User | null;
  isSyncingCloud: boolean;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onSyncCloudNow: () => Promise<void>;
  onSessionUpdated: (session: AuthSessionResponse) => void;
  onLogout: () => void;
  onSaveCouriers: (nextCouriers: string[], renameMap?: { from: string; to: string }) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSampleData: () => void;
  onDownloadBackup: () => void;
}

export function SettingsView({
  settings,
  couriers,
  authToken,
  currentUser,
  firebaseUser,
  isSyncingCloud,
  onConnectGoogle,
  onDisconnectGoogle,
  onSyncCloudNow,
  onSessionUpdated,
  onLogout,
  onSaveCouriers,
  onUpdateSettings,
  onResetSampleData,
  onDownloadBackup,
}: SettingsViewProps) {
  const isOnline = useOnlineStatus();
  const [newCourierName, setNewCourierName] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [cloudActionBusy, setCloudActionBusy] = useState(false);
  const [cloudFeedback, setCloudFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSavingPwd, setIsSavingPwd] = useState(false);

  // Staff Accounts State (Owner only)
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [staffUsername, setStaffUsername] = useState('');
  const [staffDisplayName, setStaffDisplayName] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<AuthRole>('staff');
  const [showStaffPwd, setShowStaffPwd] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  const newPwdStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const staffPwdStrength = useMemo(() => evaluatePasswordStrength(staffPassword), [staffPassword]);

  useEffect(() => {
    if (!authToken || currentUser?.role !== 'owner') return;
    let cancelled = false;
    fetchUsers(authToken)
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch(() => {
        if (!cancelled) setUsersError('Gagal memuat daftar akun pengguna.');
      });
    return () => {
      cancelled = true;
    };
  }, [authToken, currentUser?.role]);

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setPwdFeedback(null);
    if (!currentPassword) {
      setPwdFeedback({ type: 'err', text: 'Masukkan password saat ini.' });
      return;
    }
    if (!newPwdStrength.isValid) {
      setPwdFeedback({
        type: 'err',
        text: 'Password baru minimal 8 karakter dengan kombinasi huruf dan angka/simbol.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdFeedback({ type: 'err', text: 'Konfirmasi password baru tidak cocok.' });
      return;
    }

    setIsSavingPwd(true);
    try {
      const updated = await changeOwnPassword(authToken, {
        currentPassword,
        newPassword,
      });
      onSessionUpdated(updated);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwdFeedback({ type: 'ok', text: 'Password berhasil diperbarui.' });
    } catch (err) {
      setPwdFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah password.',
      });
    } finally {
      setIsSavingPwd(false);
    }
  };

  const handleAddStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setUsersError(null);
    if (!staffUsername.trim() || !staffDisplayName.trim()) {
      setUsersError('Username dan nama lengkap petugas wajib diisi.');
      return;
    }
    if (!staffPwdStrength.isValid) {
      setUsersError(
        'Password akun baru minimal 8 karakter dengan kombinasi huruf dan angka atau simbol.'
      );
      return;
    }

    setIsCreatingUser(true);
    try {
      const created = await createStaffUser(authToken, {
        username: staffUsername.trim(),
        displayName: staffDisplayName.trim(),
        password: staffPassword,
        role: staffRole,
      });
      setUsers((prev) => [...prev, created]);
      setStaffUsername('');
      setStaffDisplayName('');
      setStaffPassword('');
      setStaffRole('staff');
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Gagal membuat akun baru.');
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!authToken) return;
    setUsersError(null);
    try {
      await deleteStaffUser(authToken, userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    }
  };

  const handleCloudConnect = async () => {
    setCloudFeedback(null);
    setCloudActionBusy(true);
    try {
      await onConnectGoogle();
      setCloudFeedback({ type: 'ok', text: 'Akun Google terhubung ke Firebase Firestore.' });
    } catch (err) {
      setCloudFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan akun Google.',
      });
    } finally {
      setCloudActionBusy(false);
    }
  };

  const handleCloudDisconnect = async () => {
    setCloudFeedback(null);
    setCloudActionBusy(true);
    try {
      await onDisconnectGoogle();
      setCloudFeedback({ type: 'ok', text: 'Sinkronisasi akun Google diputus.' });
    } catch (err) {
      setCloudFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memutuskan akun Google.',
      });
    } finally {
      setCloudActionBusy(false);
    }
  };

  const handleCloudSync = async () => {
    setCloudFeedback(null);
    setCloudActionBusy(true);
    try {
      await onSyncCloudNow();
      setCloudFeedback({ type: 'ok', text: 'Data pesanan, manifest, dan pengaturan berhasil disinkronkan ke cloud.' });
    } catch (err) {
      setCloudFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan ke Firebase.',
      });
    } finally {
      setCloudActionBusy(false);
    }
  };

  const handleAddCourier = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCourierName.trim();
    if (!cleaned) return;
    const exists = couriers.some((c) => c.toLowerCase() === cleaned.toLowerCase());
    if (!exists) {
      onSaveCouriers([...couriers, cleaned]);
    }
    setNewCourierName('');
  };

  const handleSaveEditCourier = (index: number) => {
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
    onSaveCouriers(
      couriers.map((c, i) => (i === index ? nextName : c)),
      { from: oldName, to: nextName }
    );
    setEditingIndex(null);
  };

  const handleRemoveCourier = (index: number) => {
    onSaveCouriers(couriers.filter((_, i) => i !== index));
    if (editingIndex === index) setEditingIndex(null);
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Pengaturan Akun, Stasiun Packing &amp; Scanner
          </h2>
          <p className="text-xs text-slate-500">
            Kelola password akses gudang, akun petugas, identitas toko, daftar ekspedisi, dan cadangan data.
          </p>
        </div>
        {!isOnline && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
            <WifiOff className="h-3.5 w-3.5" />
            Mode Offline Aktif
          </span>
        )}
      </div>

      {/* Cloud Database Sync (Firebase Firestore) */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Database Cloud Firebase Firestore
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {firebaseUser ? (
                <>
                  Tersambung dengan akun Google{' '}
                  <strong className="text-slate-900">{firebaseUser.email}</strong>. Data pesanan,
                  manifest, dan daftar kurir tersimpan otomatis lintas perangkat.
                </>
              ) : (
                'Hubungkan akun Google untuk menyimpan dan menyinkronkan data resi, manifest, dan kurir secara otomatis di Firebase Firestore.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCloudSync()}
                  disabled={cloudActionBusy || isSyncingCloud}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                  {isSyncingCloud ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCloudDisconnect()}
                  disabled={cloudActionBusy}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {currentUser ? 'Putuskan Google' : 'Keluar Akun'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleCloudConnect()}
                disabled={cloudActionBusy}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Cloud className="h-3.5 w-3.5" />
                {cloudActionBusy ? 'Menghubungkan...' : 'Hubungkan Akun Google'}
              </button>
            )}
          </div>
        </div>

        {cloudFeedback && (
          <div
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
              cloudFeedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {cloudFeedback.type === 'ok' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{cloudFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Account Security & Multi-User Access (Local Station Session) */}
      {currentUser && authToken && (
        <div className="border border-slate-200 bg-white rounded-lg divide-y divide-slate-200">
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">Sesi Login &amp; Keamanan Akun</h3>
              </div>
              <p className="text-xs text-slate-600">
                Masuk sebagai <strong className="text-slate-900">{currentUser.displayName}</strong>{' '}
                <span className="font-mono text-slate-500">(@{currentUser.username})</span> ·{' '}
                <span className="font-medium text-blue-800">
                  {currentUser.role === 'owner' ? 'Pemilik Gudang' : 'Petugas Packing'}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar &amp; Kunci Aplikasi
            </button>
          </div>

          {/* Change Own Password */}
          {currentUser.id !== 'env-owner' && (
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-slate-500" />
                  <h4 className="text-xs font-semibold text-slate-900">Ubah Password Akun Ini</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPwdFields((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  {showPwdFields ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showPwdFields ? 'Sembunyikan' : 'Tampilkan'}
                </button>
              </div>

              {pwdFeedback && (
                <div
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                    pwdFeedback.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {pwdFeedback.type === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{pwdFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleChangePasswordSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Password saat ini"
                  autoComplete="current-password"
                  className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Password baru (min 8 kar)"
                  autoComplete="new-password"
                  className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="flex gap-2">
                  <input
                    type={showPwdFields ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Ulangi password baru"
                    autoComplete="new-password"
                    className="flex-1 min-w-0 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={isSavingPwd}
                    className="h-9 px-3.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isSavingPwd ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
              {newPassword.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Kekuatan password baru:{' '}
                  <strong
                    className={
                      newPwdStrength.isValid ? 'text-emerald-700' : 'text-amber-700'
                    }
                  >
                    {newPwdStrength.label}
                  </strong>{' '}
                  (minimal 8 karakter + huruf &amp; angka/simbol).
                </p>
              )}
            </div>
          )}

          {/* Staff Account Management (Owner Only) */}
          {currentUser.role === 'owner' && (
            <div className="p-5 space-y-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-500" />
                  <h4 className="text-xs font-semibold text-slate-900">
                    Akun Petugas Gudang (Multi-Pengguna)
                  </h4>
                </div>
                <p className="text-xs text-slate-500">
                  Tambahkan akun staf packing atau admin gudang tambahan dengan password masing-masing.
                </p>
              </div>

              {usersError && (
                <div className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{usersError}</span>
                </div>
              )}

              <form onSubmit={handleAddStaffUser} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value)}
                  placeholder="Username (cth: packing1)"
                  className="sm:col-span-3 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  value={staffDisplayName}
                  onChange={(e) => setStaffDisplayName(e.target.value)}
                  placeholder="Nama lengkap petugas"
                  className="sm:col-span-3 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="sm:col-span-3 relative">
                  <input
                    type={showStaffPwd ? 'text' : 'password'}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Password (min 8 kar)"
                    className="w-full h-9 pl-3 pr-8 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPwd((p) => !p)}
                    aria-label="Lihat password"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showStaffPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as AuthRole)}
                  className="sm:col-span-1 h-9 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="staff">Staf</option>
                  <option value="owner">Owner</option>
                </select>
                <button
                  type="submit"
                  disabled={isCreatingUser}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </form>

              {users.length > 0 && (
                <div className="border border-slate-200 rounded-md divide-y divide-slate-100 text-xs">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-900 truncate">{u.displayName}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-500">@{u.username}</span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={
                            u.role === 'owner'
                              ? 'font-medium text-blue-700'
                              : 'text-slate-600'
                          }
                        >
                          {u.role === 'owner' ? 'Pemilik' : 'Petugas'}
                        </span>
                      </div>
                      {u.id !== currentUser.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          className="inline-flex items-center gap-1 text-rose-700 hover:underline shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Akun aktif</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* App Install / Download Card */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900">
            Unduh &amp; Instal Aplikasi ke Laptop / HP
          </h3>
          <p className="text-xs text-slate-500 max-w-lg leading-relaxed">
            Pasang PackSheet sebagai aplikasi mandiri (PWA) agar dapat dibuka langsung dari Desktop/Home Screen dan tetap berjalan saat koneksi internet terputus.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Warehouse & Scanner Preferences */}
      <div className="border border-slate-200 bg-white rounded-lg divide-y divide-slate-200">
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Gudang / Toko
            </label>
            <input
              type="text"
              value={settings.warehouseName}
              onChange={(e) => onUpdateSettings({ warehouseName: e.target.value })}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Petugas Packing Default
            </label>
            <input
              type="text"
              value={settings.defaultPackerName}
              onChange={(e) => onUpdateSettings({ defaultPackerName: e.target.value })}
              placeholder="Kosong (diisi setelah scan & tanda tangan)"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-900">Suara Beep &amp; Panduan Suara Scanner</p>
              <p className="text-xs text-slate-500">
                Putar nada konfirmasi keras dan ucapkan &ldquo;Berhasil&rdquo; saat scan masuk, serta ucapkan &ldquo;Coba lagi&rdquo; bila terjadi kesalahan scan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => playSuccessBeep(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Tes Berhasil
              </button>
              <button
                type="button"
                onClick={() => playErrorBeep(true)}
                className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 whitespace-nowrap"
              >
                Tes Error
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  settings.soundEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                {settings.soundEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    Aktif
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5" />
                    Nonaktif
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Deteksi Otomatis Ekspedisi dari Nomor Resi
              </p>
              <p className="text-xs text-slate-500">
                Mengenali lengkap awalan resi J&amp;T Cargo (866, 8..., 570711, 200), J&amp;T Express (JY25, JP, 888...), SPX (SPXID), Lazada (LXAD), SiCepat (006), Anteraja (1000), JNE, Ninja, TIKI, Lion Parcel, Wahana, Pos Indonesia, dan ID Express.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoDetectCourier}
              onChange={(e) => onUpdateSettings({ autoDetectCourier: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Auto-Fokus Kolom Input Scan Barcode
              </p>
              <p className="text-xs text-slate-500">
                Siap menerima tembakan barcode scanner USB/Bluetooth langsung tanpa klik ulang.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoFocusScanner}
              onChange={(e) => onUpdateSettings({ autoFocusScanner: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0"
            />
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <p className="text-sm font-medium text-slate-900">Cadangan Data &amp; Reset Contoh</p>
            <p className="text-xs text-slate-500">
              Unduh seluruh database pesanan dan manifest (.json) atau muat ulang data contoh.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh Backup (.json)
            </button>
            <button
              type="button"
              onClick={onResetSampleData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Muat Data Contoh
            </button>
          </div>
        </div>
      </div>

      {/* Owner-Managed Courier List (Zero-Pill Clean Rows) */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Nama Kurir &amp; Ekspedisi
            </h3>
            <p className="text-xs text-slate-500">
              Ubah, hapus, kosongkan, atau buat ulang daftar nama kurir yang tampil pada Packing Grid dan Manifest.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSaveCouriers([])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Kosongkan
            </button>
            <button
              type="button"
              onClick={() => onSaveCouriers([...COURIER_OPTIONS])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Bawaan
            </button>
          </div>
        </div>

        <form onSubmit={handleAddCourier} className="flex items-center gap-2">
          <input
            type="text"
            value={newCourierName}
            onChange={(e) => setNewCourierName(e.target.value)}
            placeholder="Ketik nama kurir / ekspedisi baru..."
            className="flex-1 h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Kurir
          </button>
        </form>

        <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
          {couriers.length === 0 ? (
            <div className="p-6 text-center text-slate-500">
              Daftar nama kurir kosong. Ketik nama kurir di atas untuk membuat ulang daftar Anda.
            </div>
          ) : (
            couriers.map((c, idx) => {
              const theme = getCourierTheme(c);
              const isEditing = editingIndex === idx;
              return (
                <div
                  key={`${c}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50/70"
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
                            handleSaveEditCourier(idx);
                          } else if (e.key === 'Escape') {
                            setEditingIndex(null);
                          }
                        }}
                        className="flex-1 h-7 px-2 text-xs bg-white border border-blue-600 rounded outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEditCourier(idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                      >
                        <Check className="h-3 w-3" />
                        Simpan
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 border ${theme.cellBg} ${theme.border}`}
                          aria-hidden="true"
                        />
                        <span className={`font-semibold truncate ${theme.text}`}>{c}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {theme.codePrefix}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIndex(idx);
                            setEditDraft(c);
                          }}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveCourier(idx)}
                          className="inline-flex items-center gap-1 text-rose-700 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {/* Brief Workflow Reference */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-2 text-xs text-slate-600 leading-relaxed">
        <h3 className="text-sm font-semibold text-slate-900">Panduan Singkat Alur Kerja</h3>
        <p>
          1. <strong className="text-slate-800">Tahap Packing:</strong> Scan barcode resi pada tab{' '}
          <strong className="text-slate-800">Packing Grid</strong> atau tempel daftar pesanan dari Excel (<kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono">Ctrl+V</kbd>).
        </p>
        <p>
          2. <strong className="text-slate-800">Serah Terima ke Kurir:</strong> Klik{' '}
          <strong className="text-slate-800">Serah Terima</strong> untuk membuat Manifest per ekspedisi.
        </p>
        <p>
          3. <strong className="text-slate-800">Scan &amp; Tanda Tangan:</strong> Pada tab{' '}
          <strong className="text-slate-800">Scan Kurir</strong>, verifikasi paket, ambil foto wajah kurir, dan lengkapi tanda tangan penyerahan.
        </p>
      </div>
    </div>
  );
}
