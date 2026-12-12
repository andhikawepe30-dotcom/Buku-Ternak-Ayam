import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CloudUpload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Plus,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import {
  Coop,
  EXPENSE_CATEGORIES,
  EggLog,
  FeedStock,
  FeedingLog,
  FinanceKind,
  FinanceTransaction,
  FlockBatch,
  PriceReference,
  SaleCategory,
  SaleRecord,
} from '../types/farm';
import {
  INDONESIAN_MONTHS,
  buildMonthlyReportBundle,
  calculateFinanceSummary,
  extractReadableError,
  formatRupiah,
  getEggAvailableCount,
  getTodayISO,
  sanitizeReportFilename,
} from '../utils/farmCalculations';
import { ParsedExcelImport, parseFarmExcelFile } from '../utils/excelService';
import {
  buildMonthlyReportPdfDoc,
  downloadMonthlyReportPdf,
  ensureDriveFolder,
  findExistingDriveReport,
  uploadPdfToDriveFolder,
} from '../utils/pdfAndDriveService';
import { authorizeGoogleDriveForCurrentUser } from '../firebase';

interface FinanceSalesReportsSectionProps {
  mode: 'keuangan' | 'laporan';
  farmName: string;
  ownerEmail: string;
  isSandbox: boolean;
  coops: Coop[];
  flocks: FlockBatch[];
  eggLogs: EggLog[];
  feedingLogs: FeedingLog[];
  feedStocks: FeedStock[];
  finances: FinanceTransaction[];
  sales: SaleRecord[];
  priceReferences: PriceReference[];
  onAddFinance: (input: {
    date: string;
    kind: FinanceKind;
    category: string;
    subCategory?: string;
    description: string;
    amount: number;
  }) => Promise<unknown>;
  onRecordSale: (input: {
    date: string;
    category: SaleCategory;
    ageBracket: string;
    quantity: number;
    weightKg: number;
    unitPrice: number;
    totalAmount: number;
    buyer: string;
    addedToModal: boolean;
    notes: string;
    sourceFlock?: FlockBatch;
    sourceEggLog?: EggLog;
  }) => Promise<unknown>;
  onSavePriceReferences: (refs: PriceReference[]) => Promise<void>;
  onDraftPriceReferencesChange?: (refs: PriceReference[] | null) => void;
  onDownloadExcelTemplate: () => void;
  onImportExcel: (parsed: ParsedExcelImport) => Promise<void>;
}

