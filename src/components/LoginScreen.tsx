import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Lock, PackageCheck, ShieldCheck } from 'lucide-react';
import {
  AuthSessionResponse,
  AuthStatusResponse,
  evaluatePasswordStrength,
  loginWithPassword,
  setupInitialAdmin,
} from '../utils/authApi';

interface LoginScreenProps {
  status: AuthStatusResponse;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginScreen({ status, onAuthenticated }: LoginScreenProps) {
  const isSetup = status.needsSetup;

  const [username, setUsername] = useState(isSetup ? 'owner' : '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isSetup) {
      if (!username.trim()) {
        setErrorMsg('Username admin wajib diisi.');
        return;
      }
      if (!displayName.trim()) {
        setErrorMsg('Nama pemilik atau kepala gudang wajib diisi.');
        return;
      }
      if (!strength.isValid) {
        setErrorMsg('Password minimal 8 karakter dan harus mengombinasikan huruf serta angka atau tanda baca.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi password tidak cocok.');
        return;
      }
    } else if (!password) {
      setErrorMsg('Silakan masukkan password Anda.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = isSetup
        ? await setupInitialAdmin({
            username: username.trim(),
            displayName: displayName.trim(),
            password,
          })
        : await loginWithPassword({
            username: username.trim(),
            password,
          });
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center h-11 w-11 rounded-lg bg-slate-900 text-white mx-auto">
            <PackageCheck className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 font-display">
            PackSheet
          </h1>
          <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
            {isSetup
              ? 'Buat password admin pertama untuk melindungi data resi, manifest, dan serah terima kurir.'
              : 'Masuk dengan username dan password akun gudang Anda untuk membuka workspace.'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              {isSetup ? (
                <ShieldCheck className="h-4 w-4 text-blue-700" />
              ) : (
                <Lock className="h-4 w-4 text-slate-700" />
              )}
              <h2 className="text-sm font-semibold text-slate-900">
                {isSetup ? 'Aktivasi Password Admin Awal' : 'Login Stasiun Packing'}
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {isSetup ? 'Setup 1x' : 'Sesi Terenkripsi'}
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 mb-1">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                autoFocus={!isSetup}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={
                  !isSetup && status.hasEnvPasscode && !status.hasUsers
                    ? 'Opsional jika menggunakan Passcode Admin'
                    : 'contoh: owner atau petugas1'
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {isSetup && (
              <div>
                <label htmlFor="auth-display-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Pemilik / Kepala Gudang
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoFocus
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="contoh: Budi (Pemilik Gudang)"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSetup ? 'Minimal 8 karakter (huruf + angka/simbol)' : 'Masukkan password Anda...'}
                  className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isSetup && (
              <>
                {/* Live Password Strength Indicator */}
                <div className="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-medium">Keamanan Password</span>
                    <span
                      className={`font-semibold ${
                        strength.score >= 4
                          ? 'text-emerald-700'
                          : strength.score === 3
                            ? 'text-blue-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {strength.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((bar) => (
                      <div
                        key={bar}
                        className={`h-1.5 rounded-full transition-colors ${
                          strength.score >= bar
                            ? strength.score >= 4
                              ? 'bg-emerald-600'
                              : strength.score === 3
                                ? 'bg-blue-600'
                                : 'bg-amber-500'
                            : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <ul className="space-y-1 pt-0.5 text-[11px] text-slate-600">
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3 w-3 ${strength.minLength ? 'text-emerald-600' : 'text-slate-300'}`}
                      />
                      Minimal 8 karakter
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3 w-3 ${
                          strength.hasLetter && strength.hasDigitOrSymbol
                            ? 'text-emerald-600'
                            : 'text-slate-300'
                        }`}
                      />
                      Kombinasi huruf dan angka atau simbol
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3 w-3 ${
                          strength.hasMixedCaseAndSymbol ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                      />
                      Huruf besar + kecil + simbol (opsional, lebih kuat)
                    </li>
                  </ul>
                </div>

                <div>
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Konfirmasi Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang password..."
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isSubmitting
                ? 'Memproses...'
                : isSetup
                  ? 'Simpan Password & Masuk'
                  : 'Masuk ke Workspace'}
            </button>
          </form>

          {!isSetup && (
            <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
              Pemilik gudang dapat menambahkan akun staf packing serta mengubah password kapan saja di menu{' '}
              <strong className="text-slate-700">Pengaturan</strong>.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
