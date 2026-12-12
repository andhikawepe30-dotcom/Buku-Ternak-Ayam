import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { LogOut } from 'lucide-react';
import {
  db,
  handleFirestoreError,
  logoutFarmUser,
  OperationType,
  subscribeAuth,
} from './firebase';
import { FarmProfile, PriceReference } from './types/farm';
import {
  calculateFeedForecasts,
  calculateFinanceSummary,
  extractReadableError,
  getTodayISO,
} from './utils/farmCalculations';
import { downloadExcelTemplateXls } from './utils/excelService';
import {
  ANDHIKA_DEFAULT_FARM_NAME,
  ANDHIKA_PRESET_EMAIL,
  buildAndhikaSeedData,
  isAndhikaPresetEmail,
} from './data/andhikaPresetSeed';
import { useFarmData } from './hooks/useFarmData';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthView } from './components/AuthView';
import { FeedStockBanner } from './components/FeedStockBanner';
import { OverviewSection } from './components/OverviewSection';
import { CoopsAndFlocksSection } from './components/CoopsAndFlocksSection';
import { EggsAndIncubatorSection } from './components/EggsAndIncubatorSection';
import { FeedingAndWarehouseSection } from './components/FeedingAndWarehouseSection';
import { FinanceSalesReportsSection } from './components/FinanceSalesReportsSection';

type MainTab = 'ringkasan' | 'kandang' | 'telur' | 'pakan' | 'keuangan_laporan';
type FinanceSubTab = 'keuangan' | 'laporan';

function isUserVerified(u: User | null): boolean {
  if (!u) return false;
  return u.emailVerified || u.providerData.some((p) => p.providerId === 'google.com');
}