export const FinanceSalesReportsSection: React.FC<FinanceSalesReportsSectionProps> = ({
  mode,
  farmName,
  ownerEmail,
  isSandbox,
  flocks,
  eggLogs,
  feedingLogs,
  feedStocks,
  finances,
  sales,
  priceReferences,
  onAddFinance,
  onRecordSale,
  onSavePriceReferences,
  onDraftPriceReferencesChange,
  onDownloadExcelTemplate,
  onImportExcel,
}) => {
  const today = getTodayISO();
  const now = new Date();

  // Finance form
  const [txDate, setTxDate] = useState(today);
  const [txKind, setTxKind] = useState<FinanceKind>('pemasukan');
  const [txCategory, setTxCategory] = useState<string>('Modal Pribadi');
  const [txDescription, setTxDescription] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txError, setTxError] = useState<string | null>(null);

  // Sales form
  const [saleDate, setSaleDate] = useState(today);
  const [saleCategory, setSaleCategory] = useState<SaleCategory>('Ayam Panen');
  const [saleAgeBracket, setSaleAgeBracket] = useState('Usia 81–100 hari (Siap Panen)');
  const [saleSourceFlockId, setSaleSourceFlockId] = useState('');
  const [saleSourceEggId, setSaleSourceEggId] = useState('');
  const [saleQty, setSaleQty] = useState('10');
  const [saleWeightKg, setSaleWeightKg] = useState('0');
  const [saleUnitPrice, setSaleUnitPrice] = useState('35000');
  const [saleBuyer, setSaleBuyer] = useState('');
  const [saleAddToModal, setSaleAddToModal] = useState(true);
  const [saleNotes, setSaleNotes] = useState('');
  const [saleError, setSaleError] = useState<string | null>(null);

  // Local price references editing
  const [editingRefs, setEditingRefs] = useState<PriceReference[]>(priceReferences);
  const [refsDirty, setRefsDirty] = useState(false);
  const [refsSavedMsg, setRefsSavedMsg] = useState<string | null>(null);
  const [refsError, setRefsError] = useState<string | null>(null);

  useEffect(() => {
    if (!refsDirty) {
      setEditingRefs(priceReferences);
    }
  }, [priceReferences, refsDirty]);

  // Report filter & Drive state
  const [reportMonth, setReportMonth] = useState(now.getMonth() + 1);
  const [reportYear, setReportYear] = useState(now.getFullYear());
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatus, setDriveStatus] = useState<{
    message: string;
    link?: string;
    isError?: boolean;
  } | null>(null);
  const [overwriteConfirm, setOverwriteConfirm] = useState<{
    accessToken: string;
    folderId: string;
    existingFileId: string;
    filename: string;
    pdfBlob: Blob;
  } | null>(null);

  // Excel import state
  const [parsedExcel, setParsedExcel] = useState<ParsedExcelImport | null>(null);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelImportSuccess, setExcelImportSuccess] = useState<string | null>(null);
  const [excelImportError, setExcelImportError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const financeSummary = useMemo(() => calculateFinanceSummary(finances), [finances]);
  const monthlyBundle = useMemo(
    () => buildMonthlyReportBundle(reportMonth, reportYear, finances, sales, feedingLogs),
    [reportMonth, reportYear, finances, sales, feedingLogs]
  );

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxError(null);
    const amount = Number(txAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setTxError('Nominal transaksi harus lebih dari Rp 0.');
      return;
    }
    if (txCategory === 'Lainnya' && txDescription.trim().length < 3) {
      setTxError(
        'Untuk kategori "Lainnya", wajib isi keterangan rinci (misal: beli selang air / vitamin).'
      );
      return;
    }
    const finalDesc =
      txDescription.trim() ||
      (txKind === 'pemasukan' ? `Setoran ${txCategory}` : `Pembelian ${txCategory}`);

    setBusy(true);
    try {
      await onAddFinance({
        date: txDate,
        kind: txKind,
        category: txCategory,
        description: finalDesc,
        amount,
      });
      setTxDescription('');
      setTxAmount('');
    } catch (err) {
      setTxError(extractReadableError(err, 'Gagal menyimpan transaksi keuangan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaleError(null);
    const qty = Math.max(0, Math.round(Number(saleQty) || 0));
    const weight = Math.max(0, Number(saleWeightKg) || 0);
    const unitPrice = Math.max(0, Number(saleUnitPrice) || 0);
    const total =
      saleCategory === 'Ayam Afkir' && weight > 0
        ? Math.round(weight * unitPrice)
        : Math.round(qty * unitPrice);
    if (total <= 0) {
      setSaleError('Total penjualan harus lebih dari Rp 0.');
      return;
    }

    const sourceFlock =
      saleCategory !== 'Telur' && saleSourceFlockId
        ? flocks.find((f) => f.id === saleSourceFlockId)
        : undefined;
    const sourceEggLog =
      saleCategory === 'Telur' && saleSourceEggId
        ? eggLogs.find((eg) => eg.id === saleSourceEggId)
        : undefined;

    if (sourceFlock && (qty < 1 || qty > sourceFlock.quantity)) {
      setSaleError(
        `Jumlah jual harus antara 1 dan ${sourceFlock.quantity} ekor untuk memotong stok kelompok ayam.`
      );
      return;
    }
    if (sourceEggLog) {
      const availEgg = getEggAvailableCount(sourceEggLog);
      if (qty < 1 || qty > availEgg) {
        setSaleError(
          `Jumlah telur dijual harus antara 1 dan ${availEgg} butir untuk memotong log telur.`
        );
        return;
      }
    }

    setBusy(true);
    try {
      await onRecordSale({
        date: saleDate,
        category: saleCategory,
        ageBracket: saleAgeBracket,
        quantity: qty,
        weightKg: weight,
        unitPrice,
        totalAmount: total,
        buyer: saleBuyer,
        addedToModal: saleAddToModal,
        notes: saleNotes,
        sourceFlock,
        sourceEggLog,
      });
      setSaleBuyer('');
      setSaleNotes('');
      setSaleSourceFlockId('');
      setSaleSourceEggId('');
    } catch (err) {
      setSaleError(extractReadableError(err, 'Gagal mencatat penjualan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRefs = async () => {
    setBusy(true);
    setRefsError(null);
    setRefsSavedMsg(null);
    try {
      await onSavePriceReferences(editingRefs);
      setRefsDirty(false);
      onDraftPriceReferencesChange?.(null);
      setRefsSavedMsg('Harga acuan lokal berhasil diperbarui.');
    } catch (err) {
      setRefsError(extractReadableError(err, 'Gagal menyimpan harga acuan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelImportSuccess(null);
    setExcelImportError(null);
    setExcelFileName(file.name);
    try {
      const parsed = await parseFarmExcelFile(file);
      setParsedExcel(parsed);
    } catch (err) {
      setExcelImportError(extractReadableError(err, 'File Excel tidak dapat dibaca. Pastikan format .xls/.xlsx valid.'));
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!parsedExcel) return;
    setBusy(true);
    setExcelImportError(null);
    try {
      await onImportExcel(parsedExcel);
      setExcelImportSuccess(
        `Berhasil mengimpor ${parsedExcel.coops.length} kandang, ${parsedExcel.flocks.length} kelompok ayam, ${parsedExcel.feedStocks.length} stok pakan, dan ${parsedExcel.modals.length} catatan modal.`
      );
      setParsedExcel(null);
    } catch (err) {
      setExcelImportError(extractReadableError(err, 'Gagal mengimpor data Excel ke database.'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = () => {
    downloadMonthlyReportPdf(farmName, ownerEmail, monthlyBundle, feedStocks);
  };

  const handleSaveToDrive = async () => {
    setDriveStatus(null);
    if (isSandbox) {
      setDriveStatus({
        message:
          'Mode pratinjau lokal aktif. Masuk dengan akun Gmail / Google Anda untuk menyimpan PDF langsung ke Google Drive folder "Peternakan Ayam Kampung".',
        isError: false,
      });
      return;
    }

    setDriveBusy(true);
    try {
      const accessToken = await authorizeGoogleDriveForCurrentUser();
      const folderId = await ensureDriveFolder(accessToken);
      const filename = sanitizeReportFilename(farmName, reportMonth, reportYear);
      const doc = buildMonthlyReportPdfDoc(farmName, ownerEmail, monthlyBundle, feedStocks);
      const pdfBlob = doc.output('blob');

      const existing = await findExistingDriveReport(accessToken, folderId, filename);
      if (existing) {
        setOverwriteConfirm({
          accessToken,
          folderId,
          existingFileId: existing.id,
          filename,
          pdfBlob,
        });
        setDriveBusy(false);
        return;
      }

      const uploaded = await uploadPdfToDriveFolder(accessToken, folderId, filename, pdfBlob);
      setDriveStatus({
        message: `Laporan "${uploaded.name}" berhasil disimpan di folder Google Drive "Peternakan Ayam Kampung".`,
        link: uploaded.webViewLink,
      });
    } catch (err: unknown) {
      setDriveStatus({
        message:
          err instanceof Error ? err.message : 'Gagal mengunggah laporan ke Google Drive.',
        isError: true,
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmOverwriteDrive = async () => {
    if (!overwriteConfirm) return;
    setDriveBusy(true);
    try {
      const uploaded = await uploadPdfToDriveFolder(
        overwriteConfirm.accessToken,
        overwriteConfirm.folderId,
        overwriteConfirm.filename,
        overwriteConfirm.pdfBlob,
        overwriteConfirm.existingFileId
      );
      setDriveStatus({
        message: `Laporan "${uploaded.name}" berhasil diperbarui di folder Google Drive "Peternakan Ayam Kampung".`,
        link: uploaded.webViewLink,
      });
      setOverwriteConfirm(null);
    } catch (err: unknown) {
      setDriveStatus({
        message:
          err instanceof Error ? err.message : 'Gagal menimpa file di Google Drive.',
        isError: true,
      });
    } finally {
      setDriveBusy(false);
    }
  };

  if (mode === 'keuangan') {
    return (
      <div className="space-y-8">
        {/* Ringkasan Modal Peternakan */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Keuangan &amp; Modal Peternakan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Modal dapat berasal dari uang pribadi atau hasil penjualan yang berputar untuk pakan,
              bahan kandang, token listrik, lampu pemanas/tetas, jamu ternak (jahe, kunyit, gula
              merah, yakult), air galon, dan lainnya.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4">
              <div className="text-xs text-slate-500">Modal Pribadi</div>
              <div className="font-mono-tabular text-xl font-bold text-slate-900 mt-1">
                {formatRupiah(financeSummary.modalPribadi)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4">
              <div className="text-xs text-slate-500">Masuk dari Penjualan</div>
              <div className="font-mono-tabular text-xl font-bold text-teal-700 mt-1">
                {formatRupiah(financeSummary.pemasukanPenjualan)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Pengeluaran</div>
              <div className="font-mono-tabular text-xl font-bold text-red-700 mt-1">
                {formatRupiah(financeSummary.totalPengeluaran)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4">
              <div className="text-xs text-slate-500">Saldo Modal Saat Ini</div>
              <div
                className={`font-mono-tabular text-xl font-bold mt-1 ${
                  financeSummary.saldoModal >= 0 ? 'text-slate-900' : 'text-red-700'
                }`}
              >
                {formatRupiah(financeSummary.saldoModal)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleTxSubmit}
              className="lg:col-span-4 bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-3.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Catat Transaksi Keuangan</h3>
              {txError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {txError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                <div>
                  <label htmlFor="tx-kind" className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Arus Kas
                  </label>
                  <select
                    id="tx-kind"
                    value={txKind}
                    onChange={(e) => {
                      const next = e.target.value as FinanceKind;
                      setTxKind(next);
                      setTxCategory(next === 'pemasukan' ? 'Modal Pribadi' : 'Token Listrik');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="pemasukan">Pemasukan / Modal</option>
                    <option value="pengeluaran">Pengeluaran / Belanja</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="tx-cat" className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori
                </label>
                <select
                  id="tx-cat"
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {txKind === 'pemasukan' ? (
                    <>
                      <option value="Modal Pribadi">Modal Pribadi</option>
                      <option value="Hasil Penjualan">Hasil Penjualan</option>
                    </>
                  ) : (
                    EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 mb-1">
                  Nominal (Rp)
                </label>
                <input
                  id="tx-amount"
                  type="number"
                  min={1}
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Contoh: 150000"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="tx-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Keterangan {txCategory === 'Lainnya' ? '(Wajib diisi jelas)' : '(Opsional)'}
                </label>
                <input
                  id="tx-desc"
                  type="text"
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  placeholder={
                    txCategory === 'Lainnya'
                      ? 'Sebutkan barang yang dibeli...'
                      : 'Contoh: Token listrik kandang DOC'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Simpan Transaksi
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
              {finances.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Belum ada transaksi keuangan tercatat.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                        <th className="py-3 px-4 font-medium">Tanggal</th>
                        <th className="py-3 px-4 font-medium">Jenis</th>
                        <th className="py-3 px-4 font-medium">Kategori</th>
                        <th className="py-3 px-4 font-medium">Keterangan</th>
                        <th className="py-3 px-4 font-medium text-right">Nominal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                      {finances.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">{tx.date}</td>
                          <td
                            className={`py-3 px-4 font-medium ${
                              tx.kind === 'pemasukan' ? 'text-teal-700' : 'text-red-700'
                            }`}
                          >
                            {tx.kind === 'pemasukan' ? 'Masuk' : 'Keluar'}
                          </td>
                          <td className="py-3 px-4 text-slate-800">{tx.category}</td>
                          <td className="py-3 px-4 text-slate-600">{tx.description}</td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                            {formatRupiah(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Penjualan & Harga Acuan Sekitar */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Catatan Penjualan &amp; Harga Acuan Sekitar
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Catat penjualan telur, DOC, pullet, ayam panen, atau afkir. Sesuaikan harga acuan
              dengan pasar desa Anda.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaleSubmit}
              className="lg:col-span-5 bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-3.5"
            >
              <h3 className="text-sm font-bold text-slate-900">Catat Penjualan Baru</h3>
              {saleError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {saleError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sl-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Jual
                  </label>
                  <input
                    id="sl-date"
                    type="date"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="sl-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori Produk
                  </label>
                  <select
                    id="sl-cat"
                    value={saleCategory}
                    onChange={(e) => {
                      const next = e.target.value as SaleCategory;
                      setSaleCategory(next);
                      setSaleSourceEggId('');
                      setSaleSourceFlockId('');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Telur">Telur</option>
                    <option value="DOC">DOC (1–7 hari)</option>
                    <option value="Ayam Muda (Pullet)">Ayam Muda / Pullet</option>
                    <option value="Ayam Panen">Ayam Panen (61–100 hari)</option>
                    <option value="Ayam Afkir">Ayam Afkir (per kg)</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
              </div>

              {saleCategory === 'Telur' ? (
                <div>
                  <label htmlFor="sl-egg" className="block text-xs font-medium text-slate-700 mb-1">
                    Potong dari Panen Telur (opsional)
                  </label>
                  <select
                    id="sl-egg"
                    value={saleSourceEggId}
                    onChange={(e) => setSaleSourceEggId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Tidak potong log telur --</option>
                    {eggLogs
                      .filter((eg) => getEggAvailableCount(eg) > 0)
                      .map((eg) => (
                        <option key={eg.id} value={eg.id}>
                          {eg.harvestDate} ({eg.breed}) · sisa {getEggAvailableCount(eg)} butir
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label htmlFor="sl-flk" className="block text-xs font-medium text-slate-700 mb-1">
                    Potong dari Kelompok Ayam (opsional)
                  </label>
                  <select
                    id="sl-flk"
                    value={saleSourceFlockId}
                    onChange={(e) => setSaleSourceFlockId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Tidak potong batch ayam --</option>
                    {flocks
                      .filter((f) => f.quantity > 0)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.breed} ({f.hatchDate}) · {f.quantity} ekor
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="sl-q" className="block text-xs font-medium text-slate-700 mb-1">
                    Jumlah (ekor/btr)
                  </label>
                  <input
                    id="sl-q"
                    type="number"
                    min={1}
                    value={saleQty}
                    onChange={(e) => setSaleQty(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="sl-w" className="block text-xs font-medium text-slate-700 mb-1">
                    Berat Total (kg)
                  </label>
                  <input
                    id="sl-w"
                    type="number"
                    min={0}
                    step="0.1"
                    value={saleWeightKg}
                    onChange={(e) => setSaleWeightKg(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="sl-p" className="block text-xs font-medium text-slate-700 mb-1">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    id="sl-p"
                    type="number"
                    min={0}
                    value={saleUnitPrice}
                    onChange={(e) => setSaleUnitPrice(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sl-age" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelompok Usia
                  </label>
                  <input
                    id="sl-age"
                    type="text"
                    value={saleAgeBracket}
                    onChange={(e) => setSaleAgeBracket(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="sl-byr" className="block text-xs font-medium text-slate-700 mb-1">
                    Pembeli
                  </label>
                  <input
                    id="sl-byr"
                    type="text"
                    value={saleBuyer}
                    onChange={(e) => setSaleBuyer(e.target.value)}
                    placeholder="Nama pembeli / pengepul"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saleAddToModal}
                  onChange={(e) => setSaleAddToModal(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                Masukkan hasil penjualan ke Modal Peternakan (untuk putar beli pakan)
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-1.5"
              >
                <ShoppingBag className="w-4 h-4" />
                Simpan Penjualan
              </button>
            </form>

            {/* Harga Acuan Sekitar Editable */}
            <div className="lg:col-span-7 bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Harga Acuan Sekitar (Bisa Diubah Sesuai Lokasi)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dipakai otomatis untuk menghitung proyeksi laba BEP pada Data Ayam.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveRefs}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                >
                  Simpan Harga Acuan
                </button>
              </div>
              {refsError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {refsError}
                </div>
              )}
              {refsSavedMsg && (
                <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800">
                  {refsSavedMsg}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-3 font-medium">Kelompok Usia</th>
                      <th className="py-2 px-2 font-medium text-right">Harga Min (Rp)</th>
                      <th className="py-2 px-2 font-medium text-right">Harga Maks (Rp)</th>
                      <th className="py-2 pl-2 font-medium text-right">Satuan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {editingRefs.map((r, idx) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 font-medium text-slate-800">{r.label}</td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            aria-label={`Harga minimum ${r.label}`}
                            value={r.minPrice}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              setRefsDirty(true);
                              setEditingRefs((prev) => {
                                const next = prev.map((it, i) =>
                                  i === idx ? { ...it, minPrice: val } : it
                                );
                                onDraftPriceReferencesChange?.(next);
                                return next;
                              });
                            }}
                            className="w-28 px-2 py-1 text-right text-xs border border-slate-300 rounded font-mono-tabular"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            aria-label={`Harga maksimum ${r.label}`}
                            value={r.maxPrice}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              setRefsDirty(true);
                              setEditingRefs((prev) => {
                                const next = prev.map((it, i) =>
                                  i === idx ? { ...it, maxPrice: val } : it
                                );
                                onDraftPriceReferencesChange?.(next);
                                return next;
                              });
                            }}
                            className="w-28 px-2 py-1 text-right text-xs border border-slate-300 rounded font-mono-tabular"
                          />
                        </td>
                        <td className="py-2 pl-2 text-right text-xs text-slate-500">/{r.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Riwayat Penjualan */}
          {sales.length > 0 && (
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                      <th className="py-3 px-4 font-medium">Tanggal</th>
                      <th className="py-3 px-4 font-medium">Produk &amp; Usia</th>
                      <th className="py-3 px-4 font-medium text-right">Qty / Berat</th>
                      <th className="py-3 px-4 font-medium text-right">Total Penjualan</th>
                      <th className="py-3 px-4 font-medium">Pembeli</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">{s.date}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{s.category}</div>
                          <div className="text-xs text-slate-500">{s.ageBracket}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular">
                          {s.quantity} unit{s.weightKg > 0 ? ` (${s.weightKg} kg)` : ''}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-teal-700">
                          {formatRupiah(s.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{s.buyer || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // mode === 'laporan' (Laporan Bulanan PDF + Google Drive + Impor Cepat Excel .xls)
  const expectedFilename = sanitizeReportFilename(farmName, reportMonth, reportYear);

  return (
    <div className="space-y-8">
      {/* 1. Laporan Bulanan PDF & Simpan Google Drive */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900">
              Laporan Bulanan (Keuangan, Penjualan &amp; Pakan)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nama file otomatis:{' '}
              <span className="font-mono-tabular font-medium text-slate-700 break-all">
                {expectedFilename}
              </span>{' '}
              · Disimpan ke folder Google Drive &ldquo;Peternakan Ayam Kampung&rdquo;.
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Pilih bulan laporan"
              value={reportMonth}
              onChange={(e) => setReportMonth(Number(e.target.value))}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {INDONESIAN_MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <input
              type="number"
              aria-label="Pilih tahun laporan"
              min={2020}
              max={2100}
              value={reportYear}
              onChange={(e) => setReportYear(Number(e.target.value) || now.getFullYear())}
              className="w-24 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular bg-white"
            />
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              Export PDF
            </button>
            <button
              type="button"
              disabled={driveBusy}
              onClick={handleSaveToDrive}
              className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <CloudUpload className="w-4 h-4" />
              {driveBusy ? 'Menyimpan...' : 'Simpan ke Google Drive'}
            </button>
          </div>
        </div>

        {driveStatus && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              driveStatus.isError
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-teal-50 border-teal-200 text-teal-900'
            }`}
          >
            <span>{driveStatus.message}</span>
            {driveStatus.link && (
              <a
                href={driveStatus.link}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline inline-flex items-center gap-1"
              >
                Buka di Google Drive
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {/* Ringkasan 3 Bagian Laporan Bulan Terpilih */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">1. Keuangan Bulan Ini</h3>
            <div className="text-xs text-slate-600 flex justify-between pt-2">
              <span>Modal Pribadi</span>
              <span className="font-mono-tabular font-medium">
                {formatRupiah(monthlyBundle.financeSummary.modalPribadi)}
              </span>
            </div>
            <div className="text-xs text-slate-600 flex justify-between">
              <span>Pemasukan Penjualan</span>
              <span className="font-mono-tabular font-medium text-teal-700">
                {formatRupiah(monthlyBundle.financeSummary.pemasukanPenjualan)}
              </span>
            </div>
            <div className="text-xs text-slate-600 flex justify-between">
              <span>Total Pengeluaran</span>
              <span className="font-mono-tabular font-medium text-red-700">
                {formatRupiah(monthlyBundle.financeSummary.totalPengeluaran)}
              </span>
            </div>
            <div className="text-xs font-bold text-slate-900 flex justify-between pt-2 border-t border-slate-100">
              <span>Selisih Kas Bulan Ini</span>
              <span className="font-mono-tabular">
                {formatRupiah(monthlyBundle.financeSummary.saldoModal)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">2. Penjualan Bulan Ini</h3>
            <div className="text-xs text-slate-600 flex justify-between pt-2">
              <span>Jumlah Transaksi</span>
              <span className="font-mono-tabular font-medium">
                {monthlyBundle.sales.length} transaksi
              </span>
            </div>
            <div className="text-xs font-bold text-slate-900 flex justify-between pt-2 border-t border-slate-100">
              <span>Total Omzet Penjualan</span>
              <span className="font-mono-tabular text-teal-700">
                {formatRupiah(monthlyBundle.totalSalesRevenue)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">3. Pemakaian Pakan Bulan Ini</h3>
            <div className="text-xs text-slate-600 flex justify-between pt-2">
              <span>Total Berat Terpakai</span>
              <span className="font-mono-tabular font-medium">
                {monthlyBundle.totalFeedKg.toFixed(2)} kg
              </span>
            </div>
            <div className="text-xs font-bold text-slate-900 flex justify-between pt-2 border-t border-slate-100">
              <span>Estimasi Biaya Pakan</span>
              <span className="font-mono-tabular">
                {formatRupiah(monthlyBundle.totalFeedCost)}
              </span>
            </div>
          </div>
        </div>

        {/* Detail Tabel Laporan Pakan Bulanan */}
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Rincian Pemakaian Pakan ({INDONESIAN_MONTHS[reportMonth - 1]} {reportYear})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Jenis Pakan</th>
                  <th className="py-3 px-4 font-medium text-right">Sesi Pemberian</th>
                  <th className="py-3 px-4 font-medium text-right">Terpakai (Kg)</th>
                  <th className="py-3 px-4 font-medium text-right">Estimasi Biaya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {monthlyBundle.feedUsageByType.map((item) => (
                  <tr key={item.feedType}>
                    <td className="py-3 px-4 font-medium text-slate-900">{item.feedType}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{item.sessionsCount}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {item.totalKg.toFixed(2)} kg
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {formatRupiah(item.totalCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 2. Upload Cepat Data Peternakan (.xls) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Upload Cepat Data Peternakan via Excel (.xls)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Format Excel .xls (kompatibel dengan Excel lama maupun aplikasi spreadsheet HP di
            desa). Unduh template, isi di Excel, lalu unggah untuk langsung mengisi data peternakan.
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700" />
                Langkah 1: Unduh Template Excel (.xls)
              </div>
              <p className="text-xs text-slate-500">
                Berisi sheet Panduan, Kandang, Data_Ayam, Stok_Pakan, dan Modal_Awal yang mudah
                dimengerti.
              </p>
            </div>
            <button
              type="button"
              onClick={onDownloadExcelTemplate}
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Download Template Excel (.xls)
            </button>
          </div>

          <div className="space-y-3">
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-teal-700" />
              Langkah 2: Unggah File Excel (.xls / .xlsx) yang Sudah Diisi
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                Pilih File Excel (.xls / .xlsx)
                <input
                  type="file"
                  accept=".xls,.xlsx"
                  onChange={handleExcelUpload}
                  className="hidden"
                />
              </label>
              {excelFileName && (
                <span className="text-xs text-slate-600">{excelFileName}</span>
              )}
            </div>

            {excelImportError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {excelImportError}
              </div>
            )}

            {excelImportSuccess && (
              <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                {excelImportSuccess}
              </div>
            )}

            {parsedExcel && (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Pratinjau Data Siap Diimpor:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Kandang</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-900">
                      {parsedExcel.coops.length} baris
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Data Ayam</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-900">
                      {parsedExcel.flocks.length} baris
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Stok Pakan</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-900">
                      {parsedExcel.feedStocks.length} baris
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="text-slate-500">Modal Awal</div>
                    <div className="font-mono-tabular text-base font-bold text-slate-900">
                      {parsedExcel.modals.length} baris
                    </div>
                  </div>
                </div>

                {parsedExcel.warnings.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
                    <div className="font-semibold">Peringatan Baris Dilewati:</div>
                    <ul className="list-disc list-inside space-y-0.5">
                      {parsedExcel.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setParsedExcel(null)}
                    className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConfirmExcelImport}
                    className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                  >
                    Impor ke Data Peternakan
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Modal Konfirmasi Timpa File Google Drive (Mandatory per workspace-integration) */}
      {overwriteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Timpa File Google Drive"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Timpa Laporan di Google Drive?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              File laporan dengan nama{' '}
              <strong className="text-slate-900">{overwriteConfirm.filename}</strong> sudah ada di
              folder <strong>Peternakan Ayam Kampung</strong> pada Google Drive Anda. Apakah Anda
              ingin memperbarui dan menimpanya dengan versi terbaru?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOverwriteConfirm(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || driveBusy}
                onClick={handleConfirmOverwriteDrive}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
              >
                Ya, Timpa File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
