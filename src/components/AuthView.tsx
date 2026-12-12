import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Mail, RefreshCw, Warehouse } from 'lucide-react';
import { User, sendEmailVerification } from 'firebase/auth';
import {
  loginFarmUser,
  logoutFarmUser,
  registerFarmUser,
  sendFarmPasswordReset,
  signInWithGoogleAccount,
} from '../firebase';

interface AuthViewProps {
  pendingVerificationUser: User | null;
  needsFarmNameSetup: User | null;
  authError?: string | null;
  onRefreshVerification: () => Promise<void>;
  onCompleteFarmProfile: (user: User, farmName: string) => Promise<void>;
}

function mapFirebaseAuthError(err: unknown, fallback: string): { message: string; showConsoleGuide: boolean } {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : fallback;

  if (code === 'auth/operation-not-allowed') {
    return {
      message:
        'Metode masuk Email/Password belum diaktifkan di Firebase Console proyek Anda. Silakan langsung gunakan tombol "Masuk dengan Google (Pilih Akun Gmail)" di atas.',
      showConsoleGuide: true,
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      message:
        'Jendela login Google diblokir oleh browser Anda. Izinkan popup untuk situs ini lalu klik lagi tombol "Masuk dengan Google".',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message:
        'Jendela login Google ditutup sebelum selesai. Klik lagi tombol di atas dan pilih akun Gmail Anda (mis. andhikawepe30@gmail.com).',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message:
        'Domain aplikasi belum terdaftar di Firebase Authentication Authorized Domains. Tambahkan domain ini pada Firebase Console > Authentication > Settings.',
      showConsoleGuide: true,
    };
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return {
      message:
        'Akun Gmail ini terhubung dengan metode masuk berbeda. Silakan gunakan tombol "Masuk dengan Google" di atas.',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message:
        'Gmail ini sudah terdaftar. Pindah ke tab "Masuk Akun" atau langsung gunakan tombol "Masuk dengan Google".',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return {
      message:
        'Gmail atau password salah. Jika akun terdaftar via Google, gunakan tombol "Masuk dengan Google" di atas.',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/user-not-found') {
    return {
      message:
        'Akun Email/Password belum terdaftar. Gunakan tombol "Masuk dengan Google" atau daftar terlebih dahulu.',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      message: 'Format alamat Gmail tidak valid (contoh: andhikawepe30@gmail.com).',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message:
        'Terlalu banyak percobaan masuk. Tunggu beberapa menit atau masuk menggunakan tombol "Masuk dengan Google".',
      showConsoleGuide: false,
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      message: 'Koneksi internet bermasalah saat menghubungi server autentikasi.',
      showConsoleGuide: false,
    };
  }
  return { message: msg || fallback, showConsoleGuide: false };
}

export const AuthView: React.FC<AuthViewProps> = ({
  pendingVerificationUser,
  needsFarmNameSetup,
  authError,
  onRefreshVerification,
  onCompleteFarmProfile,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [farmName, setFarmName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showConsoleGuide, setShowConsoleGuide] = useState(false);
  const [setupFarmName, setSetupFarmName] = useState('');

  const missingGmailDotCom = /^[^@\s]+@gmail$/i.test(email.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setShowConsoleGuide(false);

    let trimmedEmail = email.trim();
    if (/^[^@\s]+@gmail$/i.test(trimmedEmail)) {
      trimmedEmail = `${trimmedEmail}.com`;
      setEmail(trimmedEmail);
    }

    const trimmedFarm = farmName.trim();

    if (!trimmedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setErrorMsg('Masukkan alamat Gmail yang lengkap, misalnya andhikawepe30@gmail.com.');
      return;
    }
    if (mode === 'register' && trimmedFarm.length < 2) {
      setErrorMsg('Nama peternakan minimal 2 karakter.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password minimal 6 karakter.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'register') {
        await registerFarmUser(trimmedEmail, password, trimmedFarm);
        setInfoMsg(
          `Akun ${trimmedEmail} berhasil didaftarkan. Tautan verifikasi telah dikirim ke Gmail Anda.`
        );
      } else {
        await loginFarmUser(trimmedEmail, password);
      }
    } catch (err: unknown) {
      const mapped = mapFirebaseAuthError(err, 'Gagal memproses autentikasi.');
      setShowConsoleGuide(mapped.showConsoleGuide);
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setShowConsoleGuide(false);
    setBusy(true);
    try {
      await signInWithGoogleAccount();
    } catch (err: unknown) {
      const mapped = mapFirebaseAuthError(err, 'Gagal masuk dengan akun Google.');
      setShowConsoleGuide(mapped.showConsoleGuide);
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    let trimmedEmail = email.trim();
    if (/^[^@\s]+@gmail$/i.test(trimmedEmail)) {
      trimmedEmail = `${trimmedEmail}.com`;
      setEmail(trimmedEmail);
    }
    if (!trimmedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setErrorMsg('Masukkan alamat Gmail Anda terlebih dahulu untuk reset password.');
      return;
    }
    setBusy(true);
    try {
      await sendFarmPasswordReset(trimmedEmail);
      setInfoMsg(`Tautan reset password telah dikirim ke ${trimmedEmail}.`);
    } catch (err: unknown) {
      const mapped = mapFirebaseAuthError(err, 'Gagal mengirim email reset password.');
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationUser) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await sendEmailVerification(pendingVerificationUser);
      setInfoMsg(`Email verifikasi ulang telah dikirim ke ${pendingVerificationUser.email}.`);
    } catch (err: unknown) {
      const mapped = mapFirebaseAuthError(err, 'Gagal mengirim ulang email verifikasi.');
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!needsFarmNameSetup) return;
    if (setupFarmName.trim().length < 2) {
      setErrorMsg('Nama peternakan minimal 2 karakter.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await onCompleteFarmProfile(needsFarmNameSetup, setupFarmName.trim());
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan profil peternakan.');
    } finally {
      setBusy(false);
    }
  };

  const activeError = errorMsg || authError;

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-4 md:p-8">
      <div className="max-w-5xl w-full bg-white border border-slate-200/90 shadow-sm rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-8">
              <span className="font-display text-xl font-bold tracking-tight text-slate-900">
                TernakKampung
              </span>
              <span className="text-xs text-slate-500">Buku Ternak Digital</span>
            </div>

            {pendingVerificationUser ? (
              <div className="space-y-5">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    Verifikasi Gmail Anda
                  </h1>
                  <p className="text-sm text-slate-600 mt-2">
                    Kami telah mengirim tautan verifikasi ke{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingVerificationUser.email}
                    </span>
                    . Buka Gmail Anda, klik tautan verifikasi, lalu tekan tombol di bawah.
                  </p>
                </div>

                {infoMsg && (
                  <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                    {infoMsg}
                  </div>
                )}
                {activeError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {activeError}
                  </div>
                )}

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onRefreshVerification}
                    className="w-full py-2.5 px-4 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Saya Sudah Verifikasi (Lanjutkan)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendVerification}
                    className="w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    Kirim Ulang Email Verifikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => logoutFarmUser()}
                    className="w-full py-2 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Ganti Akun / Keluar
                  </button>
                </div>
              </div>
            ) : needsFarmNameSetup ? (
              <form onSubmit={handleCompleteSetup} className="space-y-5">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    Lengkapi Nama Peternakan
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Masuk sebagai <span className="font-medium">{needsFarmNameSetup.email}</span>.
                    Semua data awal peternakan Anda dimulai dari nol (kosong).
                  </p>
                </div>

                {activeError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {activeError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="setup-farm-name"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Nama Peternakan
                  </label>
                  <input
                    id="setup-farm-name"
                    type="text"
                    required
                    value={setupFarmName}
                    onChange={(e) => setSetupFarmName(e.target.value)}
                    placeholder="Contoh: Berkah Kampung Farm"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 py-2.5 px-4 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-50"
                  >
                    Mulai Kelola Peternakan
                  </button>
                  <button
                    type="button"
                    onClick={() => logoutFarmUser()}
                    className="py-2.5 px-4 border border-slate-300 text-slate-700 text-sm rounded-lg hover:bg-slate-50"
                  >
                    Keluar
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
                  Masuk ke Peternakan Ayam Kampung
                </h1>
                <p className="text-sm text-slate-600 mt-2">
                  Gunakan akun Gmail Anda (misalnya <span className="font-medium text-slate-800">andhikawepe30@gmail.com</span>) untuk membuka data kandang, populasi, telur, pakan, dan keuangan.
                </p>

                {/* Primary Google Login (Account Chooser Enabled) */}
                <div className="mt-6 space-y-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleLogin}
                    className="w-full py-2.5 px-4 bg-white border-2 border-slate-900 rounded-lg hover:bg-slate-50 transition-colors flex items-center justify-center gap-3 text-sm font-semibold text-slate-900 disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>Masuk dengan Google (Pilih Akun Gmail)</span>
                  </button>
                  <p className="text-[11px] text-slate-500 text-center">
                    Disarankan: pilih langsung akun Gmail Anda dari daftar akun Google tanpa kata sandi.
                  </p>
                </div>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px bg-slate-200 flex-1" />
                  <span className="text-xs text-slate-400">atau via Email &amp; Password</span>
                  <div className="h-px bg-slate-200 flex-1" />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setShowConsoleGuide(false);
                    }}
                    className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Masuk Akun
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setShowConsoleGuide(false);
                    }}
                    className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Daftar Peternakan Baru
                  </button>
                </div>

                {infoMsg && (
                  <div className="mt-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                    {infoMsg}
                  </div>
                )}

                {activeError && (
                  <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                    <p>{activeError}</p>
                    {showConsoleGuide && (
                      <ol className="list-decimal list-inside space-y-1 text-slate-700 pt-1">
                        <li>Gunakan tombol <strong>Masuk dengan Google (Pilih Akun Gmail)</strong> di atas (aktif otomatis).</li>
                        <li>Atau buka Firebase Console &rarr; Authentication &rarr; Sign-in method, lalu aktifkan provider <strong>Email/Password</strong>.</li>
                      </ol>
                    )}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Alamat Gmail
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contoh: andhikawepe30@gmail.com"
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                    </div>
                    {missingGmailDotCom && (
                      <button
                        type="button"
                        onClick={() => setEmail(`${email.trim()}.com`)}
                        className="mt-1 text-[11px] text-teal-700 hover:underline font-medium"
                      >
                        Lengkapi menjadi {email.trim()}.com
                      </button>
                    )}
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-farm-name"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Nama Peternakan
                      </label>
                      <div className="relative">
                        <Warehouse className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          id="auth-farm-name"
                          type="text"
                          required
                          value={farmName}
                          onChange={(e) => setFarmName(e.target.value)}
                          placeholder="Contoh: Peternakan Makmur Desa"
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={handlePasswordReset}
                          className="text-[11px] text-slate-500 hover:text-teal-700"
                        >
                          Lupa password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-50"
                  >
                    {busy
                      ? 'Memproses...'
                      : mode === 'register'
                      ? 'Daftar & Buat Peternakan'
                      : 'Masuk dengan Email & Password'}
                  </button>
                </form>

                <div className="mt-4 text-center">
                  <a
                    href="/?autostart=1&preset=andhikawepe30"
                    className="text-xs text-slate-500 hover:text-teal-700 underline underline-offset-2"
                  >
                    Buka Pratinjau Data andhikawepe30@gmail.com (Tanpa Login)
                  </a>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-400 mt-8">
            Mendukung ekspor/impor Excel (.xls) dan laporan bulanan PDF ke folder Google Drive.
          </p>
        </div>

        <div className="lg:col-span-6 relative min-h-[300px] bg-slate-900">
          <img
            src="/src/assets/images/modern_kampung_farm_login_1797064544718.jpg"
            alt="Peternakan ayam kampung modern dengan kandang tertata dan ayam kampung di area hijau"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex flex-col justify-end p-8 text-white">
            <p className="text-xs font-medium text-teal-300">
              DOC · Pembesaran · Umbaran · Panen 100 Hari · Indukan
            </p>
            <h2 className="text-xl font-bold mt-1">
              Pantau Populasi, Penetasan, Pakan, dan HPP/BEP dalam Satu Tempat
            </h2>
            <p className="text-xs text-slate-200 mt-2 leading-relaxed">
              Sistem manajemen modern untuk peternakan ayam kampung: catat panen telur, mesin tetas
              100 butir, standar pakan per usia, stok gudang otomatis, hingga modal &amp; penjualan.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