function FarmWorkspace() {
  const { isSandbox, isAndhikaSandboxPreset } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { isSandbox: false, isAndhikaSandboxPreset: false };
    }
    const params = new URLSearchParams(window.location.search);
    const sandbox = params.get('autostart') === '1';
    const preset = params.get('preset') === 'andhikawepe30';
    return { isSandbox: sandbox, isAndhikaSandboxPreset: sandbox && preset };
  }, []);

  const sandboxSeed = useMemo(
    () => (isAndhikaSandboxPreset ? buildAndhikaSeedData('sandbox_user') : null),
    [isAndhikaSandboxPreset]
  );

  const [authReady, setAuthReady] = useState(isSandbox);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [farmProfile, setFarmProfile] = useState<FarmProfile | null>(
    isSandbox
      ? {
          ownerId: 'sandbox_user',
          email: isAndhikaSandboxPreset ? ANDHIKA_PRESET_EMAIL : 'peternak@contoh.desa',
          farmName: isAndhikaSandboxPreset
            ? ANDHIKA_DEFAULT_FARM_NAME
            : 'Peternakan Ayam Kampung (Pratinjau)',
        }
      : null
  );
  const [needsFarmSetup, setNeedsFarmSetup] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>('ringkasan');
  const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>('keuangan');
  const [draftPriceRefs, setDraftPriceRefs] = useState<PriceReference[] | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadOrCreateProfile = useCallback(async (user: User) => {
    const profilePath = `farms/${user.uid}`;
    setProfileError(null);
    const safeEmail = (
      user.email && user.email.trim().length >= 3 ? user.email.trim() : 'peternak@farm.local'
    ).slice(0, 200);
    try {
      const snap = await getDoc(doc(db, profilePath));
      if (snap.exists()) {
        const data = snap.data() as Partial<FarmProfile>;
        setFarmProfile({
          ownerId: data.ownerId || user.uid,
          email: data.email || safeEmail,
          farmName:
            data.farmName && data.farmName.trim().length >= 2
              ? data.farmName.trim()
              : isAndhikaPresetEmail(safeEmail)
                ? ANDHIKA_DEFAULT_FARM_NAME
                : 'Peternakan Ayam Kampung',
        });
        setNeedsFarmSetup(null);
      } else if (
        isAndhikaPresetEmail(safeEmail) ||
        (user.displayName && user.displayName.trim().length >= 2)
      ) {
        const defaultName = isAndhikaPresetEmail(safeEmail)
          ? user.displayName?.trim() || ANDHIKA_DEFAULT_FARM_NAME
          : user.displayName!.trim().slice(0, 120);
        const created: FarmProfile = {
          ownerId: user.uid,
          email: safeEmail,
          farmName: defaultName.slice(0, 120),
        };
        await setDoc(doc(db, profilePath), {
          ...created,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFarmProfile(created);
        setNeedsFarmSetup(null);
      } else {
        setNeedsFarmSetup(user);
      }
    } catch (e) {
      console.error('Failed loading/creating profile:', e);
      setProfileError(
        extractReadableError(
          e,
          'Gagal memuat profil peternakan dari database. Periksa koneksi internet Anda.'
        )
      );
    }
  }, []);

  useEffect(() => {
    if (isSandbox) return;
    const unsub = subscribeAuth(async (user) => {
      try {
        setAuthUser(user);
        if (isUserVerified(user) && user) {
          await loadOrCreateProfile(user);
        } else {
          setFarmProfile(null);
          setNeedsFarmSetup(null);
          if (!user) {
            setProfileError(null);
          }
        }
      } catch (err) {
        setProfileError(
          extractReadableError(err, 'Gagal memverifikasi sesi akun peternakan.')
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [isSandbox, loadOrCreateProfile]);

  const handleRefreshVerification = async () => {
    if (!authUser) return;
    setProfileError(null);
    try {
      await authUser.reload();
      await authUser.getIdToken(true);
      if (isUserVerified(authUser)) {
        await loadOrCreateProfile(authUser);
      } else {
        setProfileError(
          'Email belum terverifikasi. Buka inbox atau folder spam Gmail Anda, klik tautan verifikasi, lalu tekan tombol ini lagi.'
        );
      }
    } catch (err) {
      setProfileError(
        extractReadableError(err, 'Gagal menyegarkan status verifikasi akun.')
      );
    }
  };

  const handleCompleteFarmProfile = async (user: User, farmName: string) => {
    const profilePath = `farms/${user.uid}`;
    const safeEmail = (
      user.email && user.email.trim().length >= 3 ? user.email.trim() : 'peternak@farm.local'
    ).slice(0, 200);
    const created: FarmProfile = {
      ownerId: user.uid,
      email: safeEmail,
      farmName: farmName.trim().slice(0, 120),
    };
    try {
      await setDoc(doc(db, profilePath), {
        ...created,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFarmProfile(created);
      setNeedsFarmSetup(null);
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, profilePath);
    }
  };

  const activeUid = !isSandbox && isUserVerified(authUser) && farmProfile ? authUser!.uid : null;
  const activeEmail = !isSandbox ? authUser?.email ?? farmProfile?.email ?? null : null;
  const farmData = useFarmData(activeUid, activeEmail, isSandbox, sandboxSeed);

  const feedForecasts = useMemo(
    () =>
      calculateFeedForecasts(
        farmData.feedStocks,
        farmData.feedingLogs,
        farmData.coops,
        farmData.flocks,
        getTodayISO()
      ),
    [farmData.feedStocks, farmData.feedingLogs, farmData.coops, farmData.flocks]
  );

  const financeSummary = useMemo(
    () => calculateFinanceSummary(farmData.finances),
    [farmData.finances]
  );

  const handleNavigate = (
    target: 'kandang' | 'telur' | 'pakan' | 'keuangan' | 'laporan'
  ) => {
    if (target === 'keuangan') {
      setActiveTab('keuangan_laporan');
      setFinanceSubTab('keuangan');
    } else if (target === 'laporan') {
      setActiveTab('keuangan_laporan');
      setFinanceSubTab('laporan');
    } else {
      setActiveTab(target);
    }
  };

  const handleLogout = async () => {
    setLogoutError(null);
    setLoggingOut(true);
    try {
      await farmData.flushBeforeLogout(farmProfile, draftPriceRefs);
      setDraftPriceRefs(null);
      await logoutFarmUser();
    } catch (err) {
      setLogoutError(
        extractReadableError(
          err,
          'Gagal menyimpan riwayat terbaru ke database sebelum keluar. Periksa koneksi internet Anda.'
        )
      );
    } finally {
      setLoggingOut(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Memuat data peternakan...</div>
      </div>
    );
  }

  if (!isSandbox && (!authUser || !isUserVerified(authUser) || !farmProfile)) {
    if (authUser && isUserVerified(authUser) && !farmProfile && !needsFarmSetup && profileError) {
      return (
        <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 shadow-xs rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Gagal Memuat Profil Peternakan
            </h2>
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {profileError}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => logoutFarmUser()}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                Keluar
              </button>
              <button
                type="button"
                onClick={() => {
                  void loadOrCreateProfile(authUser);
                }}
                className="px-3.5 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
              >
                Coba Lagi
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <AuthView
        pendingVerificationUser={authUser && !isUserVerified(authUser) ? authUser : null}
        needsFarmNameSetup={needsFarmSetup}
        authError={profileError}
        onRefreshVerification={handleRefreshVerification}
        onCompleteFarmProfile={handleCompleteFarmProfile}
      />
    );
  }

  const navItems: { id: MainTab; label: string }[] = [
    { id: 'ringkasan', label: 'Ringkasan' },
    { id: 'kandang', label: 'Kandang & Ayam' },
    { id: 'telur', label: 'Telur & Tetas' },
    { id: 'pakan', label: 'Pakan & Gudang' },
    { id: 'keuangan_laporan', label: 'Keuangan & Laporan' },
  ];

  const displayFarmName = farmProfile?.farmName ?? 'Peternakan Ayam Kampung';
  const displayEmail = farmProfile?.email ?? authUser?.email ?? '';

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => setActiveTab('ringkasan')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 text-left"
        >
          TernakKampung
        </button>

        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-teal-400 text-white font-semibold'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          {isSandbox ? (
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="px-3.5 py-2 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
            >
              Masuk Akun
            </button>
          ) : (
            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="px-3.5 py-2 text-xs font-medium bg-slate-800 border border-slate-700 text-slate-100 rounded-lg hover:bg-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              {loggingOut ? 'Menyimpan riwayat...' : 'Keluar'}
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden bg-slate-900 border-b border-slate-800 px-4 py-2 flex items-center gap-2 overflow-x-auto"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Persistent Top Feed Stock Bar */}
      <FeedStockBanner
        forecasts={feedForecasts}
        onQuickRestock={() => setActiveTab('pakan')}
      />

      {logoutError && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{logoutError}</span>
            <button
              type="button"
              onClick={() => logoutFarmUser()}
              className="px-2.5 py-1 text-xs font-medium bg-red-700 text-white rounded hover:bg-red-800 whitespace-nowrap"
            >
              Tetap Keluar
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {farmData.syncError && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{farmData.syncError}</span>
            <button
              type="button"
              onClick={farmData.clearSyncError}
              className="px-2.5 py-1 text-xs font-medium border border-red-300 text-red-700 bg-white rounded hover:bg-red-100 whitespace-nowrap"
            >
              Tutup
            </button>
          </div>
        )}
        {farmData.loading || farmData.seeding ? (
          <div className="space-y-4">
            {farmData.seeding && (
              <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900">
                Menyiapkan data awal peternakan untuk {displayEmail}...
              </div>
            )}
            <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        ) : (
          <>
            {activeTab === 'ringkasan' && (
              <OverviewSection
                farmName={displayFarmName}
                ownerEmail={displayEmail}
                coops={farmData.coops}
                flocks={farmData.flocks}
                eggLogs={farmData.eggLogs}
                incubatorBatches={farmData.incubatorBatches}
                saldoModal={financeSummary.saldoModal}
                onNavigate={handleNavigate}
                onDownloadExcelTemplate={downloadExcelTemplateXls}
              />
            )}

            {activeTab === 'kandang' && (
              <CoopsAndFlocksSection
                coops={farmData.coops}
                flocks={farmData.flocks}
                movements={farmData.movements}
                feedStocks={farmData.feedStocks}
                priceReferences={farmData.priceReferences}
                onAddCoop={farmData.addCoop}
                onUpdateCoop={farmData.updateCoop}
                onDeleteCoop={farmData.deleteCoop}
                onAddFlock={farmData.addFlockBatch}
                onUpdateFlock={farmData.updateFlockBatch}
                onMoveFlock={farmData.moveFlockBirds}
                onRecordMortality={farmData.recordFlockMortality}
                onQuickSellFlock={async ({ flock, quantity, unitPrice, buyer, date }) => {
                  await farmData.recordSale({
                    date,
                    category: 'Ayam Panen',
                    ageBracket: `${flock.breed} (${flock.hatchDate})`,
                    quantity,
                    weightKg: 0,
                    unitPrice,
                    totalAmount: Math.round(quantity * unitPrice),
                    buyer,
                    addedToModal: true,
                    notes: `Penjualan langsung dari data ayam`,
                    sourceFlock: flock,
                  });
                }}
              />
            )}

            {activeTab === 'telur' && (
              <EggsAndIncubatorSection
                coops={farmData.coops}
                flocks={farmData.flocks}
                eggLogs={farmData.eggLogs}
                incubators={farmData.incubators}
                incubatorBatches={farmData.incubatorBatches}
                onAddEggLog={farmData.addEggLog}
                onAddIncubatorUnit={farmData.addIncubatorUnit}
                onTransferEggs={farmData.transferEggsToIncubator}
                onUpdateIncubatorCondition={farmData.updateIncubatorCondition}
                onCompleteIncubatorPeriod={farmData.completeIncubatorPeriod}
                onHatchToDocCoop={farmData.hatchToDocCoop}
              />
            )}

            {activeTab === 'pakan' && (
              <FeedingAndWarehouseSection
                coops={farmData.coops}
                flocks={farmData.flocks}
                feedingLogs={farmData.feedingLogs}
                feedStocks={farmData.feedStocks}
                forecasts={feedForecasts}
                onLogFeedings={farmData.logFeedings}
                onUpdateFeedingLog={farmData.updateFeedingLog}
                onDeleteFeedingLog={farmData.deleteFeedingLog}
                onRestockFeed={farmData.restockFeed}
                onCorrectFeedStock={farmData.correctFeedStock}
              />
            )}

            {activeTab === 'keuangan_laporan' && (
              <div className="space-y-6">
                <div className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg max-w-full">
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('keuangan')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      financeSubTab === 'keuangan'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Keuangan &amp; Penjualan
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceSubTab('laporan')}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors text-left sm:whitespace-nowrap ${
                      financeSubTab === 'laporan'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Laporan PDF, Google Drive &amp; Impor Excel (.xls)
                  </button>
                </div>

                <FinanceSalesReportsSection
                  mode={financeSubTab}
                  farmName={displayFarmName}
                  ownerEmail={displayEmail}
                  isSandbox={isSandbox}
                  coops={farmData.coops}
                  flocks={farmData.flocks}
                  eggLogs={farmData.eggLogs}
                  feedingLogs={farmData.feedingLogs}
                  feedStocks={farmData.feedStocks}
                  finances={farmData.finances}
                  sales={farmData.sales}
                  priceReferences={farmData.priceReferences}
                  onAddFinance={farmData.addFinanceTransaction}
                  onRecordSale={farmData.recordSale}
                  onSavePriceReferences={farmData.savePriceReferences}
                  onDraftPriceReferencesChange={setDraftPriceRefs}
                  onDownloadExcelTemplate={downloadExcelTemplateXls}
                  onImportExcel={farmData.importParsedExcel}
                />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FarmWorkspace />
    </ErrorBoundary>
  );
}
